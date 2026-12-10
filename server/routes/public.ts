import { Router } from 'express';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { db } from '../../src/db/index.ts';
import {
  assistanceRequests,
  categories,
  foodCustomizations,
  menuItems,
  notifications,
  orderItems,
  orders,
  payments,
  paymentTransactions,
  qrCodes,
  restaurants,
  restaurantSettings,
  restaurantTables,
} from '../../src/db/schema.ts';
import { ensureSeedData } from '../../src/db/seed.ts';
import {
  calculateLineTotalCents,
  calculateOrderTotals,
  type PaymentMethod,
} from '../../src/utils/orderMath.ts';
import {
  generateOrderCode,
  generateReceiptNumber,
  verifyTableToken,
} from '../utils/crypto.ts';
import { resolvePublicBaseUrl } from '../utils/url.ts';
import { emitRestaurantEvent, emitTableEvent } from '../services/realtime.ts';

async function buildUpiPaymentSession(params: {
  orderId: number;
  orderCode: string;
  amountCents: number;
  currency: string;
  restaurantName: string;
  settings?: typeof restaurantSettings.$inferSelect | null;
}) {
  const upiId = params.settings?.upiId?.trim() || 'emberandoak@okaxis';
  const merchantName = params.settings?.upiMerchantName?.trim() || params.restaurantName;
  const amountText = (params.amountCents / 100).toFixed(2);
  const upiUri =
    `upi://pay?pa=${encodeURIComponent(upiId)}` +
    `&pn=${encodeURIComponent(merchantName)}` +
    `&am=${encodeURIComponent(amountText)}` +
    `&cu=${encodeURIComponent(params.currency || 'INR')}` +
    `&tn=${encodeURIComponent(`Order ${params.orderCode}`)}`;
  const qrDataUrl = await QRCode.toDataURL(upiUri, { width: 280, margin: 2 });

  return {
    orderId: params.orderId,
    orderCode: params.orderCode,
    amountCents: params.amountCents,
    currency: params.currency,
    upiId,
    merchantName,
    upiUri,
    qrDataUrl,
    customScannerImageUrl: params.settings?.upiScannerImageUrl ?? null,
  };
}

export const publicRouter = Router();

async function resolveVerifiedTable(token: string) {
  const verified = verifyTableToken(token);
  if (!verified) {
    return null;
  }

  const rows = await db
    .select({
      qrId: qrCodes.id,
      qrActive: qrCodes.isActive,
      tableId: restaurantTables.id,
      tableNumber: restaurantTables.tableNumber,
      tableLabel: restaurantTables.label,
      tableZone: restaurantTables.zone,
      tableCapacity: restaurantTables.capacity,
      tableStatus: restaurantTables.status,
      tableActive: restaurantTables.isActive,
      restaurantId: restaurants.id,
      restaurantName: restaurants.name,
      restaurantSlug: restaurants.slug,
      restaurantTagline: restaurants.tagline,
      restaurantAddress: restaurants.address,
      restaurantPhone: restaurants.phone,
      restaurantCurrency: restaurants.currency,
      restaurantActive: restaurants.isActive,
    })
    .from(qrCodes)
    .innerJoin(restaurantTables, eq(qrCodes.tableId, restaurantTables.id))
    .innerJoin(restaurants, eq(qrCodes.restaurantId, restaurants.id))
    .where(
      and(
        eq(qrCodes.token, token),
        eq(qrCodes.restaurantId, verified.restaurantId),
        eq(qrCodes.tableId, verified.tableId),
      ),
    )
    .limit(1);

  if (rows.length === 0) return null;
  const row = rows[0];
  if (!row.qrActive || !row.tableActive || !row.restaurantActive) {
    return null;
  }
  return row;
}

publicRouter.get('/restaurant', async (req, res) => {
  try {
    const restaurantId = await ensureSeedData();
    const [rest] = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, restaurantId))
      .limit(1);

    const tablesWithQr = await db
      .select({
        id: restaurantTables.id,
        tableNumber: restaurantTables.tableNumber,
        label: restaurantTables.label,
        zone: restaurantTables.zone,
        capacity: restaurantTables.capacity,
        status: restaurantTables.status,
        token: qrCodes.token,
      })
      .from(restaurantTables)
      .innerJoin(qrCodes, eq(qrCodes.tableId, restaurantTables.id))
      .where(
        and(
          eq(restaurantTables.restaurantId, restaurantId),
          eq(restaurantTables.isActive, true),
          eq(qrCodes.isActive, true),
        ),
      )
      .orderBy(asc(restaurantTables.tableNumber));

    const baseUrl = resolvePublicBaseUrl(req);
    const sampleQrUrl = tablesWithQr[0]
      ? `${baseUrl}/dine/${rest.slug}/${encodeURIComponent(tablesWithQr[0].token)}`
      : null;
    const sampleQr = sampleQrUrl
      ? await QRCode.toDataURL(sampleQrUrl, { width: 220, margin: 1 })
      : null;

    res.json({
      restaurant: rest,
      tables: tablesWithQr,
      sampleQrDataUrl: sampleQr,
      sampleQrUrl,
    });
  } catch (error) {
    console.error('Public restaurant fetch failed:', error);
    res.status(500).json({ error: 'Unable to load restaurant information.' });
  }
});

publicRouter.get('/table/:token', async (req, res) => {
  try {
    await ensureSeedData();
    const token = String(req.params.token ?? '').trim();
    const resolved = await resolveVerifiedTable(token);
    if (!resolved) {
      res.status(403).json({
        error: 'Invalid, tampered, or inactive table QR code. Please scan the table QR again.',
      });
      return;
    }

    // Record scan count safely
    await db
      .update(qrCodes)
      .set({ scanCount: sql`${qrCodes.scanCount} + 1`, updatedAt: new Date() })
      .where(eq(qrCodes.id, resolved.qrId));

    const [settings] = await db
      .select()
      .from(restaurantSettings)
      .where(eq(restaurantSettings.restaurantId, resolved.restaurantId))
      .limit(1);

    const catList = await db
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.restaurantId, resolved.restaurantId),
          eq(categories.isActive, true),
        ),
      )
      .orderBy(asc(categories.sortOrder), asc(categories.id));

    const itemList = await db
      .select()
      .from(menuItems)
      .where(eq(menuItems.restaurantId, resolved.restaurantId))
      .orderBy(desc(menuItems.isRecommended), asc(menuItems.id));

    const customList = await db
      .select()
      .from(foodCustomizations)
      .where(
        and(
          eq(foodCustomizations.restaurantId, resolved.restaurantId),
          eq(foodCustomizations.isAvailable, true),
        ),
      );

    const customByItem = new Map<number, typeof customList>();
    for (const c of customList) {
      const arr = customByItem.get(c.menuItemId) ?? [];
      arr.push(c);
      customByItem.set(c.menuItemId, arr);
    }

    const activeOrders = await db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.restaurantId, resolved.restaurantId),
          eq(orders.tableId, resolved.tableId),
        ),
      )
      .orderBy(desc(orders.placedAt))
      .limit(8);

    const orderIds = activeOrders.map((o) => o.id);
    const allOrderItems =
      orderIds.length > 0
        ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
        : [];
    const allOrderPayments =
      orderIds.length > 0
        ? await db.select().from(payments).where(inArray(payments.orderId, orderIds))
        : [];

    res.json({
      restaurant: {
        id: resolved.restaurantId,
        name: resolved.restaurantName,
        slug: resolved.restaurantSlug,
        tagline: resolved.restaurantTagline,
        address: resolved.restaurantAddress,
        phone: resolved.restaurantPhone,
        currency: resolved.restaurantCurrency,
      },
      table: {
        id: resolved.tableId,
        tableNumber: resolved.tableNumber,
        label: resolved.tableLabel,
        zone: resolved.tableZone,
        capacity: resolved.tableCapacity,
        status: resolved.tableStatus,
      },
      settings: {
        taxRatePercent: settings?.taxRatePercent ?? 5,
        serviceChargePercent: settings?.serviceChargePercent ?? 5,
        autoConfirmCashOrders: settings?.autoConfirmCashOrders ?? true,
        upiEnabled: settings?.upiEnabled ?? true,
        upiId: settings?.upiId ?? 'emberandoak@okaxis',
        upiMerchantName: settings?.upiMerchantName ?? resolved.restaurantName,
        upiScannerImageUrl: settings?.upiScannerImageUrl ?? null,
        cashEnabled: settings?.cashEnabled ?? true,
      },
      categories: catList,
      menuItems: itemList.map((item) => ({
        ...item,
        customizations: customByItem.get(item.id) ?? [],
      })),
      recentOrders: activeOrders.map((o) => ({
        ...o,
        items: allOrderItems.filter((oi) => oi.orderId === o.id),
        payment: allOrderPayments.find((p) => p.orderId === o.id) ?? null,
      })),
    });
  } catch (error) {
    console.error('Table QR load failed:', error);
    res.status(500).json({ error: 'Failed to load table menu.' });
  }
});

interface IncomingOrderItem {
  menuItemId: number;
  quantity: number;
  customizationIds?: number[];
}

publicRouter.post('/orders', async (req, res) => {
  try {
    const tableToken = String(req.body?.tableToken ?? '').trim();
    const resolved = await resolveVerifiedTable(tableToken);
    if (!resolved) {
      res.status(403).json({ error: 'Invalid or inactive table QR session.' });
      return;
    }

    const idempotencyKey = req.body?.idempotencyKey
      ? String(req.body.idempotencyKey).trim().slice(0, 128)
      : null;

    if (idempotencyKey) {
      const existing = await db
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.idempotencyKey, idempotencyKey),
            eq(orders.tableId, resolved.tableId),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        const existingItems = await db
          .select()
          .from(orderItems)
          .where(eq(orderItems.orderId, existing[0].id));
        const [existingPayment] = await db
          .select()
          .from(payments)
          .where(eq(payments.orderId, existing[0].id))
          .limit(1);
        res.status(200).json({
          order: { ...existing[0], items: existingItems },
          payment: existingPayment ?? null,
          deduplicated: true,
        });
        return;
      }
    }

    const rawItems = Array.isArray(req.body?.items)
      ? (req.body.items as IncomingOrderItem[])
      : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Your cart is empty. Add at least one item to order.' });
      return;
    }

    const paymentMethod = String(req.body?.paymentMethod ?? 'upi') as PaymentMethod;
    if (paymentMethod !== 'upi' && paymentMethod !== 'cash') {
      res.status(400).json({ error: 'Unsupported payment method.' });
      return;
    }

    const customerName = String(req.body?.customerName ?? '').trim().slice(0, 80) || null;
    const specialInstructions = String(req.body?.specialInstructions ?? '').trim().slice(0, 500);

    const [settings] = await db
      .select()
      .from(restaurantSettings)
      .where(eq(restaurantSettings.restaurantId, resolved.restaurantId))
      .limit(1);

    if (paymentMethod === 'upi' && settings && !settings.upiEnabled) {
      res.status(400).json({ error: 'GPay / PhonePe UPI payments are currently disabled.' });
      return;
    }
    if (paymentMethod === 'cash' && settings && !settings.cashEnabled) {
      res.status(400).json({ error: 'Cash at counter is currently disabled.' });
      return;
    }

    const requestedMenuIds = Array.from(
      new Set(rawItems.map((i) => Number(i.menuItemId)).filter(Number.isInteger)),
    );
    if (requestedMenuIds.length === 0) {
      res.status(400).json({ error: 'Invalid menu items provided.' });
      return;
    }

    const dbMenuItems = await db
      .select()
      .from(menuItems)
      .where(
        and(
          eq(menuItems.restaurantId, resolved.restaurantId),
          inArray(menuItems.id, requestedMenuIds),
        ),
      );
    const menuMap = new Map(dbMenuItems.map((m) => [m.id, m]));

    const dbCustomizations = await db
      .select()
      .from(foodCustomizations)
      .where(
        and(
          eq(foodCustomizations.restaurantId, resolved.restaurantId),
          inArray(foodCustomizations.menuItemId, requestedMenuIds),
          eq(foodCustomizations.isAvailable, true),
        ),
      );
    const customMap = new Map(dbCustomizations.map((c) => [c.id, c]));

    const validatedLines: Array<{
      menuItemId: number;
      itemNameSnapshot: string;
      unitPriceCents: number;
      quantity: number;
      customizations: Array<{ id: number; groupName: string; optionName: string; priceDeltaCents: number }>;
      customizationDeltaCents: number;
      lineTotalCents: number;
    }> = [];

    for (const raw of rawItems) {
      const itemId = Number(raw.menuItemId);
      const qty = Math.floor(Number(raw.quantity));
      if (!Number.isInteger(itemId) || !Number.isInteger(qty) || qty < 1 || qty > 50) {
        res.status(400).json({ error: 'Item quantities must be between 1 and 50.' });
        return;
      }
      const dbItem = menuMap.get(itemId);
      if (!dbItem) {
        res.status(400).json({ error: 'One or more menu items do not belong to this restaurant.' });
        return;
      }
      if (!dbItem.isAvailable) {
        res.status(409).json({
          error: `"${dbItem.name}" is currently unavailable. Please remove it from your cart.`,
        });
        return;
      }

      const custIds = Array.isArray(raw.customizationIds)
        ? Array.from(new Set(raw.customizationIds.map(Number).filter(Number.isInteger)))
        : [];
      const selectedCusts: Array<{
        id: number;
        groupName: string;
        optionName: string;
        priceDeltaCents: number;
      }> = [];
      let deltaCents = 0;

      for (const cid of custIds) {
        const cust = customMap.get(cid);
        if (!cust || cust.menuItemId !== dbItem.id) {
          res.status(400).json({ error: `Invalid customization option for "${dbItem.name}".` });
          return;
        }
        selectedCusts.push({
          id: cust.id,
          groupName: cust.groupName,
          optionName: cust.optionName,
          priceDeltaCents: cust.priceDeltaCents,
        });
        deltaCents += cust.priceDeltaCents;
      }

      const lineTotalCents = calculateLineTotalCents({
        unitPriceCents: dbItem.priceCents,
        customizationDeltaCents: deltaCents,
        quantity: qty,
      });

      validatedLines.push({
        menuItemId: dbItem.id,
        itemNameSnapshot: dbItem.name,
        unitPriceCents: dbItem.priceCents,
        quantity: qty,
        customizations: selectedCusts,
        customizationDeltaCents: deltaCents,
        lineTotalCents,
      });
    }

    const taxRate = settings?.taxRatePercent ?? 5;
    const serviceRate = settings?.serviceChargePercent ?? 5;
    const totals = calculateOrderTotals(validatedLines, taxRate, serviceRate);

    const autoConfirmCash = settings?.autoConfirmCashOrders ?? true;
    // CRITICAL BUSINESS RULE: Never send unpaid online orders to kitchen as confirmed
    const initialStatus =
      paymentMethod === 'cash' && autoConfirmCash ? 'confirmed' : 'placed';

    const orderCode = generateOrderCode();
    const now = new Date();

    const [createdOrder] = await db
      .insert(orders)
      .values({
        orderCode,
        restaurantId: resolved.restaurantId,
        tableId: resolved.tableId,
        customerName,
        idempotencyKey,
        status: initialStatus,
        paymentMethod,
        paymentStatus: 'pending',
        subtotalCents: totals.subtotalCents,
        taxCents: totals.taxCents,
        serviceChargeCents: totals.serviceChargeCents,
        totalCents: totals.totalCents,
        specialInstructions,
        placedAt: now,
        confirmedAt: initialStatus === 'confirmed' ? now : null,
      })
      .returning();

    const insertedOrderItems = await db
      .insert(orderItems)
      .values(
        validatedLines.map((line) => ({
          orderId: createdOrder.id,
          menuItemId: line.menuItemId,
          itemNameSnapshot: line.itemNameSnapshot,
          unitPriceCents: line.unitPriceCents,
          quantity: line.quantity,
          customizationsJson: JSON.stringify(line.customizations),
          customizationDeltaCents: line.customizationDeltaCents,
          lineTotalCents: line.lineTotalCents,
        })),
      )
      .returning();

    let providerOrderId: string | null = null;
    let upiSession: Awaited<ReturnType<typeof buildUpiPaymentSession>> | null = null;

    if (paymentMethod === 'upi') {
      providerOrderId = `UPI-${orderCode}`;
      upiSession = await buildUpiPaymentSession({
        orderId: createdOrder.id,
        orderCode,
        amountCents: totals.totalCents,
        currency: resolved.restaurantCurrency,
        restaurantName: resolved.restaurantName,
        settings,
      });
    }

    const receiptNumber = generateReceiptNumber();
    const [createdPayment] = await db
      .insert(payments)
      .values({
        restaurantId: resolved.restaurantId,
        orderId: createdOrder.id,
        method: paymentMethod,
        providerOrderId,
        amountCents: totals.totalCents,
        currency: resolved.restaurantCurrency,
        status: 'pending',
        receiptNumber,
      })
      .returning();

    await db.insert(paymentTransactions).values({
      restaurantId: resolved.restaurantId,
      paymentId: createdPayment.id,
      eventType: 'order_created',
      amountCents: totals.totalCents,
      providerRef: providerOrderId ?? receiptNumber,
      metadataJson: JSON.stringify({
        method: paymentMethod,
        upiId: upiSession?.upiId ?? null,
      }),
    });

    await db
      .update(restaurantTables)
      .set({ status: 'occupied', updatedAt: new Date() })
      .where(eq(restaurantTables.id, resolved.tableId));

    const hydratedOrder = {
      ...createdOrder,
      tableNumber: resolved.tableNumber,
      tableLabel: resolved.tableLabel,
      items: insertedOrderItems,
      payment: createdPayment,
    };

    if (initialStatus === 'confirmed') {
      await db.insert(notifications).values({
        restaurantId: resolved.restaurantId,
        targetRole: 'kitchen_staff',
        title: `New Order ${orderCode}`,
        message: `Table ${resolved.tableNumber} placed a cash order (${validatedLines.length} items).`,
        entityType: 'order',
        entityId: createdOrder.id,
      });

      emitRestaurantEvent(
        resolved.restaurantId,
        ['kitchen', 'staff', 'admin'],
        'order:created',
        hydratedOrder,
      );
    } else {
      // Only admin sees pending unpaid online checkout before payment verification
      emitRestaurantEvent(
        resolved.restaurantId,
        ['admin'],
        'order:created',
        hydratedOrder,
      );
    }

    emitTableEvent(resolved.tableId, 'order:updated', hydratedOrder, orderCode);

    res.status(201).json({
      order: hydratedOrder,
      payment: createdPayment,
      upi: upiSession,
    });
  } catch (error) {
    console.error('Order creation failed:', error);
    res.status(500).json({ error: 'Unable to submit order. Please try again.' });
  }
});

/**
 * Generates or re-opens a GPay / PhonePe UPI QR session for an existing pending UPI order.
 */
publicRouter.post('/payments/upi-session', async (req, res) => {
  try {
    const tableToken = String(req.body?.tableToken ?? '').trim();
    const orderId = Number(req.body?.orderId);
    const resolved = await resolveVerifiedTable(tableToken);
    if (!resolved) {
      res.status(403).json({ error: 'Invalid table session.' });
      return;
    }
    if (!Number.isInteger(orderId)) {
      res.status(400).json({ error: 'Valid order ID is required.' });
      return;
    }

    const [orderRow] = await db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.restaurantId, resolved.restaurantId),
          eq(orders.tableId, resolved.tableId),
        ),
      )
      .limit(1);

    if (!orderRow || orderRow.paymentMethod !== 'upi') {
      res.status(404).json({ error: 'Pending UPI order not found.' });
      return;
    }

    const [settings] = await db
      .select()
      .from(restaurantSettings)
      .where(eq(restaurantSettings.restaurantId, resolved.restaurantId))
      .limit(1);

    const upiSession = await buildUpiPaymentSession({
      orderId: orderRow.id,
      orderCode: orderRow.orderCode,
      amountCents: orderRow.totalCents,
      currency: resolved.restaurantCurrency,
      restaurantName: resolved.restaurantName,
      settings,
    });

    res.json({ upi: upiSession });
  } catch (error) {
    console.error('UPI session load failed:', error);
    res.status(500).json({ error: 'Unable to generate UPI scanner session.' });
  }
});

/**
 * Confirms a GPay / PhonePe UPI QR payment once the guest submits their UTR / transaction ID.
 */
publicRouter.post('/payments/upi-confirm', async (req, res) => {
  try {
    const tableToken = String(req.body?.tableToken ?? '').trim();
    const resolved = await resolveVerifiedTable(tableToken);
    if (!resolved) {
      res.status(403).json({ error: 'Invalid table session.' });
      return;
    }

    const orderId = Number(req.body?.orderId);
    const appNameRaw = String(req.body?.app ?? 'UPI').trim();
    const appName = ['GPay', 'PhonePe', 'UPI'].includes(appNameRaw) ? appNameRaw : 'UPI';
    const utrNumber = String(req.body?.utrNumber ?? '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 40);

    if (!Number.isInteger(orderId)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    if (!utrNumber || utrNumber.length < 6) {
      res.status(400).json({
        error: 'Please enter a valid UPI Transaction ID / UTR (at least 6 characters) after scanning.',
      });
      return;
    }

    const [orderRow] = await db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.restaurantId, resolved.restaurantId),
          eq(orders.tableId, resolved.tableId),
        ),
      )
      .limit(1);

    if (!orderRow) {
      res.status(404).json({ error: 'Order not found for this table.' });
      return;
    }

    const [paymentRow] = await db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.orderId, orderRow.id),
          eq(payments.restaurantId, resolved.restaurantId),
        ),
      )
      .limit(1);

    if (!paymentRow) {
      res.status(404).json({ error: 'Matching payment record not found.' });
      return;
    }

    const now = new Date();
    const providerPaymentId = `${appName}:${utrNumber}`;

    const [updatedPayment] = await db
      .update(payments)
      .set({
        providerPaymentId,
        status: 'paid',
        updatedAt: now,
      })
      .where(eq(payments.id, paymentRow.id))
      .returning();

    const nextOrderStatus = orderRow.status === 'placed' ? 'confirmed' : orderRow.status;
    const [updatedOrder] = await db
      .update(orders)
      .set({
        paymentStatus: 'paid',
        status: nextOrderStatus,
        confirmedAt: orderRow.confirmedAt ?? now,
        updatedAt: now,
      })
      .where(eq(orders.id, orderRow.id))
      .returning();

    await db.insert(paymentTransactions).values({
      restaurantId: resolved.restaurantId,
      paymentId: paymentRow.id,
      eventType: 'upi_payment_confirmed',
      amountCents: paymentRow.amountCents,
      providerRef: providerPaymentId,
      metadataJson: JSON.stringify({ app: appName, utrNumber }),
    });

    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, updatedOrder.id));

    await db.insert(notifications).values({
      restaurantId: resolved.restaurantId,
      targetRole: 'kitchen_staff',
      title: `UPI Paid Order ${updatedOrder.orderCode}`,
      message: `Table ${resolved.tableNumber} paid via ${appName} (${utrNumber}) · ${items.length} items.`,
      entityType: 'order',
      entityId: updatedOrder.id,
    });

    const hydratedOrder = {
      ...updatedOrder,
      tableNumber: resolved.tableNumber,
      tableLabel: resolved.tableLabel,
      items,
      payment: updatedPayment,
    };

    emitRestaurantEvent(
      resolved.restaurantId,
      ['kitchen', 'staff', 'admin'],
      'order:created',
      hydratedOrder,
    );
    emitRestaurantEvent(
      resolved.restaurantId,
      ['admin'],
      'payment:updated',
      updatedPayment,
    );
    emitTableEvent(
      resolved.tableId,
      'order:updated',
      hydratedOrder,
      updatedOrder.orderCode,
    );

    res.json({
      verified: true,
      order: hydratedOrder,
      payment: updatedPayment,
    });
  } catch (error) {
    console.error('UPI payment confirmation failed:', error);
    res.status(500).json({ error: 'Unable to confirm UPI payment.' });
  }
});

publicRouter.get('/orders/:orderCode', async (req, res) => {
  try {
    const orderCode = String(req.params.orderCode ?? '').trim();
    const tableToken = String(req.query.tableToken ?? '').trim();
    const resolved = await resolveVerifiedTable(tableToken);
    if (!resolved) {
      res.status(403).json({ error: 'Invalid table QR session.' });
      return;
    }

    const [orderRow] = await db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.orderCode, orderCode),
          eq(orders.restaurantId, resolved.restaurantId),
          eq(orders.tableId, resolved.tableId),
        ),
      )
      .limit(1);

    if (!orderRow) {
      res.status(404).json({ error: 'Order not found for this table.' });
      return;
    }

    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderRow.id));
    const [payment] = await db
      .select()
      .from(payments)
      .where(eq(payments.orderId, orderRow.id))
      .limit(1);

    res.json({
      order: {
        ...orderRow,
        tableNumber: resolved.tableNumber,
        tableLabel: resolved.tableLabel,
        items,
        payment: payment ?? null,
      },
    });
  } catch (error) {
    console.error('Order lookup failed:', error);
    res.status(500).json({ error: 'Unable to fetch order status.' });
  }
});

publicRouter.post('/assistance', async (req, res) => {
  try {
    const tableToken = String(req.body?.tableToken ?? '').trim();
    const resolved = await resolveVerifiedTable(tableToken);
    if (!resolved) {
      res.status(403).json({ error: 'Invalid table QR session.' });
      return;
    }

    const requestType = String(req.body?.requestType ?? 'call_waiter');
    const validTypes = ['call_waiter', 'request_bill', 'water_refill', 'other'];
    if (!validTypes.includes(requestType)) {
      res.status(400).json({ error: 'Invalid assistance request type.' });
      return;
    }
    const note = String(req.body?.note ?? '').trim().slice(0, 300);

    const [created] = await db
      .insert(assistanceRequests)
      .values({
        restaurantId: resolved.restaurantId,
        tableId: resolved.tableId,
        requestType,
        note,
        status: 'open',
      })
      .returning();

    await db
      .update(restaurantTables)
      .set({ status: 'needs_assistance', updatedAt: new Date() })
      .where(eq(restaurantTables.id, resolved.tableId));

    const labelMap: Record<string, string> = {
      call_waiter: 'Waiter requested',
      request_bill: 'Bill requested',
      water_refill: 'Water refill requested',
      other: 'Guest assistance requested',
    };

    await db.insert(notifications).values({
      restaurantId: resolved.restaurantId,
      targetRole: 'restaurant_staff',
      title: `Table ${resolved.tableNumber}: ${labelMap[requestType]}`,
      message: note || `Guest at ${resolved.tableLabel} needs assistance.`,
      entityType: 'assistance',
      entityId: created.id,
    });

    const hydrated = {
      ...created,
      tableNumber: resolved.tableNumber,
      tableLabel: resolved.tableLabel,
      tableZone: resolved.tableZone,
    };

    emitRestaurantEvent(
      resolved.restaurantId,
      ['staff', 'admin'],
      'assistance:created',
      hydrated,
    );

    res.status(201).json({ assistance: hydrated });
  } catch (error) {
    console.error('Assistance request failed:', error);
    res.status(500).json({ error: 'Failed to submit assistance request.' });
  }
});
