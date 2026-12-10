import type { OrderStatus, PaymentMethod, PaymentStatus, UserRole } from '../utils/orderMath';

export interface AuthUser {
  id: number;
  uid?: string | null;
  email: string;
  name: string;
  role: UserRole;
  restaurantId: number;
  restaurantName: string;
  restaurantSlug: string;
}

export interface RestaurantInfo {
  id: number;
  name: string;
  slug: string;
  tagline: string;
  address: string;
  phone: string;
  email?: string;
  currency: string;
}

export interface RestaurantSettingsData {
  taxRatePercent: number;
  serviceChargePercent: number;
  autoConfirmCashOrders: boolean;
  upiEnabled: boolean;
  upiId: string;
  upiMerchantName: string;
  upiScannerImageUrl?: string | null;
  cashEnabled: boolean;
  kitchenSoundEnabled?: boolean;
}

export interface UpiPaymentSession {
  orderId: number;
  orderCode: string;
  amountCents: number;
  currency: string;
  upiId: string;
  merchantName: string;
  upiUri: string;
  qrDataUrl: string;
  customScannerImageUrl?: string | null;
}

export interface CategoryItem {
  id: number;
  restaurantId: number;
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}

export interface FoodCustomizationOption {
  id: number;
  menuItemId: number;
  groupName: string;
  optionName: string;
  priceDeltaCents: number;
  isRequired: boolean;
  isAvailable: boolean;
}

export interface MenuItemData {
  id: number;
  restaurantId: number;
  categoryId: number;
  name: string;
  description: string;
  priceCents: number;
  imageUrl: string | null;
  isVeg: boolean;
  isAvailable: boolean;
  isRecommended: boolean;
  specialOfferLabel: string | null;
  prepTimeMinutes: number;
  customizations: FoodCustomizationOption[];
}

export interface CartEntry {
  key: string;
  menuItem: MenuItemData;
  quantity: number;
  selectedCustomizations: FoodCustomizationOption[];
}

export interface OrderItemRecord {
  id: number;
  orderId: number;
  menuItemId: number;
  itemNameSnapshot: string;
  unitPriceCents: number;
  quantity: number;
  customizationsJson: string;
  customizationDeltaCents: number;
  lineTotalCents: number;
}

export interface PaymentRecord {
  id: number;
  orderId: number;
  orderCode?: string;
  customerName?: string;
  method: PaymentMethod;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  receiptNumber: string;
  refundReason: string | null;
  refundedAt: string | null;
  createdAt: string;
  transactions?: Array<{
    id: number;
    eventType: string;
    amountCents: number;
    providerRef: string | null;
    metadataJson: string;
    createdAt: string;
  }>;
}

export interface OrderRecord {
  id: number;
  orderCode: string;
  restaurantId: number;
  tableId: number;
  tableNumber?: string;
  tableLabel?: string;
  tableZone?: string;
  customerName: string | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  subtotalCents: number;
  taxCents: number;
  serviceChargeCents: number;
  totalCents: number;
  specialInstructions: string;
  rejectionReason: string | null;
  placedAt: string;
  confirmedAt: string | null;
  preparingAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  completedAt: string | null;
  items: OrderItemRecord[];
  payment: PaymentRecord | null;
}

export interface TableRecord {
  id: number;
  restaurantId: number;
  tableNumber: string;
  label: string;
  capacity: number;
  zone: string;
  status: 'available' | 'occupied' | 'reserved' | 'needs_assistance';
  isActive: boolean;
  token?: string;
  qrCode?: {
    id: number;
    token: string;
    scanCount: number;
    isActive: boolean;
    menuUrl: string | null;
    qrDataUrl: string | null;
  } | null;
  activeOrderCount?: number;
  activeOrders?: OrderRecord[];
  assignedStaff?: {
    id: number;
    userId: number;
    staffName: string;
    shiftLabel: string;
  } | null;
}

export interface AssistanceRecord {
  id: number;
  tableId: number;
  tableNumber?: string;
  tableLabel?: string;
  tableZone?: string;
  requestType: 'call_waiter' | 'request_bill' | 'water_refill' | 'other';
  note: string;
  status: 'open' | 'acknowledged' | 'resolved';
  createdAt: string;
  resolvedAt: string | null;
}

export interface AdminAnalyticsData {
  kpis: {
    totalOrders: number;
    todayOrders: number;
    todayRevenueCents: number;
    totalRevenueCents: number;
    pendingOrders: number;
    completedOrders: number;
    totalCustomers: number;
    activeTables: number;
    totalTables: number;
  };
  bestSellingItems: Array<{
    name: string;
    quantity: number;
    revenueCents: number;
  }>;
  hourlySeries: Array<{
    label: string;
    revenue: number;
    orders: number;
  }>;
  paymentBreakdown: {
    upiPaidCents: number;
    cashPaidCents: number;
    pendingCents: number;
    refundedCents: number;
  };
}
