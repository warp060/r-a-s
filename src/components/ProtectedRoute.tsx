import React from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../utils/orderMath';

interface ProtectedRouteProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { user, loading, logout } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 dark:bg-zinc-950">
        <p className="text-sm font-medium text-zinc-500">Loading workspace...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    const fallbackRoute =
      user.role === 'kitchen_staff'
        ? '/kitchen'
        : user.role === 'restaurant_staff'
          ? '/staff'
          : '/admin';

    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 p-6 dark:bg-zinc-950">
        <div className="max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <ShieldAlert className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="mt-4 font-display text-xl font-bold text-zinc-900 dark:text-white">
            Restricted Workspace
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            Your account ({user.role.replace('_', ' ')}) does not have permission to view this
            section.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link
              to={fallbackRoute}
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Go to My Dashboard
            </Link>
            <button
              type="button"
              onClick={() => logout()}
              className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-stone-100 dark:border-zinc-700 dark:text-zinc-300"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
