import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChefHat,
  CreditCard,
  LayoutDashboard,
  Moon,
  QrCode,
  Sun,
  Users,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { RestaurantInfo, TableRecord } from '../types/smartdine';

const HERO_IMAGE = '/src/assets/images/hero_smart_dine_1796881016634.jpg';

interface PublicRestaurantResponse {
  restaurant: RestaurantInfo;
  tables: TableRecord[];
  sampleQrDataUrl: string | null;
  sampleQrUrl?: string | null;
}

export function LandingPage() {
  const { user, darkMode, toggleDarkMode } = useAuth();
  const [data, setData] = useState<PublicRestaurantResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .get<PublicRestaurantResponse>('/public/restaurant')
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch(() => {
        if (active) setError('Unable to load restaurant tables right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const primaryTable = data?.tables[0];
  const primaryDinePath =
    data && primaryTable?.token
      ? `/dine/${data.restaurant.slug}/${encodeURIComponent(primaryTable.token)}`
      : '/login';

  return (
    <div className="min-h-screen bg-stone-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6">
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 dark:text-white"
          >
            SMART DINE
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            <Link
              to={primaryDinePath}
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Table Menu
            </Link>
            <Link
              to="/kitchen"
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Kitchen Display
            </Link>
            <Link
              to="/staff"
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Floor Staff
            </Link>
            <Link
              to="/admin"
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Admin Console
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={user ? (user.role === 'kitchen_staff' ? '/kitchen' : user.role === 'restaurant_staff' ? '/staff' : '/admin') : '/login'}
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              {user ? 'Open Workspace' : 'Staff Sign In'}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-12 lg:py-16">
        {/* Hero 2-Column Split */}
        <section className="grid gap-10 lg:grid-cols-12 lg:items-stretch">
          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <p className="text-sm font-medium text-teal-700 dark:text-teal-400">
                Ember &amp; Oak Bistro · Contactless Dine-In Operations
              </p>
              <h1
                className="mt-3 font-display text-4xl font-bold tracking-tight text-zinc-900 sm:text-5xl dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                Scan. Order. Track. Enjoy.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
                Complete table-side QR ordering connected directly to your live Kitchen Display
                System, floor service team, GPay &amp; PhonePe UPI scanner checkout, and real-time
                restaurant analytics.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to={primaryDinePath}
                  className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-5 py-3 text-sm font-semibold text-white hover:bg-zinc-800 transition-colors whitespace-nowrap dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  Open Table T-01 Menu
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-5 py-3 text-sm font-medium text-zinc-800 hover:bg-stone-100 transition-colors whitespace-nowrap dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Operations Portal
                </Link>
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-stone-300 bg-white text-zinc-700 hover:bg-stone-100 transition-colors dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Verified QR Preview Card */}
            {data?.sampleQrDataUrl && primaryTable && (
              <div className="mt-10 flex items-center gap-5 rounded-xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                <img
                  src={data.sampleQrDataUrl}
                  alt={`QR Code for ${primaryTable.tableNumber}`}
                  className="h-24 w-24 shrink-0 rounded-lg border border-stone-200 bg-white p-1"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Live Signed QR · {primaryTable.tableNumber} ({primaryTable.label})
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    Each table carries an HMAC-verified token so guests open their exact table menu
                    without login or manual table entry.
                  </p>
                  {data.sampleQrUrl && (
                    <p className="mt-1.5 truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      QR Target: {data.sampleQrUrl}
                    </p>
                  )}
                  <Link
                    to={primaryDinePath}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 dark:text-teal-400"
                  >
                    Simulate scanning {primaryTable.tableNumber}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[340px] overflow-hidden rounded-2xl border border-stone-200 bg-stone-200 dark:border-zinc-800 dark:bg-zinc-900">
              <img
                src={HERO_IMAGE}
                alt="Guests dining at Ember & Oak Bistro with artisanal wood-fired dishes"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-6 text-white">
                <p className="text-xs font-medium text-stone-200">
                  {data?.restaurant.address || '42 Indiranagar 100 Feet Rd, Bengaluru'}
                </p>
                <p className="mt-1 font-display text-xl font-semibold">
                  {data?.restaurant.name || 'Ember & Oak Bistro'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Active Tables Quick-Scan Directory */}
        <section className="mt-16 border-t border-stone-200 pt-12 dark:border-zinc-800">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="font-display text-2xl font-bold text-zinc-900 dark:text-white">
                Select a Restaurant Table
              </h2>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                Launch any active table session directly to experience the mobile-first guest menu,
                cart, GPay &amp; PhonePe QR checkout, and live order tracker.
              </p>
            </div>
            <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              {data ? `${data.tables.length} active QR tables` : 'Loading tables...'}
            </p>
          </div>

          {error && (
            <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-28 animate-pulse rounded-xl border border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                />
              ))}
            </div>
          ) : (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data?.tables.map((tbl) => (
                <Link
                  key={tbl.id}
                  to={`/dine/${data.restaurant.slug}/${encodeURIComponent(tbl.token ?? '')}`}
                  className="group flex items-center justify-between rounded-xl border border-stone-200 bg-white p-5 hover:border-teal-600 transition-colors dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-teal-500"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono font-semibold text-zinc-900 dark:text-white">
                        {tbl.tableNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{tbl.zone}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{tbl.capacity} seats</span>
                    </div>
                    <p className="mt-1.5 font-display text-base font-semibold text-zinc-900 dark:text-white">
                      {tbl.label}
                    </p>
                    <p className="mt-1 text-xs capitalize text-zinc-500 dark:text-zinc-400">
                      Status: {tbl.status.replace('_', ' ')}
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-stone-100 text-zinc-700 group-hover:bg-teal-700 group-hover:text-white transition-colors dark:bg-zinc-800 dark:text-zinc-300">
                    <QrCode className="h-5 w-5" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Four Operational Modules Overview */}
        <section className="mt-16 border-t border-stone-200 pt-12 dark:border-zinc-800">
          <h2 className="font-display text-2xl font-bold text-zinc-900 dark:text-white">
            Unified Restaurant Operations
          </h2>
          <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            <Link
              to={primaryDinePath}
              className="rounded-xl border border-stone-200 bg-white p-6 hover:border-zinc-400 transition-colors dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
            >
              <CreditCard className="h-5 w-5 text-teal-700 dark:text-teal-400" />
              <h3 className="mt-4 font-display text-base font-semibold text-zinc-900 dark:text-white">
                Customer QR Dining
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Zero-signup digital menu, dish add-ons, GPay &amp; PhonePe UPI QR scanner, live
                order progress, and instant waiter calls.
              </p>
            </Link>

            <Link
              to="/kitchen"
              className="rounded-xl border border-stone-200 bg-white p-6 hover:border-zinc-400 transition-colors dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
            >
              <ChefHat className="h-5 w-5 text-teal-700 dark:text-teal-400" />
              <h3 className="mt-4 font-display text-base font-semibold text-zinc-900 dark:text-white">
                Kitchen Display (KDS)
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Real-time Socket.IO ticket board with elapsed prep timers, audio alerts,
                reject-with-reason, and one-tap Ready dispatch.
              </p>
            </Link>

            <Link
              to="/staff"
              className="rounded-xl border border-stone-200 bg-white p-6 hover:border-zinc-400 transition-colors dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
            >
              <Users className="h-5 w-5 text-teal-700 dark:text-teal-400" />
              <h3 className="mt-4 font-display text-base font-semibold text-zinc-900 dark:text-white">
                Floor Staff Portal
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Monitor kitchen readiness, mark plates served, settle cash bills, and resolve guest
                table assistance requests immediately.
              </p>
            </Link>

            <Link
              to="/admin"
              className="rounded-xl border border-stone-200 bg-white p-6 hover:border-zinc-400 transition-colors dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
            >
              <LayoutDashboard className="h-5 w-5 text-teal-700 dark:text-teal-400" />
              <h3 className="mt-4 font-display text-base font-semibold text-zinc-900 dark:text-white">
                Admin &amp; QR Console
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Live revenue charts, menu &amp; customization manager, printable QR code sheets,
                refund workflows, and CSV sales exports.
              </p>
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
