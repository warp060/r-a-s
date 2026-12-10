import { useState } from 'react';
import { CreditCard, Lock, ShieldCheck, Smartphone, X } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import type { OrderRecord } from '../types/smartdine';
import { formatCurrency } from '../utils/orderMath';

interface RazorpaySession {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
  mode: 'live' | 'sandbox';
}

interface RazorpayCheckoutModalProps {
  tableToken: string;
  order: OrderRecord;
  restaurantName: string;
  razorpay: RazorpaySession;
  onVerified: (updatedOrder: OrderRecord) => void;
  onClose: () => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export function RazorpayCheckoutModal({
  tableToken,
  order,
  restaurantName,
  razorpay,
  onVerified,
  onClose,
}: RazorpayCheckoutModalProps) {
  const [instrument, setInstrument] = useState<'UPI' | 'Card'>('UPI');
  const [upiId, setUpiId] = useState('guest@okaxis');
  const [cardLast4, setCardLast4] = useState('4242');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLiveRazorpay = async () => {
    setError(null);
    setProcessing(true);
    try {
      if (!window.Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('Failed to load Razorpay Checkout SDK.'));
          document.body.appendChild(script);
        });
      }

      if (!window.Razorpay) {
        throw new Error('Razorpay SDK unavailable.');
      }

      const instance = new window.Razorpay({
        key: razorpay.keyId,
        amount: razorpay.amount,
        currency: razorpay.currency,
        name: restaurantName,
        description: `Order ${order.orderCode}`,
        order_id: razorpay.orderId,
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const { data } = await api.post<{ order: OrderRecord }>('/public/payments/verify', {
              tableToken,
              ...response,
              instrument,
            });
            onVerified(data.order);
          } catch (verifyErr) {
            setError(extractErrorMessage(verifyErr, 'Server signature verification failed.'));
            setProcessing(false);
          }
        },
        modal: {
          ondismiss: () => setProcessing(false),
        },
      });
      instance.open();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to start Razorpay checkout.'));
      setProcessing(false);
    }
  };

  const handleSandboxPayment = async (outcome: 'success' | 'failed') => {
    setError(null);
    setProcessing(true);
    try {
      // Step 1: Gateway signs payment payload server-side (or returns failure)
      const { data: signed } = await api.post<{
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }>('/public/payments/sandbox-complete', {
        tableToken,
        razorpayOrderId: razorpay.orderId,
        outcome,
        instrument: instrument === 'UPI' ? `UPI (${upiId})` : `Card •••• ${cardLast4}`,
      });

      // Step 2: Backend verifies HMAC-SHA256 signature before marking paid & dispatching to kitchen
      const { data: verified } = await api.post<{ order: OrderRecord }>(
        '/public/payments/verify',
        {
          tableToken,
          razorpay_order_id: signed.razorpay_order_id,
          razorpay_payment_id: signed.razorpay_payment_id,
          razorpay_signature: signed.razorpay_signature,
          instrument,
        },
      );

      onVerified(verified.order);
    } catch (err) {
      setError(extractErrorMessage(err, 'Payment could not be completed.'));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Razorpay payment checkout"
    >
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-start justify-between border-b border-stone-200 pb-4 dark:border-zinc-800">
          <div>
            <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
              Razorpay Verified Checkout · {razorpay.mode === 'live' ? 'Live' : 'Server Sandbox'}
            </p>
            <h2 className="mt-1 font-display text-lg font-bold">{restaurantName}</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Order {order.orderCode} · Table {order.tableNumber || order.tableId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex items-baseline justify-between rounded-xl bg-stone-50 px-4 py-3 dark:bg-zinc-800/70">
          <span className="text-sm text-zinc-600 dark:text-zinc-400">Payable Amount</span>
          <span className="font-mono text-xl font-bold tabular-nums text-zinc-900 dark:text-white">
            {formatCurrency(razorpay.amount, razorpay.currency)}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {razorpay.mode === 'live' ? (
          <div className="mt-5">
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Continue to Razorpay&apos;s secure modal for UPI, cards, or netbanking. Your order is
              dispatched to the kitchen immediately after server signature verification.
            </p>
            <button
              type="button"
              onClick={handleLiveRazorpay}
              disabled={processing}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {processing ? 'Opening Razorpay...' : 'Pay Securely with Razorpay'}
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInstrument('UPI')}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  instrument === 'UPI'
                    ? 'border-teal-700 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                    : 'border-stone-200 text-zinc-600 hover:bg-stone-50 dark:border-zinc-700 dark:text-zinc-400'
                }`}
              >
                <Smartphone className="h-4 w-4" />
                UPI / QR
              </button>
              <button
                type="button"
                onClick={() => setInstrument('Card')}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  instrument === 'Card'
                    ? 'border-teal-700 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                    : 'border-stone-200 text-zinc-600 hover:bg-stone-50 dark:border-zinc-700 dark:text-zinc-400'
                }`}
              >
                <CreditCard className="h-4 w-4" />
                Debit / Credit Card
              </button>
            </div>

            {instrument === 'UPI' ? (
              <div>
                <label
                  htmlFor="rzp-upi"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  UPI ID
                </label>
                <input
                  id="rzp-upi"
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="rzp-card"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Test Card Last 4 Digits
                </label>
                <input
                  id="rzp-card"
                  type="text"
                  maxLength={4}
                  value={cardLast4}
                  onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, ''))}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-teal-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
              </div>
            )}

            <p className="flex items-start gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
              <span>
                Backend verifies HMAC-SHA256 payment signature before confirming the order to the
                kitchen. Set RAZORPAY_KEY_ID &amp; RAZORPAY_KEY_SECRET in server secrets for live
                charges.
              </span>
            </p>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleSandboxPayment('success')}
                disabled={processing}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                {processing
                  ? 'Verifying Signature...'
                  : `Pay ${formatCurrency(razorpay.amount, razorpay.currency)}`}
              </button>
              <button
                type="button"
                onClick={() => handleSandboxPayment('failed')}
                disabled={processing}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-xs font-medium text-zinc-600 hover:bg-stone-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Test Declined Payment (Blocks Kitchen Dispatch)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
