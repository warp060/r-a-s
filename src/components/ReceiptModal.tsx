import { Printer, X } from 'lucide-react';
import type { OrderRecord, RestaurantInfo } from '../types/smartdine';
import { formatCurrency } from '../utils/orderMath';

interface ReceiptModalProps {
  order: OrderRecord;
  restaurant: RestaurantInfo;
  onClose: () => void;
}

export function ReceiptModal({ order, restaurant, onClose }: ReceiptModalProps) {
  const currency = restaurant.currency || 'INR';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Digital receipt for order ${order.orderCode}`}
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 text-zinc-900 shadow-xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-start justify-between border-b border-stone-200 pb-4 dark:border-zinc-800">
          <div>
            <p className="font-display text-lg font-bold">{restaurant.name}</p>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {restaurant.address}
            </p>
            {restaurant.phone && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{restaurant.phone}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="no-print flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-y-2 text-xs">
          <div>
            <span className="text-zinc-500 dark:text-zinc-400">Order ID</span>
            <p className="font-mono font-semibold">{order.orderCode}</p>
          </div>
          <div className="text-right">
            <span className="text-zinc-500 dark:text-zinc-400">Receipt No.</span>
            <p className="font-mono font-medium">{order.payment?.receiptNumber ?? 'PENDING'}</p>
          </div>
          <div>
            <span className="text-zinc-500 dark:text-zinc-400">Table</span>
            <p className="font-medium">
              {order.tableNumber || `Table #${order.tableId}`}
              {order.tableLabel ? ` · ${order.tableLabel}` : ''}
            </p>
          </div>
          <div className="text-right">
            <span className="text-zinc-500 dark:text-zinc-400">Date &amp; Time</span>
            <p className="font-mono tabular-nums">
              {new Date(order.placedAt).toLocaleString()}
            </p>
          </div>
        </div>

        <div className="mt-5 border-y border-dashed border-stone-300 py-3 dark:border-zinc-700">
          <div className="space-y-2.5">
            {order.items.map((item) => {
              let custs: Array<{ optionName: string }> = [];
              try {
                custs = JSON.parse(item.customizationsJson || '[]');
              } catch {
                custs = [];
              }
              return (
                <div key={item.id} className="flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {item.quantity} × {item.itemNameSnapshot}
                    </p>
                    {custs.length > 0 && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {custs.map((c) => c.optionName).join(', ')}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 font-mono tabular-nums">
                    {formatCurrency(item.lineTotalCents, currency)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-4 space-y-1.5 text-sm">
          <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums">
              {formatCurrency(order.subtotalCents, currency)}
            </span>
          </div>
          <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
            <span>GST / Tax</span>
            <span className="font-mono tabular-nums">
              {formatCurrency(order.taxCents, currency)}
            </span>
          </div>
          <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
            <span>Service Charge</span>
            <span className="font-mono tabular-nums">
              {formatCurrency(order.serviceChargeCents, currency)}
            </span>
          </div>
          <div className="flex justify-between border-t border-stone-200 pt-2.5 text-base font-bold dark:border-zinc-800">
            <span>Total</span>
            <span className="font-mono tabular-nums">
              {formatCurrency(order.totalCents, currency)}
            </span>
          </div>
        </div>

        <div className="mt-4 rounded-xl bg-stone-50 p-3 text-xs text-zinc-600 dark:bg-zinc-800/70 dark:text-zinc-300">
          <div className="flex justify-between">
            <span>Payment Method</span>
            <span className="font-semibold uppercase">
              {order.paymentMethod === 'razorpay' ? 'Razorpay Online' : 'Cash at Counter'}
            </span>
          </div>
          <div className="mt-1 flex justify-between">
            <span>Payment Status</span>
            <span className="font-semibold capitalize">{order.paymentStatus}</span>
          </div>
          {order.payment?.providerPaymentId && (
            <div className="mt-1 flex justify-between">
              <span>Gateway Ref</span>
              <span className="font-mono">{order.payment.providerPaymentId}</span>
            </div>
          )}
        </div>

        <div className="no-print mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
          >
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </button>
        </div>
      </div>
    </div>
  );
}
