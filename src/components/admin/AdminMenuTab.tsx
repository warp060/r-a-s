import React, { useState } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import { api, extractErrorMessage } from '../../services/api';
import { FoodImage } from '../FoodImage';
import type { CategoryItem, MenuItemData } from '../../types/smartdine';
import { formatCurrency } from '../../utils/orderMath';

interface AdminMenuTabProps {
  categories: CategoryItem[];
  menuItems: MenuItemData[];
  currency: string;
  onRefresh: () => Promise<void>;
}

const PRESET_DISH_IMAGES = [
  { label: 'Burrata & Toast', url: '/src/assets/images/dish_truffle_burrata_1796881016265.jpg' },
  { label: 'Tandoori Skewers', url: '/src/assets/images/dish_smoked_tandoori_1796881018017.jpg' },
  { label: 'Wagyu Burger', url: '/src/assets/images/dish_wagyu_burger_1796881018154.jpg' },
  { label: 'Saffron Risotto', url: '/src/assets/images/dish_saffron_risotto_1796881018097.jpg' },
  { label: 'Tiramisu & Espresso', url: '/src/assets/images/dish_tiramisu_espresso_1796881020175.jpg' },
];

export function AdminMenuTab({
  categories,
  menuItems,
  currency,
  onRefresh,
}: AdminMenuTabProps) {
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // New / Edit Dish Form
  const [editingId, setEditingId] = useState<number | null>(null);
  const [dishName, setDishName] = useState('');
  const [dishDesc, setDishDesc] = useState('');
  const [dishPrice, setDishPrice] = useState('');
  const [dishCatId, setDishCatId] = useState<number>(categories[0]?.id ?? 0);
  const [dishIsVeg, setDishIsVeg] = useState(true);
  const [dishRecommended, setDishRecommended] = useState(false);
  const [dishOffer, setDishOffer] = useState('');
  const [dishImageUrl, setDishImageUrl] = useState('');

  // Add customization inline
  const [customTargetId, setCustomTargetId] = useState<number | null>(null);
  const [customGroup, setCustomGroup] = useState('Add-ons');
  const [customOption, setCustomOption] = useState('');
  const [customDelta, setCustomDelta] = useState('50');

  const resetDishForm = () => {
    setEditingId(null);
    setDishName('');
    setDishDesc('');
    setDishPrice('');
    setDishOffer('');
    setDishImageUrl('');
    setDishIsVeg(true);
    setDishRecommended(false);
    setDishCatId(categories[0]?.id ?? 0);
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Image must be smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDishImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post('/admin/categories', {
        name: catName,
        description: catDesc,
        sortOrder: categories.length + 1,
      });
      setCatName('');
      setCatDesc('');
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to add category.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const resolvedCatId = dishCatId || categories[0]?.id;
    try {
      const payload = {
        name: dishName,
        description: dishDesc,
        categoryId: resolvedCatId,
        price: Number(dishPrice),
        isVeg: dishIsVeg,
        isRecommended: dishRecommended,
        specialOfferLabel: dishOffer || null,
        imageUrl: dishImageUrl || null,
      };
      if (editingId) {
        await api.patch(`/admin/menu-items/${editingId}`, payload);
      } else {
        await api.post('/admin/menu-items', payload);
      }
      resetDishForm();
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to save menu item.'));
    } finally {
      setBusy(false);
    }
  };

  const toggleAvailability = async (item: MenuItemData) => {
    setError(null);
    try {
      await api.patch(`/admin/menu-items/${item.id}`, { isAvailable: !item.isAvailable });
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update availability.'));
    }
  };

  const handleDeleteItem = async (item: MenuItemData) => {
    setError(null);
    try {
      await api.delete(`/admin/menu-items/${item.id}`);
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not delete item.'));
    }
  };

  const handleAddCustomization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTargetId) return;
    setError(null);
    setBusy(true);
    try {
      await api.post(`/admin/menu-items/${customTargetId}/customizations`, {
        groupName: customGroup,
        optionName: customOption,
        priceDelta: Number(customDelta || 0),
      });
      setCustomOption('');
      setCustomTargetId(null);
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to add customization option.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Top Forms: Add/Edit Dish + Add Category */}
      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSaveDish}
          className="rounded-2xl border border-stone-200 bg-white p-6 lg:col-span-8 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold">
              {editingId ? 'Edit Menu Item' : 'Add New Menu Item'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetDishForm}
                className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="dish-name" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Dish Name
              </label>
              <input
                id="dish-name"
                type="text"
                required
                value={dishName}
                onChange={(e) => setDishName(e.target.value)}
                placeholder="e.g. Truffle Wild Mushroom Flatbread"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div>
              <label htmlFor="dish-category" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Category
              </label>
              <select
                id="dish-category"
                value={dishCatId || categories[0]?.id || ''}
                onChange={(e) => setDishCatId(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="dish-price" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Price ({currency})
              </label>
              <input
                id="dish-price"
                type="number"
                step="0.01"
                min="1"
                required
                value={dishPrice}
                onChange={(e) => setDishPrice(e.target.value)}
                placeholder="450"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div>
              <label htmlFor="dish-offer" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Special Offer Label (optional)
              </label>
              <input
                id="dish-offer"
                type="text"
                value={dishOffer}
                onChange={(e) => setDishOffer(e.target.value)}
                placeholder="e.g. Chef Signature"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="dish-desc" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Description
              </label>
              <textarea
                id="dish-desc"
                rows={2}
                value={dishDesc}
                onChange={(e) => setDishDesc(e.target.value)}
                placeholder="Fresh ingredients, tasting notes, preparation..."
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Dish Photography
              </label>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold hover:bg-stone-50 dark:border-zinc-700 dark:hover:bg-zinc-800">
                  <Upload className="h-3.5 w-3.5" />
                  Upload Image
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFileChange}
                    className="sr-only"
                  />
                </label>
                {PRESET_DISH_IMAGES.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDishImageUrl(preset.url)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                      dishImageUrl === preset.url
                        ? 'border-teal-700 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/30 dark:text-teal-300'
                        : 'border-stone-200 text-zinc-600 dark:border-zinc-800 dark:text-zinc-400'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-5 sm:col-span-2">
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={dishIsVeg}
                  onChange={(e) => setDishIsVeg(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
                Vegetarian
              </label>
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={dishRecommended}
                  onChange={(e) => setDishRecommended(e.target.checked)}
                  className="h-4 w-4 accent-teal-700"
                />
                Recommended Dish
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {editingId ? 'Save Changes' : 'Add Dish to Menu'}
          </button>
        </form>

        <form
          onSubmit={handleCreateCategory}
          className="rounded-2xl border border-stone-200 bg-white p-6 lg:col-span-4 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <h2 className="font-display text-base font-bold">Categories</h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Organize your digital menu sections.
          </p>

          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="cat-name" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                New Category Name
              </label>
              <input
                id="cat-name"
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g. Wood-Fired Pizzas"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label htmlFor="cat-desc" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Short Description
              </label>
              <input
                id="cat-desc"
                type="text"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Artisanal sourdough pies"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-zinc-900 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
            >
              Create Category
            </button>
          </div>

          <ul className="mt-5 divide-y divide-stone-100 text-xs dark:divide-zinc-800">
            {categories.map((cat) => (
              <li key={cat.id} className="flex items-center justify-between py-2">
                <span className="font-medium">{cat.name}</span>
                <span className="font-mono tabular-nums text-zinc-500">
                  {menuItems.filter((m) => m.categoryId === cat.id).length} items
                </span>
              </li>
            ))}
          </ul>
        </form>
      </div>

      {/* Menu Items Catalog Table */}
      <section className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="font-display text-base font-bold">
          Menu Catalog ({menuItems.length} items)
        </h2>

        <div className="mt-4 divide-y divide-stone-100 dark:divide-zinc-800">
          {menuItems.map((item) => {
            const cat = categories.find((c) => c.id === item.categoryId)?.name ?? 'Uncategorized';
            return (
              <div
                key={item.id}
                className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <FoodImage
                    src={item.imageUrl}
                    alt={item.name}
                    className="h-14 w-16 shrink-0 rounded-lg"
                  />
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold truncate">{item.name}</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {cat} · {item.isVeg ? 'Veg' : 'Non-Veg'} ·{' '}
                      <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200 tabular-nums">
                        {formatCurrency(item.priceCents, currency)}
                      </span>
                      {item.customizations.length > 0 &&
                        ` · ${item.customizations.length} add-ons`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleAvailability(item)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      item.isAvailable
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-stone-200 bg-stone-100 text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800'
                    }`}
                  >
                    {item.isAvailable ? 'Available' : 'Unavailable'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(item.id);
                      setDishName(item.name);
                      setDishDesc(item.description);
                      setDishPrice((item.priceCents / 100).toString());
                      setDishCatId(item.categoryId);
                      setDishIsVeg(item.isVeg);
                      setDishRecommended(item.isRecommended);
                      setDishOffer(item.specialOfferLabel ?? '');
                      setDishImageUrl(item.imageUrl ?? '');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium hover:bg-stone-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => setCustomTargetId(customTargetId === item.id ? null : item.id)}
                    className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium hover:bg-stone-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  >
                    + Add-on
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteItem(item)}
                    aria-label={`Delete ${item.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-zinc-500 hover:border-red-300 hover:text-red-600 dark:border-zinc-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Inline Add Customization Panel */}
        {customTargetId && (
          <form
            onSubmit={handleAddCustomization}
            className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-teal-200 bg-teal-50/40 p-4 dark:border-teal-900/40 dark:bg-teal-950/20"
          >
            <div>
              <label className="block text-xs font-medium">Group</label>
              <input
                type="text"
                value={customGroup}
                onChange={(e) => setCustomGroup(e.target.value)}
                className="mt-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div className="flex-1 min-w-[180px]">
              <label className="block text-xs font-medium">Option Name</label>
              <input
                type="text"
                required
                value={customOption}
                onChange={(e) => setCustomOption(e.target.value)}
                placeholder="e.g. Extra Truffle Oil"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Extra Price ({currency})</label>
              <input
                type="number"
                min="0"
                value={customDelta}
                onChange={(e) => setCustomDelta(e.target.value)}
                className="mt-1 w-24 rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Save Add-on
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
