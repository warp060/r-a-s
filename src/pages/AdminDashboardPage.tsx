import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  ChefHat,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Moon,
  QrCode,
  RefreshCw,
  Settings,
  Sun,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../hooks/useRealtime';
import { ReceiptModal } from '../components/ReceiptModal';
import { AdminMenuTab } from '../components/admin/AdminMenuTab';
import { AdminTablesQrTab } from '../components/admin/AdminTablesQrTab';
import {
  AdminOrdersTab,
  AdminPaymentsTab,
  AdminReportsTab,
} from '../components/admin/AdminFinanceTab';
import { AdminTeamSettingsTab } from '../components/admin/AdminTeamSettingsTab';
import type {
  AdminAnalyticsData,
  CategoryItem,
  MenuItemData,
  OrderRecord,
  PaymentRecord,
  RestaurantInfo,
  TableRecord,
} from '../types/smartdine';
import { formatCurrency } from '../utils/orderMath';

type AdminTab = 'overview' | 'menu' | 'orders' | 'tables' | 'payments' | 'reports' | 'team';

export function AdminDashboardPage() {
  const { user, logout, darkMode, toggleDarkMode } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<AdminAnalyticsData | null>(null);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemData[]>([]);
  const [tables, setTables] = useState<TableRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<OrderRecord | null>(null);

  const loadDashboardData = useCallback(async () => {
    try {
      const [analyticsRes, menuRes, tablesRes, ordersRes, paymentsRes, settingsRes] =
        await Promise.all([
          api.get<AdminAnalyticsData>('/admin/analytics'),
          api.get<{ categories: CategoryItem[]; menuItems: MenuItemData[] }>('/admin/menu'),
          api.get<{ tables: TableRecord[] }>('/admin/tables'),
          api.get<{ orders: OrderRecord[] }>('/admin/orders'),
          api.get<{ payments: PaymentRecord[] }>('/admin/payments'),
          api.get<{ restaurant: RestaurantInfo }>('/admin/settings'),
        ]);
      setAnalytics(analyticsRes.data);
      setCategories(menuRes.data.categories);
      setMenuItems(menuRes.data.menuItems);
      setTables(tablesRes.data.tables);
      setOrders(ordersRes.data.orders);
      setPayments(paymentsRes.data.payments);
      setRestaurant(settingsRes.data.restaurant);
      setError(null);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load admin console data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  useRealtime(
    user
      ? {
          mode: 'dashboard',
          restaurantId: user.restaurantId,
          channel: 'admin',
          events: {
            'order:created': () => loadDashboardData(),
            'order:updated': () => loadDashboardData(),
            'payment:updated': () => loadDashboardData(),
            'table:updated': () => loadDashboardData(),
            'assistance:created': () => loadDashboardData(),
          },
        }
      : null,
  );

  const currency = restaurant?.currency || 'INR';

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'menu', label: 'Menu & Items', icon: <UtensilsCrossed className="h-4 w-4" /> },
    { id: 'orders', label: 'Orders', icon: <ClipboardList className="h-4 w-4" /> },
    { id: 'tables', label: 'Tables & QR', icon: <QrCode className="h-4 w-4" /> },
    { id: 'payments', label: 'Payments', icon: <CreditCard className="h-4 w-4" /> },
    { id: 'reports', label: 'Reports', icon: <FileSpreadsheet className="h-4 w-4" /> },
    { id: 'team', label: 'Team & Settings', icon: <Settings className="h-4 w-4" /> },
  ];

  return (
    <div className="flex min-h-screen bg-stone-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Left Workspace Sidebar */}
      <aside className="no-print hidden w-60 shrink-0 flex-col justify-between border-r border-stone-200 bg-white p-4 lg:flex dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <Link
            to="/"
            className="block px-3 py-2 font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-white"
          >
            SMART DINE
          </Link>
          <p className="px-3 text-xs text-zinc-500 dark:text-zinc-400">
            {restaurant?.name || user?.restaurantName}
          </p>

          <nav className="mt-6 space-y-1" aria-label="Admin sections">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === item.id
                    ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300'
                    : 'text-zinc-600 hover:bg-stone-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="mt-6 border-t border-stone-200 pt-4 space-y-1 dark:border-zinc-800">
            <Link
              to="/kitchen"
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-zinc-600 hover:bg-stone-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <ChefHat className="h-4 w-4" />
              Open Kitchen KDS
            </Link>
            <Link
              to="/staff"
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-zinc-600 hover:bg-stone-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <Users className="h-4 w-4" />
              Open Floor Staff
            </Link>
          </div>
        </div>

        <div className="border-t border-stone-200 pt-4 dark:border-zinc-800">
          <p className="truncate px-3 text-xs font-semibold text-zinc-900 dark:text-white">
            {user?.name}
          </p>
          <p className="truncate px-3 text-[11px] capitalize text-zinc-500">
            {user?.role.replace('_', ' ')}
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="mt-3 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-zinc-600 hover:bg-stone-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-stone-200 bg-white/95 px-6 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-950/95">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-zinc-500 dark:text-zinc-400">Admin</span>
            <span className="text-zinc-400">/</span>
            <span className="font-display font-bold capitalize text-zinc-900 dark:text-white">
              {navItems.find((n) => n.id === activeTab)?.label}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-zinc-600 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={loadDashboardData}
              aria-label="Refresh analytics and data"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-zinc-600 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Mobile Tab Bar */}
        <div className="no-print flex gap-1.5 overflow-x-auto border-b border-stone-200 bg-white px-4 py-2 lg:hidden dark:border-zinc-800 dark:bg-zinc-900">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'bg-teal-700 text-white'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="mx-auto w-full max-w-7xl flex-1 p-6">
          {error && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-28 animate-pulse rounded-2xl bg-stone-200 dark:bg-zinc-900"
                />
              ))}
            </div>
          ) : (
            <>
              {activeTab === 'overview' && analytics && (
                <div className="space-y-8">
                  {/* KPI Strip */}
                  <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                      <p className="text-xs font-medium text-zinc-500">Today&apos;s Revenue</p>
                      <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                        {formatCurrency(analytics.kpis.todayRevenueCents, currency)}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        Total collected: {formatCurrency(analytics.kpis.totalRevenueCents, currency)}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                      <p className="text-xs font-medium text-zinc-500">Total Orders</p>
                      <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                        {analytics.kpis.totalOrders}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        {analytics.kpis.pendingOrders} active · {analytics.kpis.completedOrders} completed
                      </p>
                    </div>

                    <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                      <p className="text-xs font-medium text-zinc-500">Dine-In Guests</p>
                      <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                        {analytics.kpis.totalCustomers}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        {analytics.kpis.activeTables} of {analytics.kpis.totalTables} tables occupied
                      </p>
                    </div>

                    <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                      <p className="text-xs font-medium text-zinc-500">Online vs Cash Paid</p>
                      <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                        {formatCurrency(analytics.paymentBreakdown.razorpayPaidCents, currency)}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        Cash paid: {formatCurrency(analytics.paymentBreakdown.cashPaidCents, currency)}
                      </p>
                    </div>
                  </section>

                  {/* Revenue Chart + Best Selling Items */}
                  <section className="grid gap-6 lg:grid-cols-12">
                    <div className="rounded-2xl border border-stone-200 bg-white p-6 lg:col-span-7 dark:border-zinc-800 dark:bg-zinc-900">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="font-display text-base font-bold">Hourly Sales Volume</h2>
                          <p className="text-xs text-zinc-500">
                            Verified order totals in {currency}
                          </p>
                        </div>
                        <BarChart3 className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                      </div>
                      <div className="mt-6 h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={analytics.hourlySeries}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" opacity={0.4} />
                            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Bar dataKey="revenue" name={`Sales (${currency})`} fill="#0f766e" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-stone-200 bg-white p-6 lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-900">
                      <h2 className="font-display text-base font-bold">Best-Selling Dishes</h2>
                      <p className="text-xs text-zinc-500">Ranked by verified plates ordered</p>
                      <div className="mt-4 divide-y divide-stone-100 text-xs dark:divide-zinc-800">
                        {analytics.bestSellingItems.length === 0 ? (
                          <p className="py-8 text-center text-zinc-500">No dish sales recorded yet.</p>
                        ) : (
                          analytics.bestSellingItems.map((item) => (
                            <div
                              key={item.name}
                              className="flex items-center justify-between gap-3 py-3"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-zinc-900 dark:text-white">
                                  {item.name}
                                </p>
                                <p className="text-zinc-500 tabular-nums">
                                  {item.quantity} {item.quantity === 1 ? 'plate' : 'plates'} ordered
                                </p>
                              </div>
                              <span className="shrink-0 font-mono font-semibold tabular-nums">
                                {formatCurrency(item.revenueCents, currency)}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {activeTab === 'menu' && (
                <AdminMenuTab
                  categories={categories}
                  menuItems={menuItems}
                  currency={currency}
                  onRefresh={loadDashboardData}
                />
              )}

              {activeTab === 'orders' && (
                <AdminOrdersTab
                  orders={orders}
                  tables={tables}
                  currency={currency}
                  onRefresh={loadDashboardData}
                  onOpenReceipt={(o) => setReceiptOrder(o)}
                />
              )}

              {activeTab === 'tables' && (
                <AdminTablesQrTab
                  tables={tables}
                  restaurantSlug={restaurant?.slug || 'ember-oak-bistro'}
                  onRefresh={loadDashboardData}
                />
              )}

              {activeTab === 'payments' && (
                <AdminPaymentsTab
                  payments={payments}
                  currency={currency}
                  onRefresh={loadDashboardData}
                />
              )}

              {activeTab === 'reports' && <AdminReportsTab currency={currency} />}

              {activeTab === 'team' && <AdminTeamSettingsTab />}
            </>
          )}
        </main>
      </div>

      {receiptOrder && restaurant && (
        <ReceiptModal
          order={receiptOrder}
          restaurant={restaurant}
          onClose={() => setReceiptOrder(null)}
        />
      )}
    </div>
  );
}
