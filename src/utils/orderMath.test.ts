import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateLineTotalCents,
  calculateOrderTotals,
  canSendToKitchen,
  formatCurrency,
  formatElapsedDuration,
  isValidStatusTransition,
} from './orderMath';

test('calculateLineTotalCents handles base price, customization delta, and quantity', () => {
  assert.equal(
    calculateLineTotalCents({ unitPriceCents: 45000, customizationDeltaCents: 7500, quantity: 2 }),
    105000,
  );
  assert.equal(
    calculateLineTotalCents({ unitPriceCents: 32000, customizationDeltaCents: 0, quantity: 0 }),
    0,
  );
});

test('calculateOrderTotals computes exact integer-cent subtotal, tax, service charge, and total', () => {
  const totals = calculateOrderTotals(
    [
      { unitPriceCents: 45000, customizationDeltaCents: 5000, quantity: 2 }, // 100000
      { unitPriceCents: 25000, customizationDeltaCents: 0, quantity: 1 }, // 25000
    ],
    5,
    5,
  );
  assert.equal(totals.subtotalCents, 125000);
  assert.equal(totals.taxCents, 6250);
  assert.equal(totals.serviceChargeCents, 6250);
  assert.equal(totals.totalCents, 137500);
});

test('isValidStatusTransition enforces order lifecycle and RBAC', () => {
  assert.equal(isValidStatusTransition('confirmed', 'preparing', 'kitchen_staff').valid, true);
  assert.equal(isValidStatusTransition('preparing', 'ready', 'kitchen_staff').valid, true);
  assert.equal(isValidStatusTransition('ready', 'served', 'kitchen_staff').valid, false);
  assert.equal(isValidStatusTransition('ready', 'served', 'restaurant_staff').valid, true);
  assert.equal(isValidStatusTransition('served', 'completed', 'restaurant_staff').valid, true);
  assert.equal(isValidStatusTransition('cancelled', 'preparing', 'restaurant_admin').valid, false);
  assert.equal(isValidStatusTransition('completed', 'served', 'super_admin').valid, false);
});

test('canSendToKitchen blocks unpaid Razorpay orders and respects cash workflow', () => {
  assert.equal(canSendToKitchen('razorpay', 'pending', true), false);
  assert.equal(canSendToKitchen('razorpay', 'failed', true), false);
  assert.equal(canSendToKitchen('razorpay', 'paid', false), true);
  assert.equal(canSendToKitchen('cash', 'pending', true), true);
  assert.equal(canSendToKitchen('cash', 'pending', false), false);
});

test('formatCurrency and formatElapsedDuration format deterministically', () => {
  assert.match(formatCurrency(45000, 'INR'), /450\.00/);
  const base = new Date('2026-12-09T12:00:00Z').getTime();
  assert.equal(formatElapsedDuration('2026-12-09T12:00:00Z', base + 125_000), '2m 05s');
  assert.equal(formatElapsedDuration('2026-12-09T12:00:00Z', base + 3_900_000), '1h 05m');
});
