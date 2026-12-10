import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, ExternalLink, Plus, Printer, RefreshCw } from 'lucide-react';
import { api, extractErrorMessage } from '../../services/api';
import type { TableRecord } from '../../types/smartdine';

interface AdminTablesQrTabProps {
  tables: TableRecord[];
  restaurantSlug: string;
  onRefresh: () => Promise<void>;
}

export function AdminTablesQrTab({
  tables,
  restaurantSlug,
  onRefresh,
}: AdminTablesQrTabProps) {
  const [tableNumber, setTableNumber] = useState('');
  const [label, setLabel] = useState('');
  const [zone, setZone] = useState('Main Dining');
  const [capacity, setCapacity] = useState('4');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post('/admin/tables', {
        tableNumber,
        label: label || `Table ${tableNumber}`,
        zone,
        capacity: Number(capacity),
      });
      setTableNumber('');
      setLabel('');
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to create table.'));
    } finally {
      setBusy(false);
    }
  };

  const toggleTableActive = async (tbl: TableRecord) => {
    setError(null);
    try {
      await api.patch(`/admin/tables/${tbl.id}`, { isActive: !tbl.isActive });
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to toggle table active state.'));
    }
  };

  const regenerateQr = async (tableId: number) => {
    setError(null);
    try {
      await api.post(`/admin/tables/${tableId}/regenerate-qr`);
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to regenerate QR token.'));
    }
  };

  const downloadAllQrs = () => {
    for (const tbl of tables) {
      if (!tbl.qrCode?.qrDataUrl || !tbl.isActive) continue;
      const a = document.createElement('a');
      a.href = tbl.qrCode.qrDataUrl;
      a.download = `smart-dine-${tbl.tableNumber}-qr.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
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

      {/* Create Table + Bulk QR Export Actions */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-6 lg:flex-row lg:items-end dark:border-zinc-800 dark:bg-zinc-900">
        <form onSubmit={handleAddTable} className="grid flex-1 gap-3 sm:grid-cols-4">
          <div>
            <label htmlFor="new-table-num" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Table Number
            </label>
            <input
              id="new-table-num"
              type="text"
              required
              value={tableNumber}
              onChange={(e) => setTableNumber(e.target.value)}
              placeholder="T-07"
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>
          <div>
            <label htmlFor="new-table-label" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Label
            </label>
            <input
              id="new-table-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Terrace Corner"
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>
          <div>
            <label htmlFor="new-table-zone" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Zone &amp; Seats
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="new-table-zone"
                type="text"
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
              <input
                aria-label="Table seat capacity"
                type="number"
                min="1"
                max="24"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className="w-16 rounded-lg border border-stone-300 bg-white px-2 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Add Table &amp; QR
            </button>
          </div>
        </form>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={downloadAllQrs}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-stone-300 px-3.5 text-xs font-semibold hover:bg-stone-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <Download className="h-4 w-4" />
            Download All QR
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
          >
            <Printer className="h-4 w-4" />
            Print Sheet
          </button>
        </div>
      </div>

      {/* Table QR Code Grid */}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {tables.map((tbl) => (
          <article
            key={tbl.id}
            className={`flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900 ${
              !tbl.isActive ? 'opacity-60' : ''
            }`}
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-base font-bold">{tbl.tableNumber}</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {tbl.label} · {tbl.zone} · {tbl.capacity} seats
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleTableActive(tbl)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                    tbl.isActive
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-stone-200 bg-stone-100 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800'
                  }`}
                >
                  {tbl.isActive ? 'Active' : 'Inactive'}
                </button>
              </div>

              {tbl.qrCode?.qrDataUrl && (
                <div className="mt-4 flex flex-col items-center rounded-xl border border-stone-100 bg-stone-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                  <img
                    src={tbl.qrCode.qrDataUrl}
                    alt={`Signed QR code for ${tbl.tableNumber}`}
                    className="h-44 w-44 rounded-lg bg-white p-2"
                  />
                  <p className="mt-2 font-mono text-[11px] text-zinc-500 tabular-nums">
                    {tbl.qrCode.scanCount} scans · {tbl.activeOrderCount ?? 0} active orders
                  </p>
                </div>
              )}
            </div>

            <div className="no-print mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-stone-100 dark:border-zinc-800">
              {tbl.qrCode?.qrDataUrl && (
                <a
                  href={tbl.qrCode.qrDataUrl}
                  download={`smart-dine-${tbl.tableNumber}-qr.png`}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
                >
                  <Download className="h-3.5 w-3.5" />
                  PNG
                </a>
              )}
              {tbl.qrCode?.token && (
                <Link
                  to={`/dine/${restaurantSlug}/${encodeURIComponent(tbl.qrCode.token)}`}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-200 px-3 py-2 text-xs font-semibold hover:bg-stone-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open
                </Link>
              )}
              <button
                type="button"
                onClick={() => regenerateQr(tbl.id)}
                title="Regenerate signed QR token"
                aria-label={`Regenerate QR code for ${tbl.tableNumber}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-zinc-600 hover:bg-stone-50 dark:border-zinc-700 dark:text-zinc-400"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
