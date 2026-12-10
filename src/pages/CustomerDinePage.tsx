import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  BellRing,
  Clock,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useRealtime } from '../hooks/useRealtime';
import { FoodImage } from '../components/FoodImage';
import { OrderTrackerCard } from '../components/OrderTrackerCard';
import { UpiScannerModal } from '../components/UpiScannerModal';
import { ReceiptModal } from '../components/ReceiptModal';
import type {
  CartEntry,
  CategoryItem,
  FoodCustomizationOption,
  MenuItemData,
  OrderRecord,
  RestaurantInfo,
  RestaurantSettingsData,
  TableRecord,
  UpiPaymentSession,
} from '../types/smartdine';
import {
  calculateOrderTotals,
  formatCurrency,
  type PaymentMethod,
} from '../utils/orderMath';

interface TableMenuPayload {
  restaurant: RestaurantInfo;
  table: TableRecord;
  settings: RestaurantSettingsData;
  categories: CategoryItem[];
  menuItems: MenuItemData[];
  recentOrders: OrderRecord[];
}

export function CustomerDinePage() {
  const { tableToken = '' } = useParams();
  const decodedToken = decodeURIComponent(tableToken);

  const [data, setData] = useState<TableMenuPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);

  const [cart, setCart] = useState<CartEntry[]>([]);
  const [customizingItem, setCustomizingItem] = useState<MenuItemData | null>(null);
  const [selectedCustIds, setSelectedCustIds] = useState<number[]>([]);

  const [cartOpen, setCartOpen] = useState(false);
  const [ordersTabOpen, setOrdersTabOpen] = useState(false);
  const [assistanceOpen, setAssistanceOpen] = useState(false);

  const [customerName, setCustomerName] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const [activeOrders, setActiveOrders] = useState<OrderRecord[]>([]);
  const [receiptOrder, setReceiptOrder] = useState<OrderRecord | null>(null);
  const [pendingUpi, setPendingUpi] = useState<{
    order: OrderRecord;
    upi: UpiPaymentSession;
  } | null>(null);

  const [assistanceType, setAssistanceType] = useState<'call_waiter' | 'request_bill' | 'water_refill'>('call_waiter');
  const [assistanceNote, setAssistanceNote] = useState('');
  const [assistanceMessage, setAssistanceMessage] = useState<string | null>(null);
  const [submittingAssistance, setSubmittingAssistance] = useState(false);

  const loadTableMenu = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<TableMenuPayload>(
        `/public/table/${encodeURIComponent(decodedToken)}`,
      );
      setData(res.data);
      setActiveOrders(res.data.recentOrders);
      if (!res.data.settings.upiEnabled && res.data.settings.cashEnabled) {
        setPaymentMethod('cash');
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid or inactive table QR code.'));
    } finally {
      setLoading(false);
    }
  }, [decodedToken]);

  useEffect(() => {
    if (decodedToken) {
      loadTableMenu();
    }
  }, [decodedToken, loadTableMenu]);

  // Real-time Socket.IO subscription for live order status updates
  useRealtime(
    data
      ? {
          mode: 'table',
          tableToken: decodedToken,
          events: {
            'order:updated': (payload) => {
              const incoming = payload as OrderRecord;
              setActiveOrders((prev) => {
                const exists = prev.some((o) => o.id === incoming.id);
                if (exists) {
                  return prev.map((o) => (o.id === incoming.id ? incoming : o));
                }
                return [incoming, ...prev];
              });
            },
          },
        }
      : null,
  );

  const filteredItems = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.menuItems.filter((item) => {
      if (selectedCategory !== 'all' && item.categoryId !== selectedCategory) return false;
      if (vegOnly && !item.isVeg) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data, selectedCategory, vegOnly, searchQuery]);

  const addToCart = (item: MenuItemData, customizations: FoodCustomizationOption[]) => {
    const sortedIds = [...customizations].map((c) => c.id).sort((a, b) => a - b);
    const key = `${item.id}:${sortedIds.join(',')}`;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.key === key);
      if (idx >= 0) {
        return prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [...prev, { key, menuItem: item, quantity: 1, selectedCustomizations: customizations }];
    });
  };

  const updateCartQuantity = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0),
    );
  };

  const handleItemAddClick = (item: MenuItemData) => {
    if (!item.isAvailable) return;
    if (item.customizations.length > 0) {
      setCustomizingItem(item);
      setSelectedCustIds([]);
    } else {
      addToCart(item, []);
    }
  };

  const confirmCustomization = () => {
    if (!customizingItem) return;
    const chosen = customizingItem.customizations.filter((c) => selectedCustIds.includes(c.id));
    addToCart(customizingItem, chosen);
    setCustomizingItem(null);
    setSelectedCustIds([]);
  };

  const cartItemCount = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.quantity, 0),
    [cart],
  );

  const totals = useMemo(() => {
    const lines = cart.map((entry) => ({
      unitPriceCents: entry.menuItem.priceCents,
      customizationDeltaCents: entry.selectedCustomizations.reduce(
        (s, c) => s + c.priceDeltaCents,
        0,
      ),
      quantity: entry.quantity,
    }));
    return calculateOrderTotals(
      lines,
      data?.settings.taxRatePercent ?? 5,
      data?.settings.serviceChargePercent ?? 5,
    );
  }, [cart, data]);

  const handleCheckout = async () => {
    if (!data || cart.length === 0) return;
    setCheckoutError(null);
    setSubmittingOrder(true);
    try {
      const idempotencyKey = `sd_${data.table.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const res = await api.post<{
        order: OrderRecord;
        upi: UpiPaymentSession | null;
      }>('/public/orders', {
        tableToken: decodedToken,
        idempotencyKey,
        customerName: customerName.trim() || undefined,
        specialInstructions: specialInstructions.trim(),
        paymentMethod,
        items: cart.map((entry) => ({
          menuItemId: entry.menuItem.id,
          quantity: entry.quantity,
          customizationIds: entry.selectedCustomizations.map((c) => c.id),
        })),
      });

      const createdOrder = res.data.order;
      setActiveOrders((prev) => [
        createdOrder,
        ...prev.filter((o) => o.id !== createdOrder.id),
      ]);

      if (paymentMethod === 'upi' && res.data.upi) {
        setPendingUpi({
          order: createdOrder,
          upi: res.data.upi,
        });
      } else {
        setCart([]);
        setSpecialInstructions('');
        setCartOpen(false);
        setOrdersTabOpen(true);
      }
    } catch (err) {
      setCheckoutError(extractErrorMessage(err, 'Could not place your order.'));
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleSendAssistance = async () => {
    setSubmittingAssistance(true);
    setAssistanceMessage(null);
    try {
      await api.post('/public/assistance', {
        tableToken: decodedToken,
        requestType: assistanceType,
        note: assistanceNote.trim(),
      });
      setAssistanceMessage('Your request has been sent to our floor team.');
      setAssistanceNote('');
    } catch (err) {
      setAssistanceMessage(extractErrorMessage(err, 'Unable to send assistance request.'));
    } finally {
      setSubmittingAssistance(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-stone-50 p-6 dark:bg-zinc-950">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="h-14 animate-pulse rounded-xl bg-stone-200 dark:bg-zinc-900" />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-64 animate-pulse rounded-2xl bg-stone-200 dark:bg-zinc-900"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 p-6 dark:bg-zinc-950">
        <div className="max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <h1 className="font-display text-xl font-bold text-zinc-900 dark:text-white">
            Table QR Verification Failed
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            {error || 'This table QR code could not be verified.'}
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Return to SMART DINE
          </Link>
        </div>
      </div>
    );
  }

  const currency = data.restaurant.currency || 'INR';

  return (
    <div className="min-h-screen bg-stone-50 pb-24 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Compact Sticky Top Bar (56px, well within 15% mobile sticky cap) */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="min-w-0">
            <Link
              to="/"
              className="block truncate font-display text-base font-bold text-zinc-900 dark:text-white"
            >
              {data.restaurant.name}
            </Link>
            <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
              Table {data.table.tableNumber} · {data.table.label}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setAssistanceOpen(true);
                setAssistanceMessage(null);
              }}
              aria-label="Request waiter or bill"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
            >
              <BellRing className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <span className="hidden sm:inline">Assistance</span>
            </button>

            <button
              type="button"
              onClick={() => setOrdersTabOpen((prev) => !prev)}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                ordersTabOpen
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : 'border-stone-200 bg-white text-zinc-700 hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>Orders ({activeOrders.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={`Open cart with ${cartItemCount} items`}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-zinc-900 px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="font-mono tabular-nums">{cartItemCount}</span>
              {totals.subtotalCents > 0 && (
                <span className="hidden sm:inline font-mono tabular-nums">
                  · {formatCurrency(totals.subtotalCents, currency)}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {/* Live Order Tracking Drawer / Section when active */}
        {ordersTabOpen && (
          <section className="mb-8 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-xl font-bold">
                  Live Table Orders · {data.table.tableNumber}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Real-time updates directly from the kitchen and floor team.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOrdersTabOpen(false)}
                className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
              >
                Back to Menu
              </button>
            </div>

            {activeOrders.length === 0 ? (
              <div className="rounded-xl border border-stone-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  No orders placed yet for Table {data.table.tableNumber}.
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Browse the menu below to place your first order.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {activeOrders.map((ord) => (
                  <OrderTrackerCard
                    key={ord.id}
                    order={ord}
                    currency={currency}
                    onOpenReceipt={(o) => setReceiptOrder(o)}
                    onRetryPayment={async (o) => {
                      try {
                        const { data: sessionRes } = await api.post<{ upi: UpiPaymentSession }>(
                          '/public/payments/upi-session',
                          { tableToken: decodedToken, orderId: o.id },
                        );
                        setPendingUpi({ order: o, upi: sessionRes.upi });
                      } catch {
                        // Ignore if session unavailable
                      }
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Search & Dietary Filters */}
        <section className="flex flex-row items-center justify-between gap-2 sm:gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              aria-label="Search dishes"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, ingredients..."
              className="h-11 w-full rounded-xl border border-stone-200 bg-white pl-10 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-teal-600 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          <button
            type="button"
            onClick={() => setVegOnly((v) => !v)}
            aria-pressed={vegOnly}
            className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              vegOnly
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-stone-200 bg-white text-zinc-700 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
            }`}
          >
            <span
              className="inline-block h-2.5 w-2.5 rounded-xs border border-emerald-600 bg-emerald-600"
              aria-hidden="true"
            />
            Veg Only
          </button>
        </section>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Menu categories"
          className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'all'}
            onClick={() => setSelectedCategory('all')}
            className={`h-10 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              selectedCategory === 'all'
                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                : 'bg-white text-zinc-600 border border-stone-200 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400'
            }`}
          >
            All Dishes ({data.menuItems.length})
          </button>
          {data.categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`h-10 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                selectedCategory === cat.id
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                  : 'bg-white text-zinc-600 border border-stone-200 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Menu Grid */}
        <section className="mt-6">
          {filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-12 text-center dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                No dishes match your current filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setVegOnly(false);
                  setSelectedCategory('all');
                }}
                className="mt-3 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredItems.map((item) => {
                const qtyInCart = cart
                  .filter((c) => c.menuItem.id === item.id)
                  .reduce((s, c) => s + c.quantity, 0);
                const categoryName =
                  data.categories.find((c) => c.id === item.categoryId)?.name ?? '';

                return (
                  <article
                    key={item.id}
                    className={`flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white transition-colors dark:border-zinc-800 dark:bg-zinc-900 ${
                      !item.isAvailable ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100 dark:bg-zinc-800">
                      <FoodImage
                        src={item.imageUrl}
                        alt={item.name}
                        categoryHint={categoryName}
                        className="h-full w-full"
                      />
                      {!item.isAvailable && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/55">
                          <span className="rounded-md bg-zinc-900 px-3 py-1 text-xs font-semibold text-white">
                            Currently Unavailable
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div>
                        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                          <span
                            className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-xs border ${
                              item.isVeg
                                ? 'border-emerald-600 text-emerald-600'
                                : 'border-red-600 text-red-600'
                            }`}
                            title={item.isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                              }`}
                            />
                          </span>
                          <span>{item.isVeg ? 'Veg' : 'Non-Veg'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{item.prepTimeMinutes} min</span>
                          {item.specialOfferLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-teal-700 dark:text-teal-400">
                                {item.specialOfferLabel}
                              </span>
                            </>
                          )}
                        </div>

                        <h3 className="mt-2 font-display text-base font-bold text-zinc-900 dark:text-white">
                          {item.name}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-zinc-600 line-clamp-2 dark:text-zinc-400">
                          {item.description}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-3 pt-3 border-t border-stone-100 dark:border-zinc-800">
                        <div>
                          <p className="font-mono text-base font-bold tabular-nums text-zinc-900 dark:text-white">
                            {formatCurrency(item.priceCents, currency)}
                          </p>
                          {item.customizations.length > 0 && (
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Customizable
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={!item.isAvailable}
                          onClick={() => handleItemAddClick(item)}
                          aria-label={`Add ${item.name} to cart`}
                          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-stone-300 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          {item.customizations.length > 0 ? (
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          <span>{qtyInCart > 0 ? `Add (${qtyInCart})` : 'Add'}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Customization Modal */}
      {customizingItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Customize ${customizingItem.name}`}
        >
          <div className="w-full max-w-md rounded-t-3xl border border-stone-200 bg-white p-6 sm:rounded-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-zinc-900 dark:text-white">
                  {customizingItem.name}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
                  Base price {formatCurrency(customizingItem.priceCents, currency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizingItem(null)}
                aria-label="Close customization modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 max-h-72 space-y-2.5 overflow-y-auto">
              {customizingItem.customizations.map((opt) => {
                const checked = selectedCustIds.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition-colors ${
                      checked
                        ? 'border-teal-700 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                        : 'border-stone-200 hover:bg-stone-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedCustIds((prev) =>
                            prev.includes(opt.id)
                              ? prev.filter((id) => id !== opt.id)
                              : [...prev, opt.id],
                          )
                        }
                        className="h-4 w-4 rounded accent-teal-700"
                      />
                      <div>
                        <p className="text-sm font-medium text-zinc-900 dark:text-white">
                          {opt.optionName}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {opt.groupName}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">
                      {opt.priceDeltaCents > 0
                        ? `+${formatCurrency(opt.priceDeltaCents, currency)}`
                        : 'Included'}
                    </span>
                  </label>
                );
              })}
            </div>

            <button
              type="button"
              onClick={confirmCustomization}
              className="mt-5 flex h-12 w-full items-center justify-between rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              <span>Add to Cart</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(
                  customizingItem.priceCents +
                    customizingItem.customizations
                      .filter((c) => selectedCustIds.includes(c.id))
                      .reduce((s, c) => s + c.priceDeltaCents, 0),
                  currency,
                )}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Slide-Over Cart & Checkout Drawer */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Order cart and checkout"
        >
          <div className="flex h-full w-full max-w-md flex-col bg-white text-zinc-900 shadow-2xl dark:bg-zinc-900 dark:text-zinc-100">
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-zinc-800">
              <div>
                <h2 className="font-display text-lg font-bold">Your Order</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Confirmed for Table {data.table.tableNumber} · {data.table.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close cart drawer"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {cart.length === 0 ? (
                <div className="py-16 text-center">
                  <ShoppingBag className="mx-auto h-8 w-8 text-zinc-300 dark:text-zinc-700" />
                  <p className="mt-3 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    Your cart is empty
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    Add dishes from the menu to place your dine-in order.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="divide-y divide-stone-100 dark:divide-zinc-800">
                    {cart.map((entry) => {
                      const delta = entry.selectedCustomizations.reduce(
                        (s, c) => s + c.priceDeltaCents,
                        0,
                      );
                      const lineTotal = (entry.menuItem.priceCents + delta) * entry.quantity;

                      return (
                        <div key={entry.key} className="flex items-start justify-between gap-3 py-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold">{entry.menuItem.name}</p>
                            {entry.selectedCustomizations.length > 0 && (
                              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                                {entry.selectedCustomizations.map((c) => c.optionName).join(', ')}
                              </p>
                            )}
                            <p className="mt-1 font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                              {formatCurrency(lineTotal, currency)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 rounded-lg border border-stone-200 p-1 dark:border-zinc-700">
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(entry.key, -1)}
                              aria-label={`Decrease quantity of ${entry.menuItem.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-stone-100 dark:hover:bg-zinc-800"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-6 text-center font-mono text-xs font-semibold tabular-nums">
                              {entry.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(entry.key, 1)}
                              aria-label={`Increase quantity of ${entry.menuItem.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-stone-100 dark:hover:bg-zinc-800"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Guest Name & Special Instructions */}
                  <div className="space-y-3 border-t border-stone-200 pt-4 dark:border-zinc-800">
                    <div>
                      <label
                        htmlFor="guest-name"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Your Name (optional)
                      </label>
                      <input
                        id="guest-name"
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g. Rohan"
                        className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="special-instructions"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Kitchen Instructions
                      </label>
                      <textarea
                        id="special-instructions"
                        rows={2}
                        value={specialInstructions}
                        onChange={(e) => setSpecialInstructions(e.target.value)}
                        placeholder="Allergies, spice preferences, serve order..."
                        className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Payment Method Selection */}
                  <div className="space-y-2 border-t border-stone-200 pt-4 dark:border-zinc-800">
                    <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Payment Method
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {data.settings.upiEnabled && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('upi')}
                          className={`rounded-xl border p-3 text-left transition-colors ${
                            paymentMethod === 'upi'
                              ? 'border-teal-700 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                              : 'border-stone-200 hover:bg-stone-50 dark:border-zinc-800'
                          }`}
                        >
                          <p className="text-xs font-bold">GPay / PhonePe QR</p>
                          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            Scan UPI QR to pay
                          </p>
                        </button>
                      )}
                      {data.settings.cashEnabled && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('cash')}
                          className={`rounded-xl border p-3 text-left transition-colors ${
                            paymentMethod === 'cash'
                              ? 'border-teal-700 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                              : 'border-stone-200 hover:bg-stone-50 dark:border-zinc-800'
                          }`}
                        >
                          <p className="text-xs font-bold">Cash at Counter</p>
                          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            Pay when bill arrives
                          </p>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Totals Breakdown */}
                  <div className="space-y-1.5 rounded-xl bg-stone-50 p-4 text-xs dark:bg-zinc-800/70">
                    <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(totals.subtotalCents, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                      <span>GST ({data.settings.taxRatePercent}%)</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(totals.taxCents, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                      <span>Service Charge ({data.settings.serviceChargePercent}%)</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(totals.serviceChargeCents, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-stone-200 pt-2 text-sm font-bold text-zinc-900 dark:border-zinc-700 dark:text-white">
                      <span>Total</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(totals.totalCents, currency)}
                      </span>
                    </div>
                  </div>

                  {checkoutError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
                    >
                      {checkoutError}
                    </div>
                  )}
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="border-t border-stone-200 p-4 dark:border-zinc-800">
                <button
                  type="button"
                  disabled={submittingOrder}
                  onClick={handleCheckout}
                  className="flex h-12 w-full items-center justify-between rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  <span>
                    {submittingOrder
                      ? 'Submitting Order...'
                      : paymentMethod === 'upi'
                        ? 'Scan GPay / PhonePe QR'
                        : 'Place Cash Order'}
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(totals.totalCents, currency)}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Assistance / Request Bill Modal */}
      {assistanceOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Request table assistance"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-stone-200 bg-white p-6 sm:rounded-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-bold">
                  Table {data.table.tableNumber} Assistance
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Alerts our floor staff immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssistanceOpen(false)}
                aria-label="Close assistance modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                { id: 'call_waiter', label: 'Call Waiter' },
                { id: 'request_bill', label: 'Request Bill' },
                { id: 'water_refill', label: 'Water Refill' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setAssistanceType(opt.id as 'call_waiter' | 'request_bill' | 'water_refill')
                  }
                  className={`rounded-xl border px-2.5 py-3 text-xs font-semibold transition-colors ${
                    assistanceType === opt.id
                      ? 'border-teal-700 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                      : 'border-stone-200 text-zinc-700 hover:bg-stone-50 dark:border-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="mt-4">
              <label
                htmlFor="assistance-note"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Optional Note
              </label>
              <input
                id="assistance-note"
                type="text"
                value={assistanceNote}
                onChange={(e) => setAssistanceNote(e.target.value)}
                placeholder="Extra napkins, split check, high chair..."
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </div>

            {assistanceMessage && (
              <p className="mt-3 rounded-lg bg-teal-50 px-3 py-2 text-xs font-medium text-teal-800 dark:bg-teal-950/40 dark:text-teal-300">
                {assistanceMessage}
              </p>
            )}

            <button
              type="button"
              disabled={submittingAssistance}
              onClick={handleSendAssistance}
              className="mt-5 h-11 w-full rounded-xl bg-zinc-900 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
            >
              {submittingAssistance ? 'Sending...' : 'Notify Floor Staff'}
            </button>
          </div>
        </div>
      )}

      {/* GPay / PhonePe UPI Scanner Checkout Modal */}
      {pendingUpi && (
        <UpiScannerModal
          tableToken={decodedToken}
          order={pendingUpi.order}
          restaurantName={data.restaurant.name}
          upi={pendingUpi.upi}
          onVerified={(verifiedOrder) => {
            setActiveOrders((prev) => [
              verifiedOrder,
              ...prev.filter((o) => o.id !== verifiedOrder.id),
            ]);
            setPendingUpi(null);
            setCart([]);
            setSpecialInstructions('');
            setCartOpen(false);
            setOrdersTabOpen(true);
            setReceiptOrder(verifiedOrder);
          }}
          onClose={() => setPendingUpi(null)}
        />
      )}

      {/* Printable Digital Receipt */}
      {receiptOrder && (
        <ReceiptModal
          order={receiptOrder}
          restaurant={data.restaurant}
          onClose={() => setReceiptOrder(null)}
        />
      )}
    </div>
  );
}
