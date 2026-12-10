import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  LogOut,
  RefreshCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../hooks/useRealtime';
import type { OrderRecord } from '../types/smartdine';
import { formatElapsedDuration, type OrderStatus } from '../utils/orderMath';

function playKitchenChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.12, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.36);
    });
  } catch {
    // Ignore autoplay restriction until user interacts
  }
}

export function KitchenDashboardPage() {
  const { user, logout } = useAuth();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const [rejectingOrder, setRejectingOrder] = useState<OrderRecord | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const fetchOrders = useCallback(async () => {
    try {
      const res = await api.get<{ orders: OrderRecord[] }>('/kitchen/orders');
      setOrders(res.data.orders);
      setError(null);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load kitchen tickets.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useRealtime(
    user
      ? {
          mode: 'dashboard',
          restaurantId: user.restaurantId,
          channel: 'kitchen',
          events: {
            'order:created': (payload) => {
              const incoming = payload as OrderRecord;
              setOrders((prev) => {
                if (prev.some((o) => o.id === incoming.id)) return prev;
                if (soundRef.current) playKitchenChime();
                return [...prev, incoming];
              });
            },
            'order:updated': (payload) => {
              const updated = payload as OrderRecord;
              setOrders((prev) => {
                if (['served', 'completed', 'cancelled'].includes(updated.status)) {
                  return prev.filter((o) => o.id !== updated.id);
                }
                const exists = prev.some((o) => o.id === updated.id);
                if (!exists) return [...prev, updated];
                return prev.map((o) => (o.id === updated.id ? updated : o));
              });
            },
          },
        }
      : null,
  );

  const updateOrderStatus = async (
    orderId: number,
    status: OrderStatus,
    reason?: string,
  ) => {
    setUpdatingId(orderId);
    setError(null);
    try {
      const res = await api.patch<{ order: OrderRecord }>(
        `/kitchen/orders/${orderId}/status`,
        { status, rejectionReason: reason },
      );
      const updated = res.data.order;
      setOrders((prev) => {
        if (['served', 'completed', 'cancelled'].includes(updated.status)) {
          return prev.filter((o) => o.id !== updated.id);
        }
        return prev.map((o) => (o.id === updated.id ? updated : o));
      });
      setRejectingOrder(null);
      setRejectionReason('');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update ticket status.'));
    } finally {
      setUpdatingId(null);
    }
  };

  const incomingTickets = orders.filter((o) => o.status === 'placed' || o.status === 'confirmed');
  const preparingTickets = orders.filter((o) => o.status === 'preparing');
  const readyTickets = orders.filter((o) => o.status === 'ready');

  const isAdmin = user?.role === 'super_admin' || user?.role === 'restaurant_admin';

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-3">
            <ChefHat className="h-5 w-5 text-teal-400" />
            <div>
              <h1 className="font-display text-base font-bold text-white whitespace-nowrap">
                Kitchen Display System
              </h1>
              <p className="text-xs text-zinc-400">
                {user?.restaurantName} · {orders.length} active {orders.length === 1 ? 'ticket' : 'tickets'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {isAdmin && (
              <>
                <Link
                  to="/staff"
                  className="rounded-lg border border-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-900 whitespace-nowrap"
                >
                  Floor Staff
                </Link>
                <Link
                  to="/admin"
                  className="rounded-lg border border-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-900 whitespace-nowrap"
                >
                  Admin Console
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playKitchenChime();
              }}
              aria-label={soundEnabled ? 'Mute new order sound' : 'Enable new order sound'}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4 text-teal-400" /> : <VolumeX className="h-4 w-4 text-zinc-500" />}
              <span className="hidden sm:inline">{soundEnabled ? 'Sound On' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={fetchOrders}
              aria-label="Refresh kitchen queue"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
            >
              <RefreshCw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => logout()}
              aria-label="Sign out"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] p-6">
        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-300"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid gap-6 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-80 animate-pulse rounded-2xl bg-zinc-900" />
            ))}
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Column 1: Incoming & Confirmed */}
            <section aria-label="Incoming orders">
              <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
                <h2 className="font-display text-sm font-bold text-amber-400">
                  Incoming Queue
                </h2>
                <span className="font-mono text-xs tabular-nums text-zinc-400">
                  {incomingTickets.length} {incomingTickets.length === 1 ? 'ticket' : 'tickets'}
                </span>
              </div>

              <div className="space-y-4">
                {incomingTickets.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 text-center text-xs text-zinc-500">
                    No incoming orders waiting to start.
                  </div>
                ) : (
                  incomingTickets.map((order) => (
                    <KdsTicketCard
                      key={order.id}
                      order={order}
                      nowMs={nowMs}
                      busy={updatingId === order.id}
                      primaryLabel={order.status === 'placed' ? 'Accept & Confirm' : 'Start Preparing'}
                      primaryIcon={<Flame className="h-4 w-4" />}
                      onPrimary={() =>
                        updateOrderStatus(
                          order.id,
                          order.status === 'placed' ? 'confirmed' : 'preparing',
                        )
                      }
                      onReject={() => setRejectingOrder(order)}
                    />
                  ))
                )}
              </div>
            </section>

            {/* Column 2: Preparing */}
            <section aria-label="Orders preparing">
              <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
                <h2 className="font-display text-sm font-bold text-sky-400">
                  On the Line · Preparing
                </h2>
                <span className="font-mono text-xs tabular-nums text-zinc-400">
                  {preparingTickets.length} {preparingTickets.length === 1 ? 'ticket' : 'tickets'}
                </span>
              </div>

              <div className="space-y-4">
                {preparingTickets.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 text-center text-xs text-zinc-500">
                    Nothing currently cooking.
                  </div>
                ) : (
                  preparingTickets.map((order) => (
                    <KdsTicketCard
                      key={order.id}
                      order={order}
                      nowMs={nowMs}
                      busy={updatingId === order.id}
                      primaryLabel="Mark Ready for Pickup"
                      primaryIcon={<CheckCircle2 className="h-4 w-4" />}
                      onPrimary={() => updateOrderStatus(order.id, 'ready')}
                      onReject={() => setRejectingOrder(order)}
                    />
                  ))
                )}
              </div>
            </section>

            {/* Column 3: Ready for Pickup */}
            <section aria-label="Orders ready for service">
              <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
                <h2 className="font-display text-sm font-bold text-emerald-400">
                  Ready at Pass
                </h2>
                <span className="font-mono text-xs tabular-nums text-zinc-400">
                  {readyTickets.length} {readyTickets.length === 1 ? 'ticket' : 'tickets'}
                </span>
              </div>

              <div className="space-y-4">
                {readyTickets.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 text-center text-xs text-zinc-500">
                    No dishes waiting at the pass.
                  </div>
                ) : (
                  readyTickets.map((order) => (
                    <KdsTicketCard
                      key={order.id}
                      order={order}
                      nowMs={nowMs}
                      busy={false}
                      isReady
                    />
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Reject Order Modal */}
      {rejectingOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Reject kitchen order"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  Reject Order {rejectingOrder.orderCode}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Table {rejectingOrder.tableNumber} · Guest will see this reason immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectingOrder(null)}
                aria-label="Close reject modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              <label htmlFor="reject-reason" className="block text-xs font-medium text-zinc-300">
                Reason for rejection
              </label>
              <textarea
                id="reject-reason"
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. Out of fresh burrata for tonight's service"
                className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectingOrder(null)}
                className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!rejectionReason.trim() || updatingId === rejectingOrder.id}
                onClick={() =>
                  updateOrderStatus(rejectingOrder.id, 'cancelled', rejectionReason.trim())
                }
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface KdsTicketCardProps {
  order: OrderRecord;
  nowMs: number;
  busy: boolean;
  primaryLabel?: string;
  primaryIcon?: React.ReactNode;
  onPrimary?: () => void;
  onReject?: () => void;
  isReady?: boolean;
}

function KdsTicketCard({
  order,
  nowMs,
  busy,
  primaryLabel,
  primaryIcon,
  onPrimary,
  onReject,
  isReady,
}: KdsTicketCardProps) {
  const elapsed = formatElapsedDuration(order.preparingAt || order.placedAt, nowMs);

  return (
    <article className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span className="font-mono font-bold text-white">{order.tableNumber}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{order.orderCode}</span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            {order.tableLabel} · {order.paymentMethod === 'razorpay' ? 'Paid Online' : 'Cash Order'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-amber-400">
          <Clock className="h-3.5 w-3.5" />
          <span>{elapsed}</span>
        </div>
      </div>

      <ul className="mt-3 space-y-2.5">
        {order.items.map((item) => {
          let custs: Array<{ optionName: string }> = [];
          try {
            custs = JSON.parse(item.customizationsJson || '[]');
          } catch {
            custs = [];
          }
          return (
            <li key={item.id} className="text-sm">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-base font-bold text-teal-400 tabular-nums">
                  {item.quantity}×
                </span>
                <span className="font-semibold text-zinc-100">{item.itemNameSnapshot}</span>
              </div>
              {custs.length > 0 && (
                <p className="ml-7 mt-0.5 text-xs text-zinc-400">
                  + {custs.map((c) => c.optionName).join(', ')}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {order.specialInstructions && (
        <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
          Instruction: {order.specialInstructions}
        </div>
      )}

      {!isReady && onPrimary && (
        <div className="mt-4 flex items-center gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onPrimary}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-teal-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-teal-500 disabled:opacity-50"
          >
            {primaryIcon}
            {busy ? 'Updating...' : primaryLabel}
          </button>
          {onReject && (
            <button
              type="button"
              disabled={busy}
              onClick={onReject}
              className="rounded-lg border border-zinc-700 px-3 py-2.5 text-xs font-semibold text-zinc-300 hover:border-red-500 hover:text-red-400"
            >
              Reject
            </button>
          )}
        </div>
      )}

      {isReady && (
        <p className="mt-4 border-t border-zinc-800 pt-3 text-xs font-medium text-emerald-400">
          Waiting for floor staff to deliver to Table {order.tableNumber}
        </p>
      )}
    </article>
  );
}
