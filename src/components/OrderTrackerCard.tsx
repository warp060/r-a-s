import { Check, Receipt, XCircle } from 'lucide-react';
import type { OrderRecord } from '../types/smartdine';
import { formatCurrency, ORDER_STATUS_FLOW } from '../utils/orderMath';

interface OrderTrackerCardProps {
  order: OrderRecord;
  currency: string;
  onOpenReceipt: (order: OrderRecord) => void;
  onRetryPayment?: (order: OrderRecord) => void;
}

const STEP_LABELS: Record<string, string> = {
  placed: 'Order Placed',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  ready: 'Ready',
  served: 'Served',
  completed: 'Completed',
};

export function OrderTrackerCard({
  order,
  currency,
  onOpenReceipt,
  onRetryPayment,
}: OrderTrackerCardProps) {
  const isCancelled = order.status === 'cancelled';
  const currentIndex = ORDER_STATUS_FLOW.indexOf(order.status);

  return (
    <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-mono font-semibold text-zinc-900 dark:text-white">
              {order.orderCode}
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">
              {order.paymentMethod === 'upi' ? 'GPay / PhonePe UPI' : 'Cash'} ({order.paymentStatus})
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {new Date(order.placedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>
          <p className="mt-1 font-display text-base font-bold text-zinc-900 dark:text-white">
            {isCancelled
              ? 'Order Cancelled'
              : STEP_LABELS[order.status] || order.status}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-base font-bold tabular-nums text-zinc-900 dark:text-white">
            {formatCurrency(order.totalCents, currency)}
          </span>
          {order.paymentMethod === 'upi' &&
            order.paymentStatus !== 'paid' &&
            order.status !== 'cancelled' &&
            onRetryPayment && (
              <button
                type="button"
                onClick={() => onRetryPayment(order)}
                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Scan &amp; Pay UPI
              </button>
            )}
          <button
            type="button"
            onClick={() => onOpenReceipt(order)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Receipt className="h-3.5 w-3.5" />
            Receipt
          </button>
        </div>
      </div>

      {isCancelled ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {order.rejectionReason || 'This order was cancelled by the restaurant.'}
          </span>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {ORDER_STATUS_FLOW.map((step, idx) => {
            const done = idx <= currentIndex;
            const active = idx === currentIndex;
            return (
              <div key={step} className="flex flex-col items-start">
                <div className="flex w-full items-center gap-1.5">
                  <div
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      done
                        ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-zinc-950'
                        : 'bg-stone-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-500'
                    }`}
                  >
                    {done ? <Check className="h-3 w-3" /> : idx + 1}
                  </div>
                  <div
                    className={`h-0.5 flex-1 ${
                      idx < currentIndex
                        ? 'bg-teal-700 dark:bg-teal-500'
                        : 'bg-stone-200 dark:bg-zinc-800'
                    }`}
                  />
                </div>
                <span
                  className={`mt-1.5 text-[11px] leading-tight ${
                    active
                      ? 'font-semibold text-teal-800 dark:text-teal-400'
                      : done
                        ? 'font-medium text-zinc-700 dark:text-zinc-300'
                        : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                >
                  {STEP_LABELS[step]}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-4 border-t border-stone-100 pt-3 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
        {order.items.map((item) => (
          <div key={item.id} className="flex justify-between py-0.5">
            <span>
              {item.quantity} × {item.itemNameSnapshot}
            </span>
            <span className="font-mono tabular-nums">
              {formatCurrency(item.lineTotalCents, currency)}
            </span>
          </div>
        ))}
        {order.specialInstructions && (
          <p className="mt-2 italic text-zinc-500 dark:text-zinc-400">
            Note: &ldquo;{order.specialInstructions}&rdquo;
          </p>
        )}
      </div>
    </div>
  );
}
