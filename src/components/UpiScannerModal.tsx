import React, { useState } from 'react';
import { Check, Copy, ExternalLink, QrCode, ShieldCheck, Smartphone, X } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import type { OrderRecord, UpiPaymentSession } from '../types/smartdine';
import { formatCurrency } from '../utils/orderMath';

interface UpiScannerModalProps {
  tableToken: string;
  order: OrderRecord;
  restaurantName: string;
  upi: UpiPaymentSession;
  onVerified: (updatedOrder: OrderRecord) => void;
  onClose: () => void;
}

type UpiAppChoice = 'GPay' | 'PhonePe' | 'UPI';

export function UpiScannerModal({
  tableToken,
  order,
  restaurantName,
  upi,
  onVerified,
  onClose,
}: UpiScannerModalProps) {
  const [selectedApp, setSelectedApp] = useState<UpiAppChoice>('GPay');
  const [useDynamicQr, setUseDynamicQr] = useState(!upi.customScannerImageUrl);
  const [utrNumber, setUtrNumber] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeQrSrc =
    !useDynamicQr && upi.customScannerImageUrl ? upi.customScannerImageUrl : upi.qrDataUrl;

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(upi.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      setCopiedUpi(false);
    }
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleaned = utrNumber.trim();
    if (cleaned.length < 6) {
      setError('Enter the 12-digit UPI Transaction / UTR ID from your GPay or PhonePe receipt.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post<{ order: OrderRecord }>('/public/payments/upi-confirm', {
        tableToken,
        orderId: order.id,
        app: selectedApp,
        utrNumber: cleaned,
      });
      onVerified(data.order);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to confirm UPI payment.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="GPay and PhonePe UPI scanner checkout"
    >
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-start justify-between border-b border-stone-200 pb-4 dark:border-zinc-800">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400">
              <QrCode className="h-3.5 w-3.5" />
              GPay &amp; PhonePe UPI Scanner
            </p>
            <h2 className="mt-1 font-display text-lg font-bold">{restaurantName}</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Order {order.orderCode} · Table {order.tableNumber || order.tableId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close UPI scanner modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-xl bg-stone-100 px-4 py-3 dark:bg-zinc-800/80">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Total Payable</span>
          <span className="font-mono text-xl font-bold tabular-nums">
            {formatCurrency(upi.amountCents, upi.currency)}
          </span>
        </div>

        {/* App Selector */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {(
            [
              { id: 'GPay', label: 'Google Pay', sub: 'GPay' },
              { id: 'PhonePe', label: 'PhonePe', sub: 'UPI' },
              { id: 'UPI', label: 'Other UPI', sub: 'Paytm / BHIM' },
            ] as const
          ).map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => setSelectedApp(app.id)}
              className={`rounded-xl border px-2.5 py-2.5 text-left transition-colors ${
                selectedApp === app.id
                  ? 'border-teal-700 bg-teal-50/80 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                  : 'border-stone-200 text-zinc-700 hover:bg-stone-50 dark:border-zinc-800 dark:text-zinc-300'
              }`}
            >
              <p className="text-xs font-bold">{app.label}</p>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">{app.sub}</p>
            </button>
          ))}
        </div>

        {/* Scannable QR Code Card */}
        <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-4 text-center dark:border-zinc-800 dark:bg-zinc-950">
          <div className="mx-auto inline-flex rounded-xl border border-stone-200 bg-white p-2.5 shadow-xs">
            <img
              src={activeQrSrc}
              alt={`${selectedApp} QR Scanner for ${upi.merchantName}`}
              className="h-52 w-52 object-contain"
            />
          </div>

          <p className="mt-3 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            Scan with {selectedApp === 'UPI' ? 'any UPI app' : selectedApp} to pay{' '}
            {formatCurrency(upi.amountCents, upi.currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            Merchant: {upi.merchantName}
          </p>

          <div className="mt-3 flex items-center justify-center gap-2">
            <span className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-mono text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
              {upi.upiId}
            </span>
            <button
              type="button"
              onClick={handleCopyUpi}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
            >
              {copiedUpi ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedUpi ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <a
              href={upi.upiUri}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Open {selectedApp} App
              <ExternalLink className="h-3 w-3" />
            </a>
            {upi.customScannerImageUrl && (
              <button
                type="button"
                onClick={() => setUseDynamicQr((prev) => !prev)}
                className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-100 dark:border-zinc-700 dark:text-zinc-300"
              >
                {useDynamicQr ? 'Show Merchant Scanner' : 'Use Dynamic Amount QR'}
              </button>
            )}
          </div>
        </div>

        {/* UTR Confirmation Form */}
        <form onSubmit={handleConfirmPayment} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="upi-utr-input"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Enter {selectedApp} UTR / Transaction Reference ID
            </label>
            <input
              id="upi-utr-input"
              type="text"
              required
              value={utrNumber}
              onChange={(e) => setUtrNumber(e.target.value)}
              placeholder="e.g. 432187654321"
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
            />
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              After completing payment in GPay or PhonePe, paste the 12-digit UTR / UPI Ref ID to
              send your order to the kitchen.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            {submitting
              ? 'Confirming Payment...'
              : `Confirm ${selectedApp} Payment (${formatCurrency(upi.amountCents, upi.currency)})`}
          </button>
        </form>
      </div>
    </div>
  );
}
