import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(), // super_admin, restaurant_admin, kitchen_staff, restaurant_staff
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const restaurants = pgTable('restaurants', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  tagline: text('tagline').notNull().default('Scan. Order. Track. Enjoy.'),
  address: text('address').notNull().default(''),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  currency: text('currency').notNull().default('INR'),
  logoUrl: text('logo_url'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const restaurantSettings = pgTable('restaurant_settings', {
  id: serial('id').primaryKey(),
  restaurantId: integer('restaurant_id')
    .notNull()
    .unique()
    .references(() => restaurants.id, { onDelete: 'cascade' }),
  taxRatePercent: integer('tax_rate_percent').notNull().default(5), // 5% GST
  serviceChargePercent: integer('service_charge_percent').notNull().default(5),
  autoConfirmCashOrders: boolean('auto_confirm_cash_orders').notNull().default(true),
  upiEnabled: boolean('upi_enabled').notNull().default(true),
  upiId: text('upi_id').notNull().default('emberandoak@okaxis'),
  upiMerchantName: text('upi_merchant_name').notNull().default('Ember & Oak Bistro'),
  upiScannerImageUrl: text('upi_scanner_image_url'),
  cashEnabled: boolean('cash_enabled').notNull().default(true),
  kitchenSoundEnabled: boolean('kitchen_sound_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').unique(), // Firebase Auth UID when signed in with Google
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    roleId: integer('role_id')
      .notNull()
      .references(() => roles.id),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_users_restaurant_id').on(table.restaurantId),
    index('idx_users_role_id').on(table.roleId),
  ],
);

export const categories = pgTable(
  'categories',
  {
    id: serial('id').primaryKey(),
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_categories_restaurant_id').on(table.restaurantId)],
);

export const menuItems = pgTable(
  'menu_items',
  {
    id: serial('id').primaryKey(),
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    categoryId: integer('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    priceCents: integer('price_cents').notNull(), // Stored in smallest currency unit (paise/cents)
    imageUrl: text('image_url'),
    isVeg: boolean('is_veg').notNull().default(true),
    isAvailable: boolean('is_available').notNull().default(true),
    isRecommended: boolean('is_recommended').notNull().default(false),
    specialOfferLabel: text('special_offer_label'),
    prepTimeMinutes: integer('prep_time_minutes').notNull().default(15),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_menu_items_restaurant_id').on(table.restaurantId),
    index('idx_menu_items_category_id').on(table.categoryId),
  ],
);

export const foodCustomizations = pgTable(
  'food_customizations',
  {
    id: serial('id').primaryKey(),
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    menuItemId: integer('menu_item_id')
      .notNull()
      .references(() => menuItems.id, { onDelete: 'cascade' }),
    groupName: text('group_name').notNull(), // e.g. "Spice Level", "Add-ons"
    optionName: text('option_name').notNull(),
    priceDeltaCents: integer('price_delta_cents').notNull().default(0),
    isRequired: boolean('is_required').notNull().default(false),
    isAvailable: boolean('is_available').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_customizations_menu_item_id').on(table.menuItemId),
    index('idx_customizations_restaurant_id').on(table.restaurantId),
  ],
);

export const restaurantTables = pgTable(
  'restaurant_tables',
  {
    id: serial('id').primaryKey(),
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    tableNumber: text('table_number').notNull(), // e.g. "T-01"
    label: text('label').notNull().default('Main Hall'),
    capacity: integer('capacity').notNull().default(4),
    zone: text('zone').notNull().default('Main Dining'),
    status: text('status').notNull().default('available'), // available, occupied, reserved, needs_assistance
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_tables_restaurant_number').on(table.restaurantId, table.tableNumber),
    index('idx_tables_restaurant_id').on(table.restaurantId),
  ],
);

export const qrCodes = pgTable(
  'qr_codes',
  {
    id: serial('id').primaryKey(),
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    tableId: integer('table_id')
      .notNull()
      .unique()
      .references(() => restaurantTables.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    scanCount: integer('scan_count').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_qr_codes_restaurant_id').on(table.restaurantId)],
);

export const orders = pgTable(
  'orders',
  {
    id: serial('id').primaryKey(),
    orderCode: text('order_code').notNull().unique(),
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    tableId: integer('table_id')
      .notNull()
      .references(() => restaurantTables.id),
    customerName: text('customer_name'),
    idempotencyKey: text('idempotency_key').unique(),
    status: text('status').notNull().default('placed'), // placed, confirmed, preparing, ready, served, completed, cancelled
    paymentMethod: text('payment_method').notNull().default('upi'), // upi, cash
    paymentStatus: text('payment_status').notNull().default('pending'), // pending, paid, failed, refunded
    subtotalCents: integer('subtotal_cents').notNull(),
    taxCents: integer('tax_cents').notNull().default(0),
    serviceChargeCents: integer('service_charge_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull(),
    specialInstructions: text('special_instructions').notNull().default(''),
    rejectionReason: text('rejection_reason'),
    placedAt: timestamp('placed_at').defaultNow().notNull(),
    confirmedAt: timestamp('confirmed_at'),
    preparingAt: timestamp('preparing_at'),
    readyAt: timestamp('ready_at'),
    servedAt: timestamp('served_at'),
    completedAt: timestamp('completed_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_orders_restaurant_id').on(table.restaurantId),
    index('idx_orders_table_id').on(table.tableId),
    index('idx_orders_status').on(table.status),
    index('idx_orders_placed_at').on(table.placedAt),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    menuItemId: integer('menu_item_id')
      .notNull()
      .references(() => menuItems.id),
    itemNameSnapshot: text('item_name_snapshot').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    quantity: integer('quantity').notNull(),
    customizationsJson: text('customizations_json').notNull().default('[]'),
    customizationDeltaCents: integer('customization_delta_cents').notNull().default(0),
    lineTotalCents: integer('line_total_cents').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_order_items_order_id').on(table.orderId)],
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    method: text('method').notNull(), // upi, cash
    providerOrderId: text('provider_order_id'),
    providerPaymentId: text('provider_payment_id'),
    providerSignature: text('provider_signature'),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('INR'),
    status: text('status').notNull().default('pending'), // pending, paid, failed, refunded
    receiptNumber: text('receipt_number').notNull().unique(),
    refundReason: text('refund_reason'),
    refundedAt: timestamp('refunded_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_payments_restaurant_id').on(table.restaurantId),
    index('idx_payments_order_id').on(table.orderId),
  ],
);

export const paymentTransactions = pgTable(
  'payment_transactions',
  {
    id: serial('id').primaryKey(),
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    paymentId: integer('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(), // order_created, payment_verified, payment_failed, cash_collected, refund_processed
    amountCents: integer('amount_cents').notNull(),
    providerRef: text('provider_ref'),
    metadataJson: text('metadata_json').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_payment_tx_payment_id').on(table.paymentId)],
);

export const staffAssignments = pgTable(
  'staff_assignments',
  {
    id: serial('id').primaryKey(),
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tableId: integer('table_id')
      .notNull()
      .references(() => restaurantTables.id, { onDelete: 'cascade' }),
    shiftLabel: text('shift_label').notNull().default('Dinner Service'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_staff_assign_user_id').on(table.userId),
    index('idx_staff_assign_table_id').on(table.tableId),
  ],
);

export const assistanceRequests = pgTable(
  'assistance_requests',
  {
    id: serial('id').primaryKey(),
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    tableId: integer('table_id')
      .notNull()
      .references(() => restaurantTables.id, { onDelete: 'cascade' }),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    requestType: text('request_type').notNull(), // call_waiter, request_bill, water_refill, other
    note: text('note').notNull().default(''),
    status: text('status').notNull().default('open'), // open, acknowledged, resolved
    resolvedByUserId: integer('resolved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at'),
  },
  (table) => [
    index('idx_assistance_restaurant_id').on(table.restaurantId),
    index('idx_assistance_status').on(table.status),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    restaurantId: integer('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    targetRole: text('target_role').notNull(), // kitchen_staff, restaurant_staff, restaurant_admin
    title: text('title').notNull(),
    message: text('message').notNull(),
    entityType: text('entity_type').notNull(), // order, payment, assistance
    entityId: integer('entity_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_notifications_restaurant_id').on(table.restaurantId)],
);

// Drizzle Relations
export const restaurantsRelations = relations(restaurants, ({ one, many }) => ({
  settings: one(restaurantSettings, {
    fields: [restaurants.id],
    references: [restaurantSettings.restaurantId],
  }),
  categories: many(categories),
  menuItems: many(menuItems),
  tables: many(restaurantTables),
  orders: many(orders),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  restaurant: one(restaurants, {
    fields: [categories.restaurantId],
    references: [restaurants.id],
  }),
  items: many(menuItems),
}));

export const menuItemsRelations = relations(menuItems, ({ one, many }) => ({
  category: one(categories, {
    fields: [menuItems.categoryId],
    references: [categories.id],
  }),
  customizations: many(foodCustomizations),
}));

export const restaurantTablesRelations = relations(restaurantTables, ({ one, many }) => ({
  restaurant: one(restaurants, {
    fields: [restaurantTables.restaurantId],
    references: [restaurants.id],
  }),
  qrCode: one(qrCodes, {
    fields: [restaurantTables.id],
    references: [qrCodes.tableId],
  }),
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  table: one(restaurantTables, {
    fields: [orders.tableId],
    references: [restaurantTables.id],
  }),
  items: many(orderItems),
  payments: many(payments),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  menuItem: one(menuItems, {
    fields: [orderItems.menuItemId],
    references: [menuItems.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one, many }) => ({
  order: one(orders, {
    fields: [payments.orderId],
    references: [orders.id],
  }),
  transactions: many(paymentTransactions),
}));
