import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { db, pool } from './index.ts';
import {
  categories,
  foodCustomizations,
  menuItems,
  orderItems,
  orders,
  payments,
  paymentTransactions,
  qrCodes,
  restaurants,
  restaurantSettings,
  restaurantTables,
  roles,
} from './schema.ts';
import { signTableToken, verifyTableToken } from '../../server/utils/crypto.ts';

let seeded = false;

export const GENERATED_IMAGES = {
  hero: '/src/assets/images/hero_smart_dine_1796881016634.jpg',
  burrata: '/src/assets/images/dish_truffle_burrata_1796881016265.jpg',
  tandoori: '/src/assets/images/dish_smoked_tandoori_1796881018017.jpg',
  burger: '/src/assets/images/dish_wagyu_burger_1796881018154.jpg',
  risotto: '/src/assets/images/dish_saffron_risotto_1796881018097.jpg',
  tiramisu: '/src/assets/images/dish_tiramisu_espresso_1796881020175.jpg',
};

export async function ensureSeedData(): Promise<number> {
  if (!seeded) {
    // Auto-bootstrap schema on fresh Cloud SQL / Render / Railway Postgres databases
    const tableCheck = await pool.query<{ tbl: string | null }>(
      "SELECT to_regclass('public.roles') AS tbl",
    );
    if (!tableCheck.rows[0]?.tbl) {
      const schemaPath = path.resolve(process.cwd(), 'database', 'schema.sql');
      if (fs.existsSync(schemaPath)) {
        const schemaSql = fs.readFileSync(schemaPath, 'utf8');
        await pool.query(schemaSql);
      }
    }
  }

  if (seeded) {
    const existing = await db
      .select({ id: restaurants.id })
      .from(restaurants)
      .where(eq(restaurants.slug, 'ember-oak-bistro'))
      .limit(1);
    if (existing.length > 0) return existing[0].id;
  }

  // 1. Seed Roles
  const roleDefinitions = [
    { name: 'super_admin', description: 'Multi-restaurant platform owner with full privileges' },
    { name: 'restaurant_admin', description: 'Restaurant manager for menu, tables, payments, and analytics' },
    { name: 'kitchen_staff', description: 'Kitchen Display System operator for live food preparation' },
    { name: 'restaurant_staff', description: 'Floor host and waiter managing tables and assistance' },
  ];

  for (const r of roleDefinitions) {
    await db
      .insert(roles)
      .values(r)
      .onConflictDoNothing({ target: roles.name });
  }

  // 2. Seed Default Restaurant
  let existingRestaurants = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.slug, 'ember-oak-bistro'))
    .limit(1);

  let restaurantId: number;
  if (existingRestaurants.length === 0) {
    const [created] = await db
      .insert(restaurants)
      .values({
        name: 'Ember & Oak Bistro',
        slug: 'ember-oak-bistro',
        tagline: 'Wood-fired seasonal plates & craft pours',
        address: '42 Indiranagar 100 Feet Rd, Bengaluru',
        phone: '+91 80 4123 8890',
        email: 'hello@emberandoak.smartdine.app',
        currency: 'INR',
        isActive: true,
      })
      .returning();
    restaurantId = created.id;

    await db.insert(restaurantSettings).values({
      restaurantId,
      taxRatePercent: 5,
      serviceChargePercent: 5,
      autoConfirmCashOrders: true,
      upiEnabled: true,
      upiId: 'emberandoak@okaxis',
      upiMerchantName: 'Ember & Oak Bistro',
      cashEnabled: true,
      kitchenSoundEnabled: true,
    });
  } else {
    restaurantId = existingRestaurants[0].id;
  }

  // 3. Seed Categories & Menu Items if empty
  const existingCats = await db
    .select()
    .from(categories)
    .where(eq(categories.restaurantId, restaurantId));

  let seededItems: Array<{ id: number; name: string; priceCents: number }> = [];

  if (existingCats.length === 0) {
    const insertedCats = await db
      .insert(categories)
      .values([
        { restaurantId, name: 'Starters', description: 'Small plates & wood-fired openers', sortOrder: 1 },
        { restaurantId, name: 'Main Course', description: 'Signature kitchen entrees', sortOrder: 2 },
        { restaurantId, name: 'Drinks', description: 'Cold brews, tonics & botanical zero-proof', sortOrder: 3 },
        { restaurantId, name: 'Desserts', description: 'House-made patisserie finishes', sortOrder: 4 },
      ])
      .returning();

    const catByName = new Map(insertedCats.map((c) => [c.name, c.id]));

    const insertedItems = await db
      .insert(menuItems)
      .values([
        {
          restaurantId,
          categoryId: catByName.get('Starters')!,
          name: 'Truffle Burrata & Heirloom Toast',
          description: 'Artisanal Pugliese burrata, roasted heirloom cherry tomatoes, cold-pressed basil oil, and charred country sourdough.',
          priceCents: 48000,
          imageUrl: GENERATED_IMAGES.burrata,
          isVeg: true,
          isAvailable: true,
          isRecommended: true,
          specialOfferLabel: 'Chef Signature',
          prepTimeMinutes: 10,
        },
        {
          restaurantId,
          categoryId: catByName.get('Starters')!,
          name: 'Charcoal Smoked Tandoori Skewers',
          description: 'Free-range chicken thighs marinated 24 hours in Kashmiri chili and hung curd, served with mint chutney and pickled shallots.',
          priceCents: 54000,
          imageUrl: GENERATED_IMAGES.tandoori,
          isVeg: false,
          isAvailable: true,
          isRecommended: true,
          specialOfferLabel: 'Most Ordered',
          prepTimeMinutes: 14,
        },
        {
          restaurantId,
          categoryId: catByName.get('Main Course')!,
          name: 'Seared Wagyu Brioche Burger',
          description: 'Double-seared wagyu patty, aged sharp cheddar, balsamic caramelized shallots, butter lettuce, and rosemary shoestring fries.',
          priceCents: 72000,
          imageUrl: GENERATED_IMAGES.burger,
          isVeg: false,
          isAvailable: true,
          isRecommended: true,
          specialOfferLabel: '15% Off Lunch',
          prepTimeMinutes: 16,
        },
        {
          restaurantId,
          categoryId: catByName.get('Main Course')!,
          name: 'Saffron Wild Mushroom Risotto',
          description: 'Carnaroli rice slow-simmered in Kashmiri saffron vegetable broth with roasted chanterelles, aged parmesan, and lemon thyme.',
          priceCents: 64000,
          imageUrl: GENERATED_IMAGES.risotto,
          isVeg: true,
          isAvailable: true,
          isRecommended: true,
          specialOfferLabel: null,
          prepTimeMinutes: 18,
        },
        {
          restaurantId,
          categoryId: catByName.get('Main Course')!,
          name: 'Wood-Fired Herb Flatbread',
          description: 'Blistered 48-hour fermented dough topped with confit garlic, fior di latte, wild arugula, and smoked sea salt.',
          priceCents: 42000,
          imageUrl: null,
          isVeg: true,
          isAvailable: true,
          isRecommended: false,
          specialOfferLabel: null,
          prepTimeMinutes: 12,
        },
        {
          restaurantId,
          categoryId: catByName.get('Drinks')!,
          name: 'Sparkling Espresso Orange Tonic',
          description: 'Double-shot single-origin espresso layered over botanical tonic water with fresh rosemary and dehydrated blood orange.',
          priceCents: 26000,
          imageUrl: null,
          isVeg: true,
          isAvailable: true,
          isRecommended: true,
          specialOfferLabel: 'House Craft',
          prepTimeMinutes: 5,
        },
        {
          restaurantId,
          categoryId: catByName.get('Drinks')!,
          name: 'Yuzu Elderflower Spritz',
          description: 'Japanese yuzu juice shaken with elderflower cordial, crushed mint, and chilled sparkling mineral water.',
          priceCents: 24000,
          imageUrl: null,
          isVeg: true,
          isAvailable: true,
          isRecommended: false,
          specialOfferLabel: null,
          prepTimeMinutes: 4,
        },
        {
          restaurantId,
          categoryId: catByName.get('Desserts')!,
          name: 'Classic Espresso Mascarpone Tiramisu',
          description: 'Savoiardi biscuits soaked in freshly pulled espresso, whipped mascarpone cream, and Valrhona dark cocoa dusting.',
          priceCents: 38000,
          imageUrl: GENERATED_IMAGES.tiramisu,
          isVeg: true,
          isAvailable: true,
          isRecommended: true,
          specialOfferLabel: 'Sweet Finish',
          prepTimeMinutes: 6,
        },
      ])
      .returning();

    seededItems = insertedItems.map((i) => ({ id: i.id, name: i.name, priceCents: i.priceCents }));

    // Add customizations for rich menu items
    const itemByName = new Map(insertedItems.map((i) => [i.name, i.id]));
    await db.insert(foodCustomizations).values([
      {
        restaurantId,
        menuItemId: itemByName.get('Truffle Burrata & Heirloom Toast')!,
        groupName: 'Add-ons',
        optionName: 'Extra Sourdough Slices',
        priceDeltaCents: 6000,
        isRequired: false,
      },
      {
        restaurantId,
        menuItemId: itemByName.get('Truffle Burrata & Heirloom Toast')!,
        groupName: 'Add-ons',
        optionName: 'Black Truffle Shavings',
        priceDeltaCents: 14000,
        isRequired: false,
      },
      {
        restaurantId,
        menuItemId: itemByName.get('Charcoal Smoked Tandoori Skewers')!,
        groupName: 'Spice Level',
        optionName: 'Mild & Smoky',
        priceDeltaCents: 0,
        isRequired: false,
      },
      {
        restaurantId,
        menuItemId: itemByName.get('Charcoal Smoked Tandoori Skewers')!,
        groupName: 'Spice Level',
        optionName: 'Fiery Kashmiri Heat',
        priceDeltaCents: 0,
        isRequired: false,
      },
      {
        restaurantId,
        menuItemId: itemByName.get('Charcoal Smoked Tandoori Skewers')!,
        groupName: 'Add-ons',
        optionName: 'Extra Mint Chutney & Laccha Onion',
        priceDeltaCents: 5000,
        isRequired: false,
      },
      {
        restaurantId,
        menuItemId: itemByName.get('Seared Wagyu Brioche Burger')!,
        groupName: 'Add-ons',
        optionName: 'Truffle Parmesan Fries Upgrade',
        priceDeltaCents: 9000,
        isRequired: false,
      },
      {
        restaurantId,
        menuItemId: itemByName.get('Seared Wagyu Brioche Burger')!,
        groupName: 'Add-ons',
        optionName: 'Double Aged Cheddar Slice',
        priceDeltaCents: 7500,
        isRequired: false,
      },
      {
        restaurantId,
        menuItemId: itemByName.get('Saffron Wild Mushroom Risotto')!,
        groupName: 'Add-ons',
        optionName: 'Extra Roasted Chanterelles',
        priceDeltaCents: 11000,
        isRequired: false,
      },
      {
        restaurantId,
        menuItemId: itemByName.get('Classic Espresso Mascarpone Tiramisu')!,
        groupName: 'Add-ons',
        optionName: 'Side Shot of Hot Espresso',
        priceDeltaCents: 8000,
        isRequired: false,
      },
    ]);
  }

  // 4. Seed Tables & Signed QR Codes if empty
  const existingTables = await db
    .select()
    .from(restaurantTables)
    .where(eq(restaurantTables.restaurantId, restaurantId));

  let tableIds: number[] = existingTables.map((t) => t.id);

  if (existingTables.length === 0) {
    const insertedTables = await db
      .insert(restaurantTables)
      .values([
        { restaurantId, tableNumber: 'T-01', label: 'Window Booth 1', capacity: 4, zone: 'Main Dining', status: 'occupied' },
        { restaurantId, tableNumber: 'T-02', label: 'Window Booth 2', capacity: 4, zone: 'Main Dining', status: 'available' },
        { restaurantId, tableNumber: 'T-03', label: 'Chef Counter', capacity: 2, zone: 'Open Kitchen', status: 'occupied' },
        { restaurantId, tableNumber: 'T-04', label: 'Center Oak 4', capacity: 6, zone: 'Main Dining', status: 'available' },
        { restaurantId, tableNumber: 'T-05', label: 'Patio Terrace 1', capacity: 4, zone: 'Garden Patio', status: 'reserved' },
        { restaurantId, tableNumber: 'T-06', label: 'Private Alcove', capacity: 8, zone: 'Lounge', status: 'available' },
      ])
      .returning();

    tableIds = insertedTables.map((t) => t.id);

    for (const tbl of insertedTables) {
      await db.insert(qrCodes).values({
        restaurantId,
        tableId: tbl.id,
        token: signTableToken(restaurantId, tbl.id),
        scanCount: tbl.tableNumber === 'T-01' ? 14 : tbl.tableNumber === 'T-03' ? 9 : 4,
        isActive: true,
      });
    }
  } else {
    // Re-sign any existing QR tokens only if signing secret rotated before persistent derivation
    const existingQrs = await db
      .select()
      .from(qrCodes)
      .where(eq(qrCodes.restaurantId, restaurantId));
    for (const qr of existingQrs) {
      if (qr.isActive && !verifyTableToken(qr.token)) {
        await db
          .update(qrCodes)
          .set({ token: signTableToken(restaurantId, qr.tableId), updatedAt: new Date() })
          .where(eq(qrCodes.id, qr.id));
      }
    }
  }

  // 5. Seed Realistic Initial Orders & Payments for Real Analytics (only if zero orders exist)
  const existingOrders = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.restaurantId, restaurantId))
    .limit(1);

  if (existingOrders.length === 0 && tableIds.length >= 3) {
    const itemsList =
      seededItems.length > 0
        ? seededItems
        : await db
            .select({ id: menuItems.id, name: menuItems.name, priceCents: menuItems.priceCents })
            .from(menuItems)
            .where(eq(menuItems.restaurantId, restaurantId));

    if (itemsList.length >= 4) {
      const now = Date.now();
      const sampleOrders = [
        {
          orderCode: 'SD-1001-A1',
          tableId: tableIds[0],
          customerName: 'Aarav Mehta',
          status: 'preparing',
          paymentMethod: 'upi',
          paymentStatus: 'paid',
          specialInstructions: 'Extra basil oil on the side, please.',
          placedAt: new Date(now - 9 * 60_000),
          confirmedAt: new Date(now - 8 * 60_000),
          preparingAt: new Date(now - 5 * 60_000),
          lines: [
            { item: itemsList[0], qty: 1 },
            { item: itemsList[2], qty: 1 },
          ],
        },
        {
          orderCode: 'SD-1002-B4',
          tableId: tableIds[2],
          customerName: 'Priya Nair',
          status: 'confirmed',
          paymentMethod: 'upi',
          paymentStatus: 'paid',
          specialInstructions: 'Less spicy for skewers.',
          placedAt: new Date(now - 3 * 60_000),
          confirmedAt: new Date(now - 2 * 60_000),
          preparingAt: null,
          lines: [
            { item: itemsList[1], qty: 1 },
            { item: itemsList[3], qty: 1 },
          ],
        },
        {
          orderCode: 'SD-1003-C7',
          tableId: tableIds[1],
          customerName: 'Rohan Kapoor',
          status: 'completed',
          paymentMethod: 'upi',
          paymentStatus: 'paid',
          specialInstructions: '',
          placedAt: new Date(now - 95 * 60_000),
          confirmedAt: new Date(now - 94 * 60_000),
          preparingAt: new Date(now - 90 * 60_000),
          readyAt: new Date(now - 75 * 60_000),
          servedAt: new Date(now - 72 * 60_000),
          completedAt: new Date(now - 40 * 60_000),
          lines: [
            { item: itemsList[2], qty: 2 },
            { item: itemsList[5] ?? itemsList[0], qty: 2 },
          ],
        },
        {
          orderCode: 'SD-1004-D2',
          tableId: tableIds[3] ?? tableIds[0],
          customerName: 'Ananya Verma',
          status: 'completed',
          paymentMethod: 'cash',
          paymentStatus: 'paid',
          specialInstructions: 'Serve tiramisu after mains.',
          placedAt: new Date(now - 160 * 60_000),
          confirmedAt: new Date(now - 159 * 60_000),
          preparingAt: new Date(now - 155 * 60_000),
          readyAt: new Date(now - 140 * 60_000),
          servedAt: new Date(now - 137 * 60_000),
          completedAt: new Date(now - 110 * 60_000),
          lines: [
            { item: itemsList[3], qty: 1 },
            { item: itemsList[7] ?? itemsList[1], qty: 2 },
          ],
        },
      ];

      for (const s of sampleOrders) {
        const subtotal = s.lines.reduce((acc, l) => acc + l.item.priceCents * l.qty, 0);
        const tax = Math.round(subtotal * 0.05);
        const service = Math.round(subtotal * 0.05);
        const total = subtotal + tax + service;

        const [createdOrder] = await db
          .insert(orders)
          .values({
            orderCode: s.orderCode,
            restaurantId,
            tableId: s.tableId,
            customerName: s.customerName,
            status: s.status,
            paymentMethod: s.paymentMethod,
            paymentStatus: s.paymentStatus,
            subtotalCents: subtotal,
            taxCents: tax,
            serviceChargeCents: service,
            totalCents: total,
            specialInstructions: s.specialInstructions,
            placedAt: s.placedAt,
            confirmedAt: s.confirmedAt,
            preparingAt: s.preparingAt,
            readyAt: s.readyAt ?? null,
            servedAt: s.servedAt ?? null,
            completedAt: s.completedAt ?? null,
          })
          .returning();

        for (const l of s.lines) {
          await db.insert(orderItems).values({
            orderId: createdOrder.id,
            menuItemId: l.item.id,
            itemNameSnapshot: l.item.name,
            unitPriceCents: l.item.priceCents,
            quantity: l.qty,
            customizationsJson: '[]',
            customizationDeltaCents: 0,
            lineTotalCents: l.item.priceCents * l.qty,
          });
        }

        const [createdPayment] = await db
          .insert(payments)
          .values({
            restaurantId,
            orderId: createdOrder.id,
            method: s.paymentMethod,
            providerOrderId: s.paymentMethod === 'upi' ? `upi_seed_${createdOrder.id}` : null,
            providerPaymentId: s.paymentMethod === 'upi' ? `UTRSEED${createdOrder.id}8492` : null,
            amountCents: total,
            currency: 'INR',
            status: s.paymentStatus,
            receiptNumber: `RCP-SEED-${s.orderCode}`,
            createdAt: s.placedAt,
          })
          .returning();

        await db.insert(paymentTransactions).values({
          restaurantId,
          paymentId: createdPayment.id,
          eventType: s.paymentMethod === 'upi' ? 'upi_payment_confirmed' : 'cash_collected',
          amountCents: total,
          providerRef: createdPayment.providerPaymentId ?? 'CASH-COUNTER',
          metadataJson: JSON.stringify({ seeded: true }),
          createdAt: s.placedAt,
        });
      }
    }
  }

  seeded = true;
  return restaurantId;
}
