import { Router } from 'express';
import { and, asc, desc, eq, gte, inArray, ne } from 'drizzle-orm';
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
  staffAssignments,
  users,
} from '../../src/db/schema.ts';
import {
  isValidStatusTransition,
  type OrderStatus,
} from '../../src/utils/orderMath.ts';
import { signTableToken } from '../utils/crypto.ts';
import { resolvePublicBaseUrl } from '../utils/url.ts';
import {
  requireAuth,
  requireRole,
  type AuthRequest,
} from '../middleware/auth.ts';
import { emitRestaurantEvent, emitTableEvent } from '../services/realtime.ts';

export const operationsRouter = Router();

async function hydrateOrders(orderRows: Array<typeof orders.$inferSelect>) {
  if (orderRows.length === 0) return [];
  const orderIds = orderRows.map((o) => o.id);
  const tableIds = Array.from(new Set(orderRows.map((o) => o.tableId)));

  const [items, pays, tbls] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
    db.select().from(payments).where(inArray(payments.orderId, orderIds)),
    db.select().from(restaurantTables).where(inArray(restaurantTables.id, tableIds)),
  ]);

  const tableMap = new Map(tbls.map((t) => [t.id, t]));
  return orderRows.map((o) => {
    const tbl = tableMap.get(o.tableId);
    return {
      ...o,
      tableNumber: tbl?.tableNumber ?? 'N/A',
      tableLabel: tbl?.label ?? '',
      tableZone: tbl?.zone ?? '',
      items: items.filter((i) => i.orderId === o.id),
      payment: pays.find((p) => p.orderId === o.id) ?? null,
    };
  });
}

// ============================================================================
// KITCHEN DISPLAY SYSTEM (KDS) ROUTES
// ============================================================================

operationsRouter.get(
  '/kitchen/orders',
  requireAuth,
  requireRole('kitchen_staff', 'restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const rows = await db
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.restaurantId, restaurantId),
            inArray(orders.status, ['placed', 'confirmed', 'preparing', 'ready']),
          ),
        )
        .orderBy(asc(orders.placedAt));

      // Exclude unpaid UPI orders from Kitchen Display
      const kitchenEligible = rows.filter(
        (o) => !(o.paymentMethod === 'upi' && o.paymentStatus !== 'paid'),
      );

      const hydrated = await hydrateOrders(kitchenEligible);
      res.json({ orders: hydrated });
    } catch (error) {
      console.error('Kitchen orders fetch failed:', error);
      res.status(500).json({ error: 'Unable to load kitchen order queue.' });
    }
  },
);

operationsRouter.patch(
  '/kitchen/orders/:id/status',
  requireAuth,
  requireRole('kitchen_staff', 'restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const orderId = Number(req.params.id);
      const nextStatus = String(req.body?.status ?? '') as OrderStatus;
      const rejectionReason = String(req.body?.rejectionReason ?? '').trim().slice(0, 300);

      if (!Number.isInteger(orderId)) {
        res.status(400).json({ error: 'Invalid order ID.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.restaurantId, restaurantId)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      if (existing.paymentMethod === 'upi' && existing.paymentStatus !== 'paid' && nextStatus !== 'cancelled') {
        res.status(409).json({
          error: 'Cannot prepare an unpaid UPI order before payment is confirmed.',
        });
        return;
      }

      const check = isValidStatusTransition(
        existing.status as OrderStatus,
        nextStatus,
        req.authUser!.role,
      );
      if (!check.valid) {
        res.status(400).json({ error: check.reason });
        return;
      }

      if (nextStatus === 'cancelled' && !rejectionReason) {
        res.status(400).json({ error: 'Please provide a reason for rejecting or cancelling this order.' });
        return;
      }

      const now = new Date();
      const patch: Partial<typeof orders.$inferInsert> = {
        status: nextStatus,
        updatedAt: now,
      };
      if (nextStatus === 'confirmed') patch.confirmedAt = now;
      if (nextStatus === 'preparing') patch.preparingAt = now;
      if (nextStatus === 'ready') patch.readyAt = now;
      if (nextStatus === 'cancelled') patch.rejectionReason = rejectionReason;

      const [updated] = await db
        .update(orders)
        .set(patch)
        .where(eq(orders.id, orderId))
        .returning();

      const [hydrated] = await hydrateOrders([updated]);

      if (nextStatus === 'ready') {
        await db.insert(notifications).values({
          restaurantId,
          targetRole: 'restaurant_staff',
          title: `Order ${updated.orderCode} Ready`,
          message: `Ready for pickup and service to Table ${hydrated.tableNumber}.`,
          entityType: 'order',
          entityId: updated.id,
        });
      }

      emitRestaurantEvent(
        restaurantId,
        ['kitchen', 'staff', 'admin'],
        'order:updated',
        hydrated,
      );
      emitTableEvent(updated.tableId, 'order:updated', hydrated, updated.orderCode);

      res.json({ order: hydrated });
    } catch (error) {
      console.error('Kitchen status update failed:', error);
      res.status(500).json({ error: 'Failed to update kitchen order status.' });
    }
  },
);

// ============================================================================
// STAFF FLOOR DASHBOARD ROUTES
// ============================================================================

operationsRouter.get(
  '/staff/overview',
  requireAuth,
  requireRole('restaurant_staff', 'restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;

      const [tables, activeOrders, openAssistance, assignments] = await Promise.all([
        db
          .select()
          .from(restaurantTables)
          .where(eq(restaurantTables.restaurantId, restaurantId))
          .orderBy(asc(restaurantTables.tableNumber)),
        db
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.restaurantId, restaurantId),
              inArray(orders.status, ['placed', 'confirmed', 'preparing', 'ready', 'served']),
            ),
          )
          .orderBy(desc(orders.placedAt)),
        db
          .select()
          .from(assistanceRequests)
          .where(
            and(
              eq(assistanceRequests.restaurantId, restaurantId),
              ne(assistanceRequests.status, 'resolved'),
            ),
          )
          .orderBy(desc(assistanceRequests.createdAt)),
        db
          .select({
            id: staffAssignments.id,
            tableId: staffAssignments.tableId,
            userId: staffAssignments.userId,
            shiftLabel: staffAssignments.shiftLabel,
            staffName: users.name,
          })
          .from(staffAssignments)
          .innerJoin(users, eq(staffAssignments.userId, users.id))
          .where(eq(staffAssignments.restaurantId, restaurantId)),
      ]);

      const hydratedOrders = await hydrateOrders(activeOrders);
      const tableMap = new Map(tables.map((t) => [t.id, t]));

      res.json({
        tables: tables.map((t) => ({
          ...t,
          assignedStaff: assignments.find((a) => a.tableId === t.id) ?? null,
          activeOrders: hydratedOrders.filter((o) => o.tableId === t.id),
        })),
        orders: hydratedOrders,
        assistanceRequests: openAssistance.map((a) => {
          const tbl = tableMap.get(a.tableId);
          return {
            ...a,
            tableNumber: tbl?.tableNumber ?? 'N/A',
            tableLabel: tbl?.label ?? '',
            tableZone: tbl?.zone ?? '',
          };
        }),
      });
    } catch (error) {
      console.error('Staff overview failed:', error);
      res.status(500).json({ error: 'Unable to load floor operations overview.' });
    }
  },
);

operationsRouter.patch(
  '/staff/orders/:id/status',
  requireAuth,
  requireRole('restaurant_staff', 'restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const orderId = Number(req.params.id);
      const nextStatus = String(req.body?.status ?? '') as OrderStatus;
      const collectCash = Boolean(req.body?.collectCash);

      const [existing] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.restaurantId, restaurantId)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const check = isValidStatusTransition(
        existing.status as OrderStatus,
        nextStatus,
        req.authUser!.role,
      );
      if (!check.valid) {
        res.status(400).json({ error: check.reason });
        return;
      }

      const now = new Date();
      const patch: Partial<typeof orders.$inferInsert> = {
        status: nextStatus,
        updatedAt: now,
      };
      if (nextStatus === 'confirmed') patch.confirmedAt = now;
      if (nextStatus === 'served') patch.servedAt = now;
      if (nextStatus === 'completed') patch.completedAt = now;

      if (collectCash && existing.paymentMethod === 'cash' && existing.paymentStatus !== 'paid') {
        patch.paymentStatus = 'paid';
        const [payRow] = await db
          .select()
          .from(payments)
          .where(eq(payments.orderId, existing.id))
          .limit(1);
        if (payRow) {
          await db
            .update(payments)
            .set({ status: 'paid', updatedAt: now })
            .where(eq(payments.id, payRow.id));
          await db.insert(paymentTransactions).values({
            restaurantId,
            paymentId: payRow.id,
            eventType: 'cash_collected',
            amountCents: payRow.amountCents,
            providerRef: `STAFF-${req.authUser!.id}`,
            metadataJson: JSON.stringify({ collectedBy: req.authUser!.name }),
          });
        }
      }

      const [updated] = await db
        .update(orders)
        .set(patch)
        .where(eq(orders.id, orderId))
        .returning();

      const [hydrated] = await hydrateOrders([updated]);

      emitRestaurantEvent(
        restaurantId,
        ['kitchen', 'staff', 'admin'],
        'order:updated',
        hydrated,
      );
      emitTableEvent(updated.tableId, 'order:updated', hydrated, updated.orderCode);

      res.json({ order: hydrated });
    } catch (error) {
      console.error('Staff order update failed:', error);
      res.status(500).json({ error: 'Failed to update order status.' });
    }
  },
);

operationsRouter.patch(
  '/staff/tables/:id/status',
  requireAuth,
  requireRole('restaurant_staff', 'restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const tableId = Number(req.params.id);
      const status = String(req.body?.status ?? '');
      const allowed = ['available', 'occupied', 'reserved', 'needs_assistance'];
      if (!allowed.includes(status)) {
        res.status(400).json({ error: 'Invalid table status.' });
        return;
      }

      const [updated] = await db
        .update(restaurantTables)
        .set({ status, updatedAt: new Date() })
        .where(
          and(
            eq(restaurantTables.id, tableId),
            eq(restaurantTables.restaurantId, restaurantId),
          ),
        )
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Table not found.' });
        return;
      }

      emitRestaurantEvent(restaurantId, ['staff', 'admin'], 'table:updated', updated);
      res.json({ table: updated });
    } catch (error) {
      console.error('Table status update failed:', error);
      res.status(500).json({ error: 'Failed to update table status.' });
    }
  },
);

operationsRouter.patch(
  '/staff/assistance/:id',
  requireAuth,
  requireRole('restaurant_staff', 'restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const id = Number(req.params.id);
      const status = String(req.body?.status ?? 'resolved');
      if (!['acknowledged', 'resolved'].includes(status)) {
        res.status(400).json({ error: 'Invalid assistance status.' });
        return;
      }

      const now = new Date();
      const [updated] = await db
        .update(assistanceRequests)
        .set({
          status,
          resolvedByUserId: status === 'resolved' ? req.authUser!.id : null,
          resolvedAt: status === 'resolved' ? now : null,
        })
        .where(
          and(
            eq(assistanceRequests.id, id),
            eq(assistanceRequests.restaurantId, restaurantId),
          ),
        )
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Assistance request not found.' });
        return;
      }

      if (status === 'resolved') {
        await db
          .update(restaurantTables)
          .set({ status: 'occupied', updatedAt: now })
          .where(eq(restaurantTables.id, updated.tableId));
      }

      emitRestaurantEvent(restaurantId, ['staff', 'admin'], 'assistance:updated', updated);
      emitTableEvent(updated.tableId, 'assistance:updated', updated);

      res.json({ assistance: updated });
    } catch (error) {
      console.error('Assistance update failed:', error);
      res.status(500).json({ error: 'Failed to update assistance request.' });
    }
  },
);

// ============================================================================
// ADMIN ANALYTICS, MENU, TABLES/QR, ORDERS, PAYMENTS, REPORTS & SETTINGS
// ============================================================================

operationsRouter.get(
  '/admin/analytics',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const [allOrders, allPayments, allOrderItems, allTables] = await Promise.all([
        db
          .select()
          .from(orders)
          .where(eq(orders.restaurantId, restaurantId))
          .orderBy(desc(orders.placedAt)),
        db
          .select()
          .from(payments)
          .where(eq(payments.restaurantId, restaurantId)),
        db
          .select({
            itemName: orderItems.itemNameSnapshot,
            quantity: orderItems.quantity,
            lineTotalCents: orderItems.lineTotalCents,
            orderId: orderItems.orderId,
          })
          .from(orderItems)
          .innerJoin(orders, eq(orderItems.orderId, orders.id))
          .where(
            and(
              eq(orders.restaurantId, restaurantId),
              ne(orders.status, 'cancelled'),
            ),
          ),
        db
          .select()
          .from(restaurantTables)
          .where(eq(restaurantTables.restaurantId, restaurantId)),
      ]);

      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);

      const nonCancelled = allOrders.filter((o) => o.status !== 'cancelled');
      const todayOrders = nonCancelled.filter((o) => new Date(o.placedAt) >= startOfToday);
      const todayRevenueCents = allPayments
        .filter((p) => p.status === 'paid' && new Date(p.createdAt) >= startOfToday)
        .reduce((sum, p) => sum + p.amountCents, 0);

      const totalRevenueCents = allPayments
        .filter((p) => p.status === 'paid')
        .reduce((sum, p) => sum + p.amountCents, 0);

      const pendingOrders = allOrders.filter((o) =>
        ['placed', 'confirmed', 'preparing', 'ready'].includes(o.status),
      ).length;
      const completedOrders = allOrders.filter((o) =>
        ['served', 'completed'].includes(o.status),
      ).length;

      const uniqueCustomers = new Set(
        allOrders.map((o) => o.customerName || `Table-${o.tableId}-${o.orderCode}`),
      ).size;

      // Best-selling food items
      const itemSalesMap = new Map<string, { name: string; quantity: number; revenueCents: number }>();
      for (const line of allOrderItems) {
        const cur = itemSalesMap.get(line.itemName) ?? {
          name: line.itemName,
          quantity: 0,
          revenueCents: 0,
        };
        cur.quantity += line.quantity;
        cur.revenueCents += line.lineTotalCents;
        itemSalesMap.set(line.itemName, cur);
      }
      const bestSellingItems = Array.from(itemSalesMap.values())
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 6);

      // Build rolling 12-hour sales distribution ending at the current hour
      const nowHour = new Date().getHours();
      const hourlyBuckets = new Map<number, { label: string; revenue: number; orders: number }>();
      for (let offset = 11; offset >= 0; offset--) {
        const h = (nowHour - offset + 24) % 24;
        const label = `${h.toString().padStart(2, '0')}:00`;
        hourlyBuckets.set(h, { label, revenue: 0, orders: 0 });
      }
      for (const o of nonCancelled) {
        const hr = new Date(o.placedAt).getHours();
        const bucket = hourlyBuckets.get(hr);
        if (bucket) {
          bucket.orders += 1;
          bucket.revenue += Math.round(o.totalCents / 100);
        }
      }

      const paymentBreakdown = {
        upiPaidCents: allPayments
          .filter((p) => p.method === 'upi' && p.status === 'paid')
          .reduce((s, p) => s + p.amountCents, 0),
        cashPaidCents: allPayments
          .filter((p) => p.method === 'cash' && p.status === 'paid')
          .reduce((s, p) => s + p.amountCents, 0),
        pendingCents: allPayments
          .filter((p) => p.status === 'pending')
          .reduce((s, p) => s + p.amountCents, 0),
        refundedCents: allPayments
          .filter((p) => p.status === 'refunded')
          .reduce((s, p) => s + p.amountCents, 0),
      };

      res.json({
        kpis: {
          totalOrders: allOrders.length,
          todayOrders: todayOrders.length,
          todayRevenueCents,
          totalRevenueCents,
          pendingOrders,
          completedOrders,
          totalCustomers: uniqueCustomers,
          activeTables: allTables.filter((t) => t.status === 'occupied' || t.status === 'needs_assistance').length,
          totalTables: allTables.length,
        },
        bestSellingItems,
        hourlySeries: Array.from(hourlyBuckets.values()),
        paymentBreakdown,
      });
    } catch (error) {
      console.error('Admin analytics failed:', error);
      res.status(500).json({ error: 'Unable to load analytics.' });
    }
  },
);

// Menu Management
operationsRouter.get(
  '/admin/menu',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const [cats, items, customs] = await Promise.all([
        db
          .select()
          .from(categories)
          .where(eq(categories.restaurantId, restaurantId))
          .orderBy(asc(categories.sortOrder), asc(categories.id)),
        db
          .select()
          .from(menuItems)
          .where(eq(menuItems.restaurantId, restaurantId))
          .orderBy(asc(menuItems.categoryId), asc(menuItems.id)),
        db
          .select()
          .from(foodCustomizations)
          .where(eq(foodCustomizations.restaurantId, restaurantId)),
      ]);

      res.json({
        categories: cats,
        menuItems: items.map((item) => ({
          ...item,
          customizations: customs.filter((c) => c.menuItemId === item.id),
        })),
      });
    } catch (error) {
      console.error('Admin menu load failed:', error);
      res.status(500).json({ error: 'Unable to load menu catalog.' });
    }
  },
);

operationsRouter.post(
  '/admin/categories',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const name = String(req.body?.name ?? '').trim();
      const description = String(req.body?.description ?? '').trim();
      const sortOrder = Number(req.body?.sortOrder ?? 0);

      if (!name) {
        res.status(400).json({ error: 'Category name is required.' });
        return;
      }

      const [created] = await db
        .insert(categories)
        .values({ restaurantId, name, description, sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0 })
        .returning();

      res.status(201).json({ category: created });
    } catch (error) {
      console.error('Create category failed:', error);
      res.status(500).json({ error: 'Unable to create category.' });
    }
  },
);

operationsRouter.post(
  '/admin/menu-items',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const name = String(req.body?.name ?? '').trim();
      const description = String(req.body?.description ?? '').trim();
      const categoryId = Number(req.body?.categoryId);
      const priceRupees = Number(req.body?.price);
      const isVeg = Boolean(req.body?.isVeg);
      const isRecommended = Boolean(req.body?.isRecommended);
      const isAvailable = req.body?.isAvailable !== false;
      const specialOfferLabel = req.body?.specialOfferLabel
        ? String(req.body.specialOfferLabel).trim().slice(0, 60)
        : null;
      const prepTimeMinutes = Math.max(1, Math.min(120, Number(req.body?.prepTimeMinutes ?? 15)));
      const rawImageUrl = req.body?.imageUrl ? String(req.body.imageUrl).trim() : null;

      // Validate imageUrl against safe schemes (relative asset path, https, or image data URL)
      const imageUrl =
        rawImageUrl &&
        (rawImageUrl.startsWith('/src/assets/') ||
          rawImageUrl.startsWith('https://') ||
          rawImageUrl.startsWith('data:image/'))
          ? rawImageUrl
          : null;

      if (!name || !Number.isInteger(categoryId) || !Number.isFinite(priceRupees) || priceRupees <= 0) {
        res.status(400).json({ error: 'Valid item name, category, and positive price are required.' });
        return;
      }

      const [created] = await db
        .insert(menuItems)
        .values({
          restaurantId,
          categoryId,
          name,
          description,
          priceCents: Math.round(priceRupees * 100),
          imageUrl,
          isVeg,
          isAvailable,
          isRecommended,
          specialOfferLabel,
          prepTimeMinutes,
        })
        .returning();

      emitRestaurantEvent(restaurantId, ['admin'], 'menu:updated', created);
      res.status(201).json({ menuItem: { ...created, customizations: [] } });
    } catch (error) {
      console.error('Create menu item failed:', error);
      res.status(500).json({ error: 'Failed to add menu item.' });
    }
  },
);

operationsRouter.patch(
  '/admin/menu-items/:id',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid menu item ID.' });
        return;
      }

      const patch: Partial<typeof menuItems.$inferInsert> = { updatedAt: new Date() };
      if (req.body?.name !== undefined) patch.name = String(req.body.name).trim();
      if (req.body?.description !== undefined) patch.description = String(req.body.description).trim();
      if (req.body?.categoryId !== undefined) patch.categoryId = Number(req.body.categoryId);
      if (req.body?.price !== undefined) {
        const p = Number(req.body.price);
        if (!Number.isFinite(p) || p <= 0) {
          res.status(400).json({ error: 'Price must be positive.' });
          return;
        }
        patch.priceCents = Math.round(p * 100);
      }
      if (req.body?.isVeg !== undefined) patch.isVeg = Boolean(req.body.isVeg);
      if (req.body?.isAvailable !== undefined) patch.isAvailable = Boolean(req.body.isAvailable);
      if (req.body?.isRecommended !== undefined) patch.isRecommended = Boolean(req.body.isRecommended);
      if (req.body?.specialOfferLabel !== undefined) {
        patch.specialOfferLabel = req.body.specialOfferLabel
          ? String(req.body.specialOfferLabel).trim()
          : null;
      }
      if (req.body?.imageUrl !== undefined) {
        const raw = req.body.imageUrl ? String(req.body.imageUrl).trim() : null;
        patch.imageUrl =
          raw &&
          (raw.startsWith('/src/assets/') ||
            raw.startsWith('https://') ||
            raw.startsWith('data:image/'))
            ? raw
            : null;
      }

      const [updated] = await db
        .update(menuItems)
        .set(patch)
        .where(and(eq(menuItems.id, id), eq(menuItems.restaurantId, restaurantId)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Menu item not found.' });
        return;
      }

      res.json({ menuItem: updated });
    } catch (error) {
      console.error('Update menu item failed:', error);
      res.status(500).json({ error: 'Failed to update menu item.' });
    }
  },
);

operationsRouter.delete(
  '/admin/menu-items/:id',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const id = Number(req.params.id);
      const deleted = await db
        .delete(menuItems)
        .where(and(eq(menuItems.id, id), eq(menuItems.restaurantId, restaurantId)))
        .returning({ id: menuItems.id });

      if (deleted.length === 0) {
        res.status(404).json({ error: 'Menu item not found.' });
        return;
      }
      res.json({ deletedId: id });
    } catch (error) {
      console.error('Delete menu item failed:', error);
      res.status(409).json({
        error: 'Cannot delete an item referenced by historical orders. Mark it unavailable instead.',
      });
    }
  },
);

operationsRouter.post(
  '/admin/menu-items/:id/customizations',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const menuItemId = Number(req.params.id);
      const groupName = String(req.body?.groupName ?? 'Add-ons').trim();
      const optionName = String(req.body?.optionName ?? '').trim();
      const priceDelta = Number(req.body?.priceDelta ?? 0);

      if (!optionName) {
        res.status(400).json({ error: 'Option name is required.' });
        return;
      }

      const [created] = await db
        .insert(foodCustomizations)
        .values({
          restaurantId,
          menuItemId,
          groupName,
          optionName,
          priceDeltaCents: Math.max(0, Math.round(priceDelta * 100)),
          isRequired: Boolean(req.body?.isRequired),
          isAvailable: true,
        })
        .returning();

      res.status(201).json({ customization: created });
    } catch (error) {
      console.error('Add customization failed:', error);
      res.status(500).json({ error: 'Failed to add customization.' });
    }
  },
);

// Tables & QR Management
operationsRouter.get(
  '/admin/tables',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const [rest] = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);

      const tbls = await db
        .select()
        .from(restaurantTables)
        .where(eq(restaurantTables.restaurantId, restaurantId))
        .orderBy(asc(restaurantTables.tableNumber));

      const qrs = await db
        .select()
        .from(qrCodes)
        .where(eq(qrCodes.restaurantId, restaurantId));

      const activeOrders = await db
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.restaurantId, restaurantId),
            inArray(orders.status, ['placed', 'confirmed', 'preparing', 'ready', 'served']),
          ),
        );

      const baseUrl = resolvePublicBaseUrl(req);
      const qrMap = new Map(qrs.map((q) => [q.tableId, q]));

      const enriched = await Promise.all(
        tbls.map(async (t) => {
          const qr = qrMap.get(t.id);
          const menuUrl = qr
            ? `${baseUrl}/dine/${rest.slug}/${encodeURIComponent(qr.token)}`
            : null;
          const qrDataUrl = menuUrl
            ? await QRCode.toDataURL(menuUrl, { width: 280, margin: 2 })
            : null;
          return {
            ...t,
            qrCode: qr
              ? {
                  ...qr,
                  menuUrl,
                  qrDataUrl,
                }
              : null,
            activeOrderCount: activeOrders.filter((o) => o.tableId === t.id).length,
          };
        }),
      );

      res.json({ tables: enriched });
    } catch (error) {
      console.error('Admin tables load failed:', error);
      res.status(500).json({ error: 'Failed to load tables and QR codes.' });
    }
  },
);

operationsRouter.post(
  '/admin/tables',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const tableNumber = String(req.body?.tableNumber ?? '').trim().toUpperCase();
      const label = String(req.body?.label ?? '').trim() || `Table ${tableNumber}`;
      const zone = String(req.body?.zone ?? 'Main Dining').trim();
      const capacity = Math.max(1, Math.min(24, Number(req.body?.capacity ?? 4)));

      if (!tableNumber) {
        res.status(400).json({ error: 'Table number (e.g. T-07) is required.' });
        return;
      }

      const [createdTable] = await db
        .insert(restaurantTables)
        .values({
          restaurantId,
          tableNumber,
          label,
          zone,
          capacity,
          status: 'available',
          isActive: true,
        })
        .returning();

      const token = signTableToken(restaurantId, createdTable.id);
      const [createdQr] = await db
        .insert(qrCodes)
        .values({
          restaurantId,
          tableId: createdTable.id,
          token,
          scanCount: 0,
          isActive: true,
        })
        .returning();

      const [rest] = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);

      const baseUrl = resolvePublicBaseUrl(req);
      const menuUrl = `${baseUrl}/dine/${rest.slug}/${encodeURIComponent(token)}`;
      const qrDataUrl = await QRCode.toDataURL(menuUrl, { width: 280, margin: 2 });

      res.status(201).json({
        table: {
          ...createdTable,
          qrCode: { ...createdQr, menuUrl, qrDataUrl },
          activeOrderCount: 0,
        },
      });
    } catch (error) {
      console.error('Create table failed:', error);
      res.status(409).json({ error: 'Table number already exists or could not be created.' });
    }
  },
);

operationsRouter.patch(
  '/admin/tables/:id',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const id = Number(req.params.id);
      const patch: Partial<typeof restaurantTables.$inferInsert> = { updatedAt: new Date() };
      if (req.body?.label !== undefined) patch.label = String(req.body.label).trim();
      if (req.body?.zone !== undefined) patch.zone = String(req.body.zone).trim();
      if (req.body?.capacity !== undefined) patch.capacity = Math.max(1, Number(req.body.capacity));
      if (req.body?.isActive !== undefined) patch.isActive = Boolean(req.body.isActive);
      if (req.body?.status !== undefined) patch.status = String(req.body.status);

      const [updated] = await db
        .update(restaurantTables)
        .set(patch)
        .where(
          and(
            eq(restaurantTables.id, id),
            eq(restaurantTables.restaurantId, restaurantId),
          ),
        )
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Table not found.' });
        return;
      }

      if (req.body?.isActive !== undefined) {
        await db
          .update(qrCodes)
          .set({ isActive: Boolean(req.body.isActive), updatedAt: new Date() })
          .where(eq(qrCodes.tableId, id));
      }

      res.json({ table: updated });
    } catch (error) {
      console.error('Update table failed:', error);
      res.status(500).json({ error: 'Failed to update table.' });
    }
  },
);

operationsRouter.post(
  '/admin/tables/:id/regenerate-qr',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const tableId = Number(req.params.id);
      const [tbl] = await db
        .select()
        .from(restaurantTables)
        .where(
          and(
            eq(restaurantTables.id, tableId),
            eq(restaurantTables.restaurantId, restaurantId),
          ),
        )
        .limit(1);

      if (!tbl) {
        res.status(404).json({ error: 'Table not found.' });
        return;
      }

      const newToken = signTableToken(restaurantId, tableId);
      const [updatedQr] = await db
        .update(qrCodes)
        .set({ token: newToken, isActive: true, updatedAt: new Date() })
        .where(eq(qrCodes.tableId, tableId))
        .returning();

      const [rest] = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);

      const baseUrl = resolvePublicBaseUrl(req);
      const menuUrl = `${baseUrl}/dine/${rest.slug}/${encodeURIComponent(newToken)}`;
      const qrDataUrl = await QRCode.toDataURL(menuUrl, { width: 280, margin: 2 });

      res.json({ qrCode: { ...updatedQr, menuUrl, qrDataUrl } });
    } catch (error) {
      console.error('Regenerate QR failed:', error);
      res.status(500).json({ error: 'Failed to regenerate QR code.' });
    }
  },
);

// Admin Order Management
operationsRouter.get(
  '/admin/orders',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const statusFilter = req.query.status ? String(req.query.status) : '';
      const tableFilter = req.query.tableId ? Number(req.query.tableId) : null;

      const rows = await db
        .select()
        .from(orders)
        .where(eq(orders.restaurantId, restaurantId))
        .orderBy(desc(orders.placedAt))
        .limit(200);

      const filtered = rows.filter((o) => {
        if (statusFilter && statusFilter !== 'all' && o.status !== statusFilter) return false;
        if (tableFilter && Number.isInteger(tableFilter) && o.tableId !== tableFilter) return false;
        return true;
      });

      const hydrated = await hydrateOrders(filtered);
      res.json({ orders: hydrated });
    } catch (error) {
      console.error('Admin orders failed:', error);
      res.status(500).json({ error: 'Failed to load orders.' });
    }
  },
);

// Admin Payments & Refunds
operationsRouter.get(
  '/admin/payments',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const [payRows, txRows, ordRows] = await Promise.all([
        db
          .select()
          .from(payments)
          .where(eq(payments.restaurantId, restaurantId))
          .orderBy(desc(payments.createdAt))
          .limit(200),
        db
          .select()
          .from(paymentTransactions)
          .where(eq(paymentTransactions.restaurantId, restaurantId))
          .orderBy(desc(paymentTransactions.createdAt))
          .limit(300),
        db
          .select({
            id: orders.id,
            orderCode: orders.orderCode,
            customerName: orders.customerName,
            tableId: orders.tableId,
          })
          .from(orders)
          .where(eq(orders.restaurantId, restaurantId)),
      ]);

      const orderMap = new Map(ordRows.map((o) => [o.id, o]));
      res.json({
        payments: payRows.map((p) => ({
          ...p,
          orderCode: orderMap.get(p.orderId)?.orderCode ?? `#${p.orderId}`,
          customerName: orderMap.get(p.orderId)?.customerName ?? 'Walk-in Guest',
          transactions: txRows.filter((t) => t.paymentId === p.id),
        })),
      });
    } catch (error) {
      console.error('Admin payments failed:', error);
      res.status(500).json({ error: 'Failed to load payment records.' });
    }
  },
);

operationsRouter.post(
  '/admin/payments/:id/collect-cash',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const id = Number(req.params.id);
      const [payRow] = await db
        .select()
        .from(payments)
        .where(and(eq(payments.id, id), eq(payments.restaurantId, restaurantId)))
        .limit(1);

      if (!payRow || (payRow.method !== 'cash' && payRow.method !== 'upi')) {
        res.status(404).json({ error: 'Pending payment not found.' });
        return;
      }

      const now = new Date();
      const [updated] = await db
        .update(payments)
        .set({
          status: 'paid',
          providerPaymentId:
            payRow.providerPaymentId ??
            (payRow.method === 'upi' ? `STAFF-VERIFIED-${req.authUser!.id}` : null),
          updatedAt: now,
        })
        .where(eq(payments.id, id))
        .returning();

      const [existingOrder] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, payRow.orderId))
        .limit(1);

      await db
        .update(orders)
        .set({
          paymentStatus: 'paid',
          status: existingOrder?.status === 'placed' ? 'confirmed' : existingOrder?.status,
          confirmedAt: existingOrder?.confirmedAt ?? now,
          updatedAt: now,
        })
        .where(eq(orders.id, payRow.orderId));

      await db.insert(paymentTransactions).values({
        restaurantId,
        paymentId: id,
        eventType: payRow.method === 'upi' ? 'upi_payment_confirmed' : 'cash_collected',
        amountCents: payRow.amountCents,
        providerRef: `ADMIN-${req.authUser!.id}`,
        metadataJson: JSON.stringify({ collectedBy: req.authUser!.name, method: payRow.method }),
      });

      emitRestaurantEvent(restaurantId, ['admin'], 'payment:updated', updated);
      res.json({ payment: updated });
    } catch (error) {
      console.error('Collect payment failed:', error);
      res.status(500).json({ error: 'Failed to mark payment collected.' });
    }
  },
);

operationsRouter.post(
  '/admin/payments/:id/refund',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const id = Number(req.params.id);
      const reason = String(req.body?.reason ?? '').trim().slice(0, 300);

      if (!reason) {
        res.status(400).json({ error: 'Please specify a refund reason.' });
        return;
      }

      const [payRow] = await db
        .select()
        .from(payments)
        .where(and(eq(payments.id, id), eq(payments.restaurantId, restaurantId)))
        .limit(1);

      if (!payRow) {
        res.status(404).json({ error: 'Payment not found.' });
        return;
      }
      if (payRow.status !== 'paid') {
        res.status(400).json({ error: 'Only paid transactions can be refunded.' });
        return;
      }

      const now = new Date();
      const [updated] = await db
        .update(payments)
        .set({
          status: 'refunded',
          refundReason: reason,
          refundedAt: now,
          updatedAt: now,
        })
        .where(eq(payments.id, id))
        .returning();

      await db
        .update(orders)
        .set({ paymentStatus: 'refunded', updatedAt: now })
        .where(eq(orders.id, payRow.orderId));

      await db.insert(paymentTransactions).values({
        restaurantId,
        paymentId: id,
        eventType: 'refund_processed',
        amountCents: payRow.amountCents,
        providerRef: payRow.providerPaymentId ?? payRow.receiptNumber,
        metadataJson: JSON.stringify({ reason, authorizedBy: req.authUser!.email }),
      });

      emitRestaurantEvent(restaurantId, ['admin'], 'payment:updated', updated);
      res.json({ payment: updated });
    } catch (error) {
      console.error('Refund failed:', error);
      res.status(500).json({ error: 'Failed to process refund.' });
    }
  },
);

// Reports & CSV Export
operationsRouter.get(
  '/admin/reports',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const period = String(req.query.period ?? 'monthly');
      const now = new Date();
      const since = new Date(now);
      if (period === 'daily') since.setDate(now.getDate() - 1);
      else if (period === 'weekly') since.setDate(now.getDate() - 7);
      else since.setDate(now.getDate() - 30);

      const ordRows = await db
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.restaurantId, restaurantId),
            gte(orders.placedAt, since),
          ),
        )
        .orderBy(desc(orders.placedAt));

      const hydrated = await hydrateOrders(ordRows);

      const grossRevenueCents = hydrated
        .filter((o) => o.paymentStatus === 'paid')
        .reduce((s, o) => s + o.totalCents, 0);
      const taxCollectedCents = hydrated
        .filter((o) => o.paymentStatus === 'paid')
        .reduce((s, o) => s + o.taxCents, 0);
      const serviceCollectedCents = hydrated
        .filter((o) => o.paymentStatus === 'paid')
        .reduce((s, o) => s + o.serviceChargeCents, 0);

      if (String(req.query.format) === 'csv') {
        const csvLines = [
          'Order Code,Date,Table,Customer,Status,Payment Method,Payment Status,Subtotal (INR),Tax (INR),Service (INR),Total (INR)',
          ...hydrated.map((o) =>
            [
              o.orderCode,
              new Date(o.placedAt).toISOString(),
              o.tableNumber,
              `"${(o.customerName ?? 'Guest').replace(/"/g, '""')}"`,
              o.status,
              o.paymentMethod,
              o.paymentStatus,
              (o.subtotalCents / 100).toFixed(2),
              (o.taxCents / 100).toFixed(2),
              (o.serviceChargeCents / 100).toFixed(2),
              (o.totalCents / 100).toFixed(2),
            ].join(','),
          ),
        ];
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="smart-dine-${period}-report.csv"`);
        res.send(csvLines.join('\n'));
        return;
      }

      res.json({
        period,
        summary: {
          orderCount: hydrated.length,
          paidCount: hydrated.filter((o) => o.paymentStatus === 'paid').length,
          cancelledCount: hydrated.filter((o) => o.status === 'cancelled').length,
          grossRevenueCents,
          taxCollectedCents,
          serviceCollectedCents,
          averageOrderValueCents:
            hydrated.length > 0 ? Math.round(grossRevenueCents / hydrated.length) : 0,
        },
        orders: hydrated,
      });
    } catch (error) {
      console.error('Reports generation failed:', error);
      res.status(500).json({ error: 'Failed to generate report.' });
    }
  },
);

// Settings & Restaurant Profile
operationsRouter.get(
  '/admin/settings',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const [[rest], [settings]] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1),
        db
          .select()
          .from(restaurantSettings)
          .where(eq(restaurantSettings.restaurantId, restaurantId))
          .limit(1),
      ]);
      res.json({ restaurant: rest, settings });
    } catch (error) {
      console.error('Settings load failed:', error);
      res.status(500).json({ error: 'Failed to load restaurant settings.' });
    }
  },
);

operationsRouter.patch(
  '/admin/settings',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const taxRatePercent = Math.max(0, Math.min(30, Number(req.body?.taxRatePercent ?? 5)));
      const serviceChargePercent = Math.max(
        0,
        Math.min(30, Number(req.body?.serviceChargePercent ?? 5)),
      );

      const rawScannerUrl = req.body?.upiScannerImageUrl
        ? String(req.body.upiScannerImageUrl).trim()
        : null;
      const upiScannerImageUrl =
        rawScannerUrl &&
        (rawScannerUrl.startsWith('https://') || rawScannerUrl.startsWith('data:image/'))
          ? rawScannerUrl
          : null;

      const upiId = String(req.body?.upiId ?? '').trim().slice(0, 120) || 'emberandoak@okaxis';
      const upiMerchantName =
        String(req.body?.upiMerchantName ?? '').trim().slice(0, 120) || 'Ember & Oak Bistro';

      const [updatedSettings] = await db
        .update(restaurantSettings)
        .set({
          taxRatePercent,
          serviceChargePercent,
          autoConfirmCashOrders: Boolean(req.body?.autoConfirmCashOrders),
          upiEnabled: Boolean(req.body?.upiEnabled),
          upiId,
          upiMerchantName,
          upiScannerImageUrl,
          cashEnabled: Boolean(req.body?.cashEnabled),
          kitchenSoundEnabled: Boolean(req.body?.kitchenSoundEnabled),
          updatedAt: new Date(),
        })
        .where(eq(restaurantSettings.restaurantId, restaurantId))
        .returning();

      if (req.body?.restaurantName) {
        await db
          .update(restaurants)
          .set({
            name: String(req.body.restaurantName).trim(),
            tagline: String(req.body?.tagline ?? '').trim(),
            address: String(req.body?.address ?? '').trim(),
            phone: String(req.body?.phone ?? '').trim(),
            updatedAt: new Date(),
          })
          .where(eq(restaurants.id, restaurantId));
      }

      res.json({ settings: updatedSettings });
    } catch (error) {
      console.error('Settings update failed:', error);
      res.status(500).json({ error: 'Failed to update restaurant settings.' });
    }
  },
);
