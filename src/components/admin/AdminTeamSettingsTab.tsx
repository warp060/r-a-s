import React, { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { api, extractErrorMessage } from '../../services/api';
import type { RestaurantInfo, RestaurantSettingsData } from '../../types/smartdine';
import type { UserRole } from '../../utils/orderMath';

interface StaffAccount {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export function AdminTeamSettingsTab() {
  const [staff, setStaff] = useState<StaffAccount[]>([]);
  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [settings, setSettings] = useState<RestaurantSettingsData | null>(null);

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('kitchen_staff');

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    const [staffRes, settingsRes] = await Promise.all([
      api.get<{ staff: StaffAccount[] }>('/auth/staff'),
      api.get<{ restaurant: RestaurantInfo; settings: RestaurantSettingsData }>('/admin/settings'),
    ]);
    setStaff(staffRes.data.staff);
    setRestaurant(settingsRes.data.restaurant);
    setSettings(settingsRes.data.settings);
  };

  useEffect(() => {
    loadAll().catch(() => setError('Unable to load team and settings.'));
  }, []);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      await api.post('/auth/staff', {
        name: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
      });
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setMessage('Team account created with bcrypt-hashed credentials.');
      await loadAll();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to create team account.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restaurant || !settings) return;
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      await api.patch('/admin/settings', {
        restaurantName: restaurant.name,
        tagline: restaurant.tagline,
        address: restaurant.address,
        phone: restaurant.phone,
        taxRatePercent: settings.taxRatePercent,
        serviceChargePercent: settings.serviceChargePercent,
        autoConfirmCashOrders: settings.autoConfirmCashOrders,
        razorpayEnabled: settings.razorpayEnabled,
        cashEnabled: settings.cashEnabled,
        kitchenSoundEnabled: settings.kitchenSoundEnabled ?? true,
      });
      setMessage('Restaurant settings saved to Cloud SQL.');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to save settings.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </div>
        )}
        {message && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
            {message}
          </div>
        )}

        <form
          onSubmit={handleCreateStaff}
          className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <h2 className="font-display text-base font-bold">Add Staff or Kitchen Account</h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Role-based access ensures kitchen operators cannot view financial analytics or refunds.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="staff-name" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Full Name
              </label>
              <input
                id="staff-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Chef Arjun"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div>
              <label htmlFor="staff-role" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Role
              </label>
              <select
                id="staff-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="kitchen_staff">Kitchen Staff (KDS Only)</option>
                <option value="restaurant_staff">Floor Staff (Tables &amp; Service)</option>
                <option value="restaurant_admin">Restaurant Admin</option>
              </select>
            </div>

            <div>
              <label htmlFor="staff-email" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Email
              </label>
              <input
                id="staff-email"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="kitchen@emberandoak.app"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div>
              <label htmlFor="staff-password" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Temporary Password
              </label>
              <input
                id="staff-password"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" />
            Create Staff Account
          </button>
        </form>

        <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="font-display text-base font-bold">Active Team ({staff.length})</h2>
          <div className="mt-3 divide-y divide-stone-100 text-xs dark:divide-zinc-800">
            {staff.map((member) => (
              <div key={member.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="font-semibold text-zinc-900 dark:text-white">{member.name}</p>
                  <p className="text-zinc-500">{member.email}</p>
                </div>
                <span className="font-mono capitalize text-teal-700 dark:text-teal-400">
                  {member.role.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Restaurant Profile & Payment Workflow Settings */}
      {restaurant && settings && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl border border-stone-200 bg-white p-6 lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <h2 className="font-display text-base font-bold">Restaurant &amp; Checkout Settings</h2>
          <div className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Restaurant Name
              </label>
              <input
                type="text"
                value={restaurant.name}
                onChange={(e) => setRestaurant({ ...restaurant, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Address
              </label>
              <input
                type="text"
                value={restaurant.address}
                onChange={(e) => setRestaurant({ ...restaurant, address: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  GST / Tax (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={settings.taxRatePercent}
                  onChange={(e) =>
                    setSettings({ ...settings, taxRatePercent: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Service Charge (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={settings.serviceChargePercent}
                  onChange={(e) =>
                    setSettings({ ...settings, serviceChargePercent: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            </div>

            <div className="space-y-2.5 border-t border-stone-100 pt-3 text-xs dark:border-zinc-800">
              <label className="flex items-center justify-between">
                <span>Accept Razorpay Online Payments</span>
                <input
                  type="checkbox"
                  checked={settings.razorpayEnabled}
                  onChange={(e) => setSettings({ ...settings, razorpayEnabled: e.target.checked })}
                  className="h-4 w-4 accent-teal-700"
                />
              </label>
              <label className="flex items-center justify-between">
                <span>Accept Cash at Counter</span>
                <input
                  type="checkbox"
                  checked={settings.cashEnabled}
                  onChange={(e) => setSettings({ ...settings, cashEnabled: e.target.checked })}
                  className="h-4 w-4 accent-teal-700"
                />
              </label>
              <label className="flex items-center justify-between">
                <span>Auto-confirm Cash Orders to Kitchen</span>
                <input
                  type="checkbox"
                  checked={settings.autoConfirmCashOrders}
                  onChange={(e) =>
                    setSettings({ ...settings, autoConfirmCashOrders: e.target.checked })
                  }
                  className="h-4 w-4 accent-teal-700"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="mt-2 w-full rounded-lg bg-zinc-900 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
            >
              Save Restaurant Settings
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
