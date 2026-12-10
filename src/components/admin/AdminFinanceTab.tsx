import { useEffect, useState } from 'react';
import { Download, Printer, Receipt, RotateCcw } from 'lucide-react';
import { api, extractErrorMessage } from '../../services/api';
import type { OrderRecord, PaymentRecord, TableRecord } from '../../types/smartdine';
import { formatCurrency, type OrderStatus } from '../../utils/orderMath';

interface AdminOrdersTabProps {
  orders: OrderRecord[];
  tables: TableRecord[];
  currency: string;
  onRefresh: () => Promise<void>;
  onOpenReceipt: (order: OrderRecord) => void;
}

export function AdminOrdersTab({
  orders,
  tables,
  currency,
  onRefresh,
  onOpenReceipt,
}: AdminOrdersTabProps) {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [tableFilter, setTableFilter] = useState<string>('all');
  const [error, setError] = useState<string | null>(null);

  const filtered = orders.filter((o) => {
    if (statusFilter !== 'all' && o.status !== statusFilter) return false;
    if (tableFilter !== 'all' && String(o.tableId) !== tableFilter) return false;
    return true;
  });

  const handleStatusChange = async (order: OrderRecord, nextStatus: OrderStatus) => {
    setError(null);
    try {
      if (['confirmed', 'preparing', 'ready', 'cancelled'].includes(nextStatus)) {
        await api.patch(`/kitchen/orders/${order.id}/status`, {
          status: nextStatus,
          rejectionReason: nextStatus === 'cancelled' ? 'Cancelled by restaurant manager' : undefined,
        });
      } else {
        await api.patch(`/staff/orders/${order.id}/status`, {
          status: nextStatus,
          collectCash:
            nextStatus === 'completed' &&
            order.paymentMethod === 'cash' &&
            order.paymentStatus !== 'paid',
        });
      }
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to update order status.'));
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {['all', 'placed', 'confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled'].map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                  statusFilter === st
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                    : 'border border-stone-200 bg-white text-zinc-600 hover:bg-stone-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400'
                }`}
              >
                {st}
              </button>
            ),
          )}
        </div>

        <select
          aria-label="Filter orders by table"
          value={tableFilter}
          onChange={(e) => setTableFilter(e.target.value)}
          className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-zinc-800 dark:bg-zinc-900"
        >
          <option value="all">All Tables</option>
          {tables.map((t) => (
            <option key={t.id} value={t.id}>
              {t.tableNumber} · {t.label}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 text-xs text-zinc-500 dark:border-zinc-800">
            <tr>
              <th className="px-4 py-3 font-medium">Order</th>
              <th className="px-4 py-3 font-medium">Table</th>
              <th className="px-4 py-3 font-medium">Items</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Payment</th>
              <th className="px-4 py-3 text-right font-medium">Total</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 text-xs dark:divide-zinc-800">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-zinc-500">
                  No orders match this filter.
                </td>
              </tr>
            ) : (
              filtered.map((ord) => (
                <tr key={ord.id} className="hover:bg-stone-50/70 dark:hover:bg-zinc-800/40">
                  <td className="px-4 py-3">
                    <p className="font-mono font-bold">{ord.orderCode}</p>
                    <p className="text-[11px] text-zinc-500">
                      {new Date(ord.placedAt).toLocaleString()}
                    </p>
                  </td>
                  <td className="px-4 py-3 font-mono font-medium">{ord.tableNumber}</td>
                  <td className="px-4 py-3 max-w-xs truncate text-zinc-600 dark:text-zinc-400">
                    {ord.items.map((i) => `${i.quantity}× ${i.itemNameSnapshot}`).join(', ')}
                  </td>
                  <td className="px-4 py-3 font-semibold capitalize">{ord.status}</td>
                  <td className="px-4 py-3 capitalize text-zinc-600 dark:text-zinc-400">
                    {ord.paymentMethod} · {ord.paymentStatus}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                    {formatCurrency(ord.totalCents, currency)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {ord.status === 'placed' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(ord, 'confirmed')}
                          className="rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Confirm
                        </button>
                      )}
                      {ord.status === 'ready' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(ord, 'served')}
                          className="rounded-md bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-white dark:text-zinc-900"
                        >
                          Serve
                        </button>
                      )}
                      {ord.status === 'served' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(ord, 'completed')}
                          className="rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Complete
                        </button>
                      )}
                      {['placed', 'confirmed', 'preparing'].includes(ord.status) && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(ord, 'cancelled')}
                          className="rounded-md border border-stone-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:border-zinc-700"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(ord)}
                        aria-label={`View receipt for ${ord.orderCode}`}
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-stone-200 text-zinc-600 hover:bg-stone-100 dark:border-zinc-700 dark:text-zinc-300"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface AdminPaymentsTabProps {
  payments: PaymentRecord[];
  currency: string;
  onRefresh: () => Promise<void>;
}

export function AdminPaymentsTab({
  payments,
  currency,
  onRefresh,
}: AdminPaymentsTabProps) {
  const [refundingId, setRefundingId] = useState<number | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const collectCash = async (paymentId: number) => {
    setError(null);
    try {
      await api.post(`/admin/payments/${paymentId}/collect-cash`);
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to settle cash payment.'));
    }
  };

  const processRefund = async (paymentId: number) => {
    setError(null);
    try {
      await api.post(`/admin/payments/${paymentId}/refund`, { reason: refundReason });
      setRefundingId(null);
      setRefundReason('');
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err, 'Refund failed.'));
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 text-xs text-zinc-500 dark:border-zinc-800">
            <tr>
              <th className="px-4 py-3 font-medium">Receipt / Order</th>
              <th className="px-4 py-3 font-medium">Method &amp; Ref</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Amount</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 text-xs dark:divide-zinc-800">
            {payments.map((pay) => (
              <tr key={pay.id}>
                <td className="px-4 py-3">
                  <p className="font-mono font-bold">{pay.receiptNumber}</p>
                  <p className="text-[11px] text-zinc-500">
                    {pay.orderCode} · {pay.customerName}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <p className="font-medium uppercase">{pay.method}</p>
                  <p className="font-mono text-[11px] text-zinc-500">
                    {pay.providerPaymentId || pay.providerOrderId || 'Counter Settlement'}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`font-semibold capitalize ${
                      pay.status === 'paid'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : pay.status === 'refunded'
                          ? 'text-amber-700 dark:text-amber-400'
                          : pay.status === 'failed'
                            ? 'text-red-600'
                            : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {pay.status}
                  </span>
                  {pay.refundReason && (
                    <p className="text-[11px] text-zinc-500">Reason: {pay.refundReason}</p>
                  )}
                </td>
                <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                  {formatCurrency(pay.amountCents, currency)}
                </td>
                <td className="px-4 py-3 text-right">
                  {pay.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => collectCash(pay.id)}
                      className="rounded-md bg-teal-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-800"
                    >
                      {pay.method === 'upi' ? 'Verify UPI Paid' : 'Mark Cash Paid'}
                    </button>
                  )}
                  {pay.status === 'paid' && (
                    <button
                      type="button"
                      onClick={() => setRefundingId(refundingId === pay.id ? null : pay.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-stone-200 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-stone-50 dark:border-zinc-700 dark:text-zinc-300"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Refund
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {refundingId && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900/40 dark:bg-amber-950/20">
          <div className="flex-1 min-w-[240px]">
            <label htmlFor="refund-reason" className="block text-xs font-medium">
              Authorized Refund Reason
            </label>
            <input
              id="refund-reason"
              type="text"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="e.g. Duplicate charge or kitchen item cancellation"
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>
          <button
            type="button"
            disabled={!refundReason.trim()}
            onClick={() => processRefund(refundingId)}
            className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            Confirm Refund
          </button>
        </div>
      )}
    </div>
  );
}

interface AdminReportsTabProps {
  currency: string;
}

export function AdminReportsTab({ currency }: AdminReportsTabProps) {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [report, setReport] = useState<{
    summary: {
      orderCount: number;
      paidCount: number;
      cancelledCount: number;
      grossRevenueCents: number;
      taxCollectedCents: number;
      serviceCollectedCents: number;
      averageOrderValueCents: number;
    };
    orders: OrderRecord[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/admin/reports?period=${period}`)
      .then((res) => setReport(res.data))
      .finally(() => setLoading(false));
  }, [period]);

  const downloadCsv = async () => {
    const res = await api.get(`/admin/reports?period=${period}&format=csv`, {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-dine-${period}-report.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-stone-100 p-1 dark:bg-zinc-800">
          {(['daily', 'weekly', 'monthly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
                period === p
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="no-print flex items-center gap-2">
          <button
            type="button"
            onClick={downloadCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold hover:bg-stone-50 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
          >
            <Printer className="h-4 w-4" />
            Export PDF
          </button>
        </div>
      </div>

      {loading || !report ? (
        <div className="h-48 animate-pulse rounded-2xl bg-stone-200 dark:bg-zinc-900" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-zinc-500">Gross Paid Revenue</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {formatCurrency(report.summary.grossRevenueCents, currency)}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-zinc-500">Orders Processed</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {report.summary.orderCount}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                {report.summary.paidCount} paid · {report.summary.cancelledCount} cancelled
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-zinc-500">Tax Collected</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {formatCurrency(report.summary.taxCollectedCents, currency)}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-zinc-500">Average Order Value</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {formatCurrency(report.summary.averageOrderValueCents, currency)}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 text-zinc-500 dark:border-zinc-800">
                <tr>
                  <th className="px-4 py-3 font-medium">Order Code</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Table</th>
                  <th className="px-4 py-3 font-medium">Payment</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                {report.orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-2.5 font-mono font-semibold">{o.orderCode}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">
                      {new Date(o.placedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 font-mono">{o.tableNumber}</td>
                    <td className="px-4 py-2.5 capitalize">
                      {o.paymentMethod} ({o.paymentStatus})
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                      {formatCurrency(o.totalCents, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
