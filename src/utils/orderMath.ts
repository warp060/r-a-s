export type OrderStatus =
  | 'placed'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'completed'
  | 'cancelled';

export type PaymentMethod = 'razorpay' | 'cash';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type UserRole =
  | 'super_admin'
  | 'restaurant_admin'
  | 'kitchen_staff'
  | 'restaurant_staff';

export interface PricedOrderLine {
  unitPriceCents: number;
  customizationDeltaCents: number;
  quantity: number;
}

export interface OrderTotals {
  subtotalCents: number;
  taxCents: number;
  serviceChargeCents: number;
  totalCents: number;
}

export function calculateLineTotalCents(line: PricedOrderLine): number {
  const unit = Math.max(0, Math.round(line.unitPriceCents));
  const delta = Math.max(0, Math.round(line.customizationDeltaCents));
  const qty = Math.max(0, Math.floor(line.quantity));
  return (unit + delta) * qty;
}

export function calculateOrderTotals(
  lines: PricedOrderLine[],
  taxRatePercent: number,
  serviceChargePercent: number,
): OrderTotals {
  const subtotalCents = lines.reduce(
    (sum, line) => sum + calculateLineTotalCents(line),
    0,
  );
  const clampedTax = Math.max(0, Math.min(100, taxRatePercent));
  const clampedService = Math.max(0, Math.min(100, serviceChargePercent));
  const taxCents = Math.round((subtotalCents * clampedTax) / 100);
  const serviceChargeCents = Math.round((subtotalCents * clampedService) / 100);
  const totalCents = subtotalCents + taxCents + serviceChargeCents;

  return {
    subtotalCents,
    taxCents,
    serviceChargeCents,
    totalCents,
  };
}

export const ORDER_STATUS_FLOW: readonly OrderStatus[] = [
  'placed',
  'confirmed',
  'preparing',
  'ready',
  'served',
  'completed',
];

const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served', 'completed'],
  served: ['completed'],
  completed: [],
  cancelled: [],
};

const ROLE_ALLOWED_TARGETS: Record<UserRole, readonly OrderStatus[]> = {
  super_admin: ['confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled'],
  restaurant_admin: ['confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled'],
  kitchen_staff: ['confirmed', 'preparing', 'ready', 'cancelled'],
  restaurant_staff: ['confirmed', 'served', 'completed'],
};

export function isValidStatusTransition(
  currentStatus: OrderStatus,
  nextStatus: OrderStatus,
  actorRole: UserRole,
): { valid: boolean; reason?: string } {
  if (currentStatus === nextStatus) {
    return { valid: false, reason: `Order is already in "${currentStatus}" status.` };
  }
  const allowedNext = ALLOWED_TRANSITIONS[currentStatus] ?? [];
  if (!allowedNext.includes(nextStatus)) {
    return {
      valid: false,
      reason: `Cannot transition order from "${currentStatus}" to "${nextStatus}".`,
    };
  }
  const roleTargets = ROLE_ALLOWED_TARGETS[actorRole] ?? [];
  if (!roleTargets.includes(nextStatus)) {
    return {
      valid: false,
      reason: `Role "${actorRole}" is not authorized to mark orders as "${nextStatus}".`,
    };
  }
  return { valid: true };
}

export function canSendToKitchen(
  paymentMethod: PaymentMethod,
  paymentStatus: PaymentStatus,
  autoConfirmCashOrders: boolean,
): boolean {
  if (paymentMethod === 'razorpay') {
    return paymentStatus === 'paid';
  }
  return autoConfirmCashOrders || paymentStatus === 'paid';
}

export function formatCurrency(cents: number, currency = 'INR'): string {
  const amount = cents / 100;
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function formatElapsedDuration(startIso: string | Date, nowMs = Date.now()): string {
  const startMs = typeof startIso === 'string' ? new Date(startIso).getTime() : startIso.getTime();
  const diffSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins.toString().padStart(2, '0')}m`;
  }
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}
