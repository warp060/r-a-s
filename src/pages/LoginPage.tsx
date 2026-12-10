import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../utils/orderMath';

function defaultRouteForRole(role: UserRole): string {
  if (role === 'kitchen_staff') return '/kitchen';
  if (role === 'restaurant_staff') return '/staff';
  return '/admin';
}

export function LoginPage() {
  const { user, loginWithGoogle, loginWithPassword, claimInitialAdmin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as { from?: string } | null)?.from;

  const [hasClaimedAdmin, setHasClaimedAdmin] = useState<boolean>(true);
  const [hasBootstrapPasscode, setHasBootstrapPasscode] = useState<boolean>(false);
  const [mode, setMode] = useState<'login' | 'claim'>('login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      navigate(fromPath || defaultRouteForRole(user.role), { replace: true });
    }
  }, [user, fromPath, navigate]);

  useEffect(() => {
    api
      .get<{ hasClaimedAdmin: boolean; hasBootstrapPasscode: boolean }>('/auth/status')
      .then((res) => {
        setHasClaimedAdmin(res.data.hasClaimedAdmin);
        setHasBootstrapPasscode(res.data.hasBootstrapPasscode);
        if (!res.data.hasClaimedAdmin) {
          setMode('claim');
        }
      })
      .catch(() => {
        // Keep default login form
      });
  }, []);

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const signedIn = await loginWithGoogle();
      navigate(fromPath || defaultRouteForRole(signedIn.role), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'claim') {
        const claimed = await claimInitialAdmin({ name, email, password, passcode });
        navigate(fromPath || defaultRouteForRole(claimed.role), { replace: true });
      } else {
        const loggedIn = await loginWithPassword(email, password);
        navigate(fromPath || defaultRouteForRole(loggedIn.role), { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 px-4 py-12 dark:bg-zinc-950">
      <div className="mx-auto max-w-md">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to SMART DINE
        </Link>

        <div className="mt-6 rounded-2xl border border-stone-200 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-teal-700 dark:text-teal-400" />
            <span className="font-display text-lg font-bold text-zinc-900 dark:text-white">
              SMART DINE Operations
            </span>
          </div>

          <h1 className="mt-4 font-display text-2xl font-bold text-zinc-900 dark:text-white">
            {mode === 'claim' ? 'Set Up Restaurant Admin' : 'Staff & Admin Sign In'}
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            {mode === 'claim'
              ? 'Claim the initial Super Admin account for Ember & Oak Bistro. Once claimed, you can create Kitchen and Floor Staff credentials.'
              : 'Sign in with Google or your role credentials to open Kitchen, Staff, or Admin dashboards.'}
          </p>

          {(!hasClaimedAdmin || hasBootstrapPasscode) && (
            <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1 dark:bg-zinc-800">
              <button
                type="button"
                onClick={() => {
                  setMode('claim');
                  setError(null);
                }}
                className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                  mode === 'claim'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400'
                }`}
              >
                First-Run Admin Setup
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400'
                }`}
              >
                Existing Account
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={submitting}
            className="mt-5 flex w-full items-center justify-center gap-2.5 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-800 hover:bg-stone-50 disabled:opacity-50 transition-colors dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.29A7.18 7.18 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.87 8.88 4.76 12 4.76Z"
              />
            </svg>
            Continue with Google
          </button>

          <div className="my-5 flex items-center gap-3 text-xs text-zinc-400">
            <div className="h-px flex-1 bg-stone-200 dark:bg-zinc-800" />
            <span>or email &amp; password</span>
            <div className="h-px flex-1 bg-stone-200 dark:bg-zinc-800" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'claim' && (
              <div>
                <label
                  htmlFor="admin-name"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Full Name
                </label>
                <input
                  id="admin-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Vikram Malhotra"
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Work Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@emberandoak.app"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </div>

            {mode === 'claim' && hasBootstrapPasscode && (
              <div>
                <label
                  htmlFor="admin-passcode"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Admin Setup Passcode
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-teal-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              <KeyRound className="h-4 w-4" />
              {submitting
                ? 'Verifying...'
                : mode === 'claim'
                  ? 'Claim Admin & Enter Dashboard'
                  : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
