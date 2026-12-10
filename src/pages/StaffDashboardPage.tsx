import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  Check,
  CheckCheck,
  LogOut,
  RefreshCw,
  Utensils,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../hooks/useRealtime';
import type { AssistanceRecord, OrderRecord, TableRecord } from '../types/smartdine';
import { formatCurrency } from '../utils/orderMath';

interface StaffOverviewResponse {
  tables: TableRecord[];
  orders: OrderRecord[];
  assistanceRequests: AssistanceRecord[];
}

export function StaffDashboardPage() {
  const { user, logout } = useAuth();
  const [data, setData] = useState<StaffOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const res = await api.get<StaffOverviewResponse>('/staff/overview');
      setData(res.data);
      setError(null);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load floor dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useRealtime(
    user
      ? {
          mode: 'dashboard',
          restaurantId: user.restaurantId,
          channel: 'staff',
          events: {
            'order:created': () => loadOverview(),
            'order:updated': () => loadOverview(),
            'table:updated': () => loadOverview(),
            'assistance:created': () => loadOverview(),
            'assistance:updated': () => loadOverview(),
          },
        }
      : null,
  );

  const updateOrderStatus = async (
    orderId: number,
    status: 'served' | 'completed' | 'confirmed',
    collectCash = false,
  ) => {
    setBusyKey(`order-${orderId}`);
    try {
      await api.patch(`/staff/orders/${orderId}/status`, { status, collectCash });
      await loadOverview();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to update order status.'));
    } finally {
      setBusyKey(null);
    }
  };

  const resolveAssistance = async (id: number, status: 'acknowledged' | 'resolved') => {
    setBusyKey(`assist-${id}`);
    try {
      await api.patch(`/staff/assistance/${id}`, { status });
      await loadOverview();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to update assistance request.'));
    } finally {
      setBusyKey(null);
    }
  };

  const updateTableStatus = async (
    tableId: number,
    status: 'available' | 'occupied' | 'reserved',
  ) => {
    setBusyKey(`table-${tableId}`);
    try {
      await api.patch(`/staff/tables/${tableId}/status`, { status });
      await loadOverview();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to update table availability.'));
    } finally {
      setBusyKey(null);
    }
  };

  const isAdmin = user?.role === 'super_admin' || user?.role === 'restaurant_admin';
  const readyOrders = data?.orders.filter((o) => o.status === 'ready') ?? [];
  const activeDiningOrders =
    data?.orders.filter((o) => ['confirmed', 'preparing', 'served'].includes(o.status)) ?? [];

  return (
    <div className="min-h-screen bg-stone-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-3">
            <Utensils className="h-5 w-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h1 className="font-display text-base font-bold">Floor Staff Dashboard</h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {user?.restaurantName} · Signed in as {user?.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {isAdmin && (
              <>
                <Link
                  to="/kitchen"
                  className="rounded-lg border border-stone-200 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-stone-100 dark:border-zinc-800 dark:text-zinc-300"
                >
                  Kitchen KDS
                </Link>
                <Link
                  to="/admin"
                  className="rounded-lg border border-stone-200 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-stone-100 dark:border-zinc-800 dark:text-zinc-300"
                >
                  Admin Console
                </Link>
              </>
            )}
            <button
              type="button"
              onClick={loadOverview}
              aria-label="Refresh floor status"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-zinc-600 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 p-6">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {loading || !data ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="h-64 animate-pulse rounded-2xl bg-stone-200 dark:bg-zinc-900" />
            <div className="h-64 animate-pulse rounded-2xl bg-stone-200 dark:bg-zinc-900" />
          </div>
        ) : (
          <>
            {/* Top Operational Row: Ready to Serve + Live Assistance Requests */}
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex items-center justify-between border-b border-stone-100 pb-3 dark:border-zinc-800">
                  <h2 className="font-display text-base font-bold">Ready for Table Delivery</h2>
                  <span className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                    {readyOrders.length} ready
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {readyOrders.length === 0 ? (
                    <p className="py-6 text-center text-xs text-zinc-500">
                      No dishes waiting at the kitchen pass right now.
                    </p>
                  ) : (
                    readyOrders.map((ord) => (
                      <div
                        key={ord.id}
                        className="flex items-center justify-between gap-4 rounded-xl border border-stone-200 p-4 dark:border-zinc-800"
                      >
                        <div>
                          <p className="font-mono text-sm font-bold">
                            {ord.tableNumber} · {ord.orderCode}
                          </p>
                          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                            {ord.items.map((i) => `${i.quantity}× ${i.itemNameSnapshot}`).join(', ')}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyKey === `order-${ord.id}`}
                          onClick={() => updateOrderStatus(ord.id, 'served')}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Mark Served
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex items-center justify-between border-b border-stone-100 pb-3 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <BellRing className="h-4 w-4 text-amber-600" />
                    <h2 className="font-display text-base font-bold">Guest Assistance Requests</h2>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-amber-700 dark:text-amber-400">
                    {data.assistanceRequests.length} open
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {data.assistanceRequests.length === 0 ? (
                    <p className="py-6 text-center text-xs text-zinc-500">
                      All guest requests have been handled.
                    </p>
                  ) : (
                    data.assistanceRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/40 dark:bg-amber-950/20"
                      >
                        <div>
                          <p className="text-sm font-bold">
                            {req.tableNumber} · {req.requestType.replace('_', ' ')}
                          </p>
                          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                            {req.note || req.tableLabel} ·{' '}
                            {new Date(req.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyKey === `assist-${req.id}`}
                          onClick={() => resolveAssistance(req.id, 'resolved')}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Resolve
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            {/* Active Orders Being Monitored / Served */}
            <section className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <h2 className="font-display text-base font-bold">Active Table Orders &amp; Settlement</h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-stone-200 text-xs text-zinc-500 dark:border-zinc-800">
                    <tr>
                      <th className="pb-3 font-medium">Table / Order</th>
                      <th className="pb-3 font-medium">Items</th>
                      <th className="pb-3 font-medium">Kitchen Status</th>
                      <th className="pb-3 font-medium">Payment</th>
                      <th className="pb-3 text-right font-medium">Total</th>
                      <th className="pb-3 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                    {activeDiningOrders.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-zinc-500">
                          No active dining orders at the moment.
                        </td>
                      </tr>
                    ) : (
                      activeDiningOrders.map((ord) => (
                        <tr key={ord.id}>
                          <td className="py-3 font-mono text-xs font-semibold">
                            {ord.tableNumber} · {ord.orderCode}
                          </td>
                          <td className="py-3 text-xs text-zinc-600 dark:text-zinc-400">
                            {ord.items.map((i) => `${i.quantity}× ${i.itemNameSnapshot}`).join(', ')}
                          </td>
                          <td className="py-3 text-xs font-medium capitalize">{ord.status}</td>
                          <td className="py-3 text-xs capitalize text-zinc-600 dark:text-zinc-400">
                            {ord.paymentMethod} · {ord.paymentStatus}
                          </td>
                          <td className="py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {formatCurrency(ord.totalCents)}
                          </td>
                          <td className="py-3 text-right">
                            {ord.status === 'served' && (
                              <button
                                type="button"
                                disabled={busyKey === `order-${ord.id}`}
                                onClick={() =>
                                  updateOrderStatus(
                                    ord.id,
                                    'completed',
                                    ord.paymentMethod === 'cash' && ord.paymentStatus !== 'paid',
                                  )
                                }
                                className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
                              >
                                {ord.paymentMethod === 'cash' && ord.paymentStatus !== 'paid'
                                  ? 'Collect Cash & Complete'
                                  : 'Complete Order'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Floor Table Grid */}
            <section>
              <h2 className="font-display text-base font-bold">Floor Tables &amp; Availability</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.tables.map((tbl) => (
                  <div
                    key={tbl.id}
                    className="rounded-xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-mono text-sm font-bold">{tbl.tableNumber}</p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {tbl.label} · {tbl.zone} · {tbl.capacity} seats
                        </p>
                      </div>
                      <span className="text-xs font-semibold capitalize text-teal-700 dark:text-teal-400">
                        {tbl.status.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="mt-4 flex items-center gap-1.5">
                      {(['available', 'occupied', 'reserved'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={busyKey === `table-${tbl.id}`}
                          onClick={() => updateTableStatus(tbl.id, st)}
                          className={`flex-1 rounded-lg border py-1.5 text-xs font-medium capitalize transition-colors ${
                            tbl.status === st
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                              : 'border-stone-200 text-zinc-600 hover:bg-stone-50 dark:border-zinc-800 dark:text-zinc-400'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
