import React, { useState } from 'react';
import { Pencil, Plus, ScanBarcode, Trash2, X } from 'lucide-react';
import type { Language, PartCategory, SparePartItem } from '../types/garage';
import { formatINR, getStrings } from '../lib/i18n';
import { deleteSparePart, saveSparePart } from '../lib/garageStore';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ConfirmModal } from './ConfirmModal';
import { FormLegend, OptionalTag, RequiredMark, scrollToFormField } from './FormFieldHelpers';
import { useBackHandler } from '../lib/backStack';

interface PartsViewProps {
  lang: Language;
  uid: string;
  parts: SparePartItem[];
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onClose?: () => void;
  onToast: (msg: string) => void;
}

export const PartsView: React.FC<PartsViewProps> = ({
  lang,
  uid,
  parts,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  onClose,
  onToast,
}) => {
  const t = getStrings(lang);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<SparePartItem | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SparePartItem | null>(null);

  useBackHandler(showForm, () => setShowForm(false));

  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<PartCategory>('Part');
  const [rate, setRate] = useState('');
  const [stockQty, setStockQty] = useState('1');
  const [company, setCompany] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const clearErr = (k: string) =>
    setFieldErrors((prev) => {
      if (!prev[k]) return prev;
      const next = { ...prev };
      delete next[k];
      return next;
    });

  const noPermMsg =
    lang === 'hi'
      ? 'आपको इस कार्रवाई की अनुमति नहीं है। Admin से संपर्क करें।'
      : 'You do not have permission for this action. Contact your Garage Admin.';

  const openAdd = (prefillCode = '') => {
    if (!canCreate) {
      onToast(noPermMsg);
      return;
    }
    setEditing(null);
    setBarcode(prefillCode);
    setName('');
    setCategory('Part');
    setRate('');
    setStockQty('1');
    setCompany('');
    setFieldErrors({});
    setShowForm(true);
  };

  const openEdit = (p: SparePartItem) => {
    if (!canEdit) {
      onToast(noPermMsg);
      return;
    }
    setEditing(p);
    setBarcode(p.barcode);
    setName(p.name);
    setCategory(p.category);
    setRate(String(p.rate));
    setStockQty(String(p.stockQty));
    setCompany(p.company);
    setFieldErrors({});
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editing && !canEdit) {
      onToast(noPermMsg);
      return;
    }
    if (!editing && !canCreate) {
      onToast(noPermMsg);
      return;
    }
    const errs: Record<string, string> = {};
    if (!barcode.trim()) {
      errs.barcode = lang === 'hi' ? 'बारकोड नंबर ज़रूरी है।' : 'Barcode is required.';
    }
    if (!name.trim()) {
      errs.name = lang === 'hi' ? 'पार्ट का नाम ज़रूरी है।' : 'Part name is required.';
    }
    if (rate === '' || Number(rate) < 0 || Number.isNaN(Number(rate))) {
      errs.rate = lang === 'hi' ? 'सही कीमत (Rate) दर्ज करें।' : 'Enter a valid rate.';
    }
    const firstKey = Object.keys(errs)[0];
    if (firstKey) {
      setFieldErrors(errs);
      scrollToFormField(`part-${firstKey}`);
      return;
    }
    setFieldErrors({});
    try {
      await saveSparePart(
        uid,
        {
          barcode: barcode.trim(),
          name: name.trim(),
          category,
          rate: Number(rate) || 0,
          stockQty: Number(stockQty) || 0,
          company: company.trim(),
        },
        editing || undefined
      );
      setShowForm(false);
      onToast(lang === 'hi' ? 'पार्ट सेव हो गया!' : 'Part saved!');
    } catch (err) {
      onToast((err as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.parts.title}</h2>
        <div className="flex items-center gap-2 ml-auto">
          {canCreate && (
            <>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
              >
                <ScanBarcode className="w-4 h-4" />
                {t.parts.scanToAdd}
              </button>
              <button
                type="button"
                onClick={() => openAdd('')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {t.parts.addPart}
              </button>
            </>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              title={t.common.close}
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {!canCreate && !canEdit && !canDelete && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-300">
          {lang === 'hi' ? 'केवल देखने की अनुमति (View Only)।' : 'View-only access for Parts Catalog.'}
        </div>
      )}

      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {parts.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">{t.parts.noParts}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">{t.parts.barcode}</th>
                  <th className="py-3 px-4">{t.parts.name}</th>
                  <th className="py-3 px-4">{t.parts.category}</th>
                  <th className="py-3 px-4 text-right">{t.parts.rate}</th>
                  <th className="py-3 px-4 text-right">{t.parts.stock}</th>
                  {(canEdit || canDelete) && <th className="py-3 px-4 text-right">{t.common.actions}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {parts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-xs text-blue-700 dark:text-blue-400">{p.barcode}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{p.name}</div>
                      {p.company && <div className="text-xs text-slate-500">{p.company}</div>}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">{p.category}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">{formatINR(p.rate)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{p.stockQty}</td>
                    {(canEdit || canDelete) && (
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex gap-1">
                          {canEdit && (
                            <button type="button" onClick={() => openEdit(p)} className="p-1.5 rounded text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title={t.common.edit}>
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button type="button" onClick={() => setDeleteTarget(p)} className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer" title={t.common.delete}>
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form noValidate onSubmit={handleSave} className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-6 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editing ? t.common.edit : t.parts.addPart}</h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1 text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <FormLegend lang={lang} />
            <div data-field="part-barcode">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.parts.barcode}<RequiredMark />
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={barcode}
                  onChange={(e) => { setBarcode(e.target.value); clearErr('barcode'); }}
                  placeholder={t.parts.barcode}
                  className={`flex-1 rounded-lg px-3 py-2 text-sm font-mono bg-white dark:bg-[#0B0F19] ${fieldErrors.barcode ? 'border-2 border-red-500 bg-red-50/40 dark:bg-red-950/20' : 'border border-slate-300 dark:border-slate-700'}`}
                />
                <button type="button" onClick={() => setScannerOpen(true)} className="px-3 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">
                  <ScanBarcode className="w-4 h-4" />
                </button>
              </div>
              {fieldErrors.barcode && <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">{fieldErrors.barcode}</p>}
            </div>
            <div data-field="part-name">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.parts.name}<RequiredMark />
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => { setName(e.target.value); clearErr('name'); }}
                placeholder={t.parts.name}
                className={fieldErrors.name ? fldErr : fld}
              />
              {fieldErrors.name && <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">{fieldErrors.name}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {lang === 'hi' ? 'श्रेणी' : 'Category'}
                </label>
                <select value={category} onChange={(e) => setCategory(e.target.value as PartCategory)} className={fld}>
                  <option value="Part">Part</option>
                  <option value="Oil">Oil</option>
                  <option value="Labour">Labour</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.parts.company}<OptionalTag lang={lang} />
                </label>
                <input type="text" value={company} onChange={(e) => setCompany(e.target.value)} placeholder={t.parts.company} className={fld} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div data-field="part-rate">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.parts.rate}<RequiredMark />
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="any"
                  value={rate}
                  onChange={(e) => { setRate(e.target.value); clearErr('rate'); }}
                  placeholder={t.parts.rate}
                  className={`${fieldErrors.rate ? fldErr : fld} font-mono`}
                />
                {fieldErrors.rate && <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">{fieldErrors.rate}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.parts.stock}<OptionalTag lang={lang} />
                </label>
                <input type="number" min={0} step="any" value={stockQty} onChange={(e) => setStockQty(e.target.value)} placeholder={t.parts.stock} className={`${fld} font-mono`} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm cursor-pointer">{t.common.cancel}</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer">{t.common.save}</button>
            </div>
          </form>
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        lang={lang}
        onScan={(code) => {
          const existing = parts.find((p) => p.barcode.toLowerCase() === code.toLowerCase());
          if (existing) {
            openEdit(existing);
          } else {
            openAdd(code);
          }
        }}
        onClose={() => setScannerOpen(false)}
      />

      <ConfirmModal
        open={!!deleteTarget}
        danger
        title={lang === 'hi' ? 'पार्ट हटाएं?' : 'Delete Part?'}
        message={deleteTarget?.name || ''}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteSparePart(uid, deleteTarget.id);
            setDeleteTarget(null);
            onToast(lang === 'hi' ? 'पार्ट हटाया गया।' : 'Part removed.');
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

const fld = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2 text-sm';
const fldErr = 'w-full rounded-lg border-2 border-red-500 bg-red-50/40 dark:bg-red-950/20 px-3 py-2 text-sm';
