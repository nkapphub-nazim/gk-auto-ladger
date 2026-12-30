import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  FileDown,
  FileSpreadsheet,
  IndianRupee,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CarBazarAccount,
  GarageProfile,
  Language,
  PaymentMode,
  PaymentTransaction,
  VehicleEntry,
} from '../types/garage';
import { formatDateDisplay, formatINR, getStrings, paymentModeLabels, todayISO } from '../lib/i18n';
import {
  computeCarBazarLedger,
  genId,
  recordCarBazarBulkPayment,
  saveCarBazarAccount,
  toggleCarBazarDelete,
} from '../lib/garageStore';
import {
  buildWhatsAppReceiptUrl,
  buildWhatsAppReminderUrl,
  exportCarBazarStatementExcel,
  exportCarBazarStatementPDF,
  exportPaymentReceiptPDF,
} from '../lib/exportService';
import { ConfirmModal } from './ConfirmModal';
import { FormLegend, OptionalTag, RequiredMark } from './FormFieldHelpers';
import { useBackHandler } from '../lib/backStack';

interface CarBazarViewProps {
  lang: Language;
  uid: string;
  userEmail: string;
  profile: GarageProfile;
  carBazars: CarBazarAccount[];
  entries: VehicleEntry[];
  payments: PaymentTransaction[];
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canReceivePayment?: boolean;
  canExport?: boolean;
  onRequestAdminUnlock?: () => void;
  onSelectEntry: (entry: VehicleEntry) => void;
  onClose?: () => void;
  onToast: (msg: string) => void;
}

export const CarBazarView: React.FC<CarBazarViewProps> = ({
  lang,
  uid,
  userEmail,
  profile,
  carBazars,
  entries,
  payments,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  canReceivePayment = true,
  canExport = true,
  onRequestAdminUnlock,
  onSelectEntry,
  onClose,
  onToast,
}) => {
  const t = getStrings(lang);
  const activeAccounts = useMemo(() => carBazars.filter((c) => !c.isDeleted), [carBazars]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<CarBazarAccount | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CarBazarAccount | null>(null);

  // Account form state
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [notes, setNotes] = useState('');

  // Statement date range
  const yearStart = `${new Date().getFullYear()}-01-01`;
  const [fromDate, setFromDate] = useState(yearStart);
  const [toDate, setToDate] = useState(todayISO());

  // Bulk payment state
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [payMode, setPayMode] = useState<PaymentMode>('Cash');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payKey, setPayKey] = useState(() => genId('cbpk'));
  const [savingPay, setSavingPay] = useState(false);
  const [showPayBox, setShowPayBox] = useState(false);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeAccounts;
    return activeAccounts.filter((a) => {
      const nameHit = (a.name || '').toLowerCase().includes(q);
      const ownerHit = (a.ownerName || '').toLowerCase().includes(q);
      const phoneHit = (a.contactNumber || '').toLowerCase().includes(q);
      return nameHit || ownerHit || phoneHit;
    });
  }, [activeAccounts, searchQuery]);

  const selectedAccount = activeAccounts.find((a) => a.id === selectedId) || null;

  useBackHandler(Boolean(selectedId), () => {
    setSelectedId('');
    setShowPayBox(false);
  });

  const openCreate = () => {
    setEditing(null);
    setName('');
    setOwnerName('');
    setContactNumber('');
    setAddress('');
    setOpeningBalance('0');
    setNotes('');
    setShowForm(true);
  };

  const openEdit = (acc: CarBazarAccount) => {
    setEditing(acc);
    setName(acc.name);
    setOwnerName(acc.ownerName);
    setContactNumber(acc.contactNumber);
    setAddress(acc.address);
    setOpeningBalance(String(acc.openingBalance || 0));
    setNotes(acc.notes);
    setShowForm(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const id = await saveCarBazarAccount(
        uid,
        {
          name: name.trim(),
          ownerName: ownerName.trim(),
          contactNumber: contactNumber.trim(),
          address: address.trim(),
          openingBalance: Number(openingBalance) || 0,
          openingBalanceDate: todayISO(),
          notes: notes.trim(),
        },
        editing || undefined,
        userEmail
      );
      setSelectedId(id);
      setShowForm(false);
      onToast(lang === 'hi' ? 'डीलर खाता सेव हो गया!' : 'Dealer Account saved!');
    } catch (err) {
      onToast((err as Error).message);
    }
  };

  const handleBulkPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount || savingPay) return;
    const amt = Number(payAmount) || 0;
    if (amt <= 0) return;
    setSavingPay(true);
    try {
      const txn = await recordCarBazarBulkPayment(
        uid,
        selectedAccount,
        {
          amount: amt,
          paymentDate: payDate,
          paymentMode: payMode,
          referenceNumber: payRef.trim(),
          notes: payNotes,
          idempotencyKey: payKey,
        },
        userEmail
      );
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      setPayKey(genId('cbpk'));
      setShowPayBox(false);
      onToast(
        lang === 'hi'
          ? `पेमेंट ${txn.transactionId} (${formatINR(amt)}) खाते में जमा हो गया!`
          : `Payment ${txn.transactionId} (${formatINR(amt)}) credited to ${selectedAccount.name}!`
      );
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setSavingPay(false);
    }
  };

  const ledger = useMemo(() => {
    if (!selectedAccount) return null;
    const base = computeCarBazarLedger(selectedAccount, entries, payments);
    // Calculate range-specific opening balance strictly from prior bills & payments
    const priorBills = base.entries.filter((e) => e.entryDate < fromDate).reduce((s, e) => s + e.billAmount, 0);
    const priorPaid = base.payments.filter((p) => p.paymentDate < fromDate).reduce((s, p) => s + p.amount, 0);
    const rangeOpening = base.openingBalance + priorBills - priorPaid;

    const rangeEntries = base.entries
      .filter((e) => e.entryDate >= fromDate && e.entryDate <= toDate)
      .sort((a, b) => a.entryDate.localeCompare(b.entryDate) || a.billNumber - b.billNumber);
    const rangePayments = base.payments
      .filter((p) => p.paymentDate >= fromDate && p.paymentDate <= toDate)
      .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate));

    const rangeBillsTotal = rangeEntries.reduce((s, e) => s + e.billAmount, 0);
    const rangePaymentsTotal = rangePayments.reduce((s, p) => s + p.amount, 0);
    const rangeClosing = rangeOpening + rangeBillsTotal - rangePaymentsTotal;

    const combined = [
      ...rangeEntries.map((e) => ({ kind: 'bill' as const, date: e.entryDate, entry: e })),
      ...rangePayments.map((p) => ({ kind: 'payment' as const, date: p.paymentDate, payment: p })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    return {
      ...base,
      rangeOpening,
      rangeEntries,
      rangePayments,
      rangeBillsTotal,
      rangePaymentsTotal,
      rangeClosing,
      combined,
    };
  }, [selectedAccount, entries, payments, fromDate, toDate]);

  return (
    <div className="space-y-4">
      {!selectedAccount ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.carBazar.title}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.carBazar.formulaNote}</p>
            </div>
            {canCreate && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {t.carBazar.addAccount}
              </button>
            )}
          </div>

          {activeAccounts.length > 0 && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? 'डीलर नाम, संपर्क व्यक्ति या मोबाइल नंबर खोजें...'
                    : 'Search dealer name, contact person or mobile number...'
                }
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] pl-10 pr-10 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label={lang === 'hi' ? 'खोज साफ करें' : 'Clear search'}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {activeAccounts.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-14 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">{t.carBazar.noAccounts}</p>
              {canCreate && (
                <button
                  type="button"
                  onClick={openCreate}
                  className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> {t.carBazar.addAccount}
                </button>
              )}
            </div>
          ) : filteredAccounts.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-14 px-4 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {lang === 'hi' ? 'कोई डीलर खाता नहीं मिला' : 'No dealer account found'}
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-3 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {lang === 'hi' ? 'खोज रीसेट करें' : 'Reset search'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredAccounts.map((acc) => {
                const summary = computeCarBazarLedger(acc, entries, payments);
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(acc.id);
                      setShowPayBox(false);
                      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                    }}
                    className="w-full text-left rounded-xl border p-4 bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-900 dark:text-slate-100 truncate">{acc.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {acc.ownerName || '—'}
                          {acc.contactNumber ? ` · ${acc.contactNumber}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                          {summary.entries.length} {t.udhari.vehiclesCount}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className={`font-mono font-bold tabular-nums text-sm ${summary.closingBalance > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {formatINR(summary.closingBalance)}
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        ledger && (
          <div className="space-y-4">
            {/* Separate Dealer Detail Page Header */}
            <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId('');
                      setShowPayBox(false);
                    }}
                    className="p-2 -ml-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                    aria-label={lang === 'hi' ? 'वापस' : 'Back'}
                    title={lang === 'hi' ? 'वापस' : 'Back'}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                      {selectedAccount.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
                      {selectedAccount.ownerName || '—'}
                      {selectedAccount.contactNumber ? ` · ${selectedAccount.contactNumber}` : ''}
                      {selectedAccount.address ? ` · ${selectedAccount.address}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (!canEdit) {
                        onToast(t.entry.adminOnlyNote);
                        onRequestAdminUnlock?.();
                        return;
                      }
                      openEdit(selectedAccount);
                    }}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                    title={t.common.edit}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!canDelete) {
                        onToast(t.entry.adminOnlyNote);
                        onRequestAdminUnlock?.();
                        return;
                      }
                      setDeleteTarget(selectedAccount);
                    }}
                    className="p-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 cursor-pointer"
                    title={t.common.delete}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  {onClose && (
                    <button
                      type="button"
                      onClick={onClose}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      aria-label={t.common.close}
                      title={t.common.close}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

                {/* Date-to-Date Statement Controls */}
                <div className="flex flex-wrap items-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">{t.carBazar.fromDate}</label>
                    <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-2.5 py-1.5 text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">{t.carBazar.toDate}</label>
                    <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-2.5 py-1.5 text-xs" />
                  </div>
                  {canReceivePayment && (
                    <button
                      type="button"
                      onClick={() => setShowPayBox((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <IndianRupee className="w-3.5 h-3.5" />
                      {t.carBazar.bulkPayment}
                    </button>
                  )}
                  {canExport && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          exportCarBazarStatementPDF(
                            selectedAccount,
                            ledger.rangeEntries,
                            ledger.rangePayments,
                            ledger.rangeOpening,
                            fromDate,
                            toDate,
                            profile
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" /> PDF
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportCarBazarStatementExcel(
                            selectedAccount,
                            ledger.rangeEntries,
                            ledger.rangePayments,
                            ledger.rangeOpening,
                            fromDate,
                            toDate
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                      </button>
                    </>
                  )}
                  {ledger.rangeClosing > 0 && (
                    <a
                      href={buildWhatsAppReminderUrl(
                        selectedAccount.name,
                        selectedAccount.contactNumber,
                        ledger.rangeClosing,
                        `अवधि: ${formatDateDisplay(fromDate)} से ${formatDateDisplay(toDate)}\nOpening: ${formatINR(ledger.rangeOpening)}\nBills: ${formatINR(ledger.rangeBillsTotal)}\nPayments: ${formatINR(ledger.rangePaymentsTotal)}`,
                        profile
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900 text-xs font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </a>
                  )}
                </div>

                {/* Statement Totals */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <StatBox label={t.carBazar.openingBalance} value={formatINR(ledger.rangeOpening)} />
                  <StatBox label={t.carBazar.totalBills} value={formatINR(ledger.rangeBillsTotal)} />
                  <StatBox label={t.carBazar.totalPayments} value={formatINR(ledger.rangePaymentsTotal)} tone="emerald" />
                  <StatBox label={t.carBazar.closingBalance} value={formatINR(ledger.rangeClosing)} tone="red" />
                </div>

                {/* Bulk Payment Box */}
                {showPayBox && (
                  <form onSubmit={handleBulkPayment} className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                    <FormLegend lang={lang} />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {lang === 'hi' ? 'राशि (₹)' : 'Amount (₹)'}<RequiredMark />
                        </label>
                        <input type="number" required min={1} step="any" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="Amount ₹" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2 text-sm font-mono tabular-nums" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {t.common.date}<RequiredMark />
                        </label>
                        <input type="date" required value={payDate} onChange={(e) => setPayDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2 text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {t.entry.paymentMode}
                        </label>
                        <select value={payMode} onChange={(e) => setPayMode(e.target.value as PaymentMode)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2 text-sm">
                          {(['Cash', 'UPI', 'Bank', 'Card', 'Other'] as PaymentMode[]).map((m) => (
                            <option key={m} value={m}>{paymentModeLabels[m][lang]}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {t.entry.referenceNumber}<OptionalTag lang={lang} />
                        </label>
                        <input type="text" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder={t.entry.referenceNumber} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2 text-sm font-mono" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {t.common.notes}<OptionalTag lang={lang} />
                        </label>
                        <input type="text" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} placeholder={t.common.notes} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2 text-sm" />
                      </div>
                      <button type="submit" disabled={savingPay} className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer">
                        {savingPay ? t.common.loading : t.common.save}
                      </button>
                    </div>
                  </form>
                )}

                {/* Running Ledger Table */}
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-left text-slate-500">
                        <th className="py-2.5 px-3">{t.common.date}</th>
                        <th className="py-2.5 px-3">{lang === 'hi' ? 'विवरण' : 'Particulars'}</th>
                        <th className="py-2.5 px-3 text-right">{lang === 'hi' ? 'बिल (+)' : 'Bill (+)'}</th>
                        <th className="py-2.5 px-3 text-right">{lang === 'hi' ? 'भुगतान (-)' : 'Paid (-)'}</th>
                        <th className="py-2.5 px-3 text-right">{lang === 'hi' ? 'बैलेंस' : 'Balance'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      <tr className="bg-slate-50/50 dark:bg-slate-900/30 font-medium">
                        <td className="py-2.5 px-3 tabular-nums">{formatDateDisplay(fromDate)}</td>
                        <td className="py-2.5 px-3">{t.carBazar.openingBalance}</td>
                        <td className="py-2.5 px-3 text-right">—</td>
                        <td className="py-2.5 px-3 text-right">—</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{formatINR(ledger.rangeOpening)}</td>
                      </tr>
                      {(() => {
                        let running = ledger.rangeOpening;
                        return ledger.combined.map((row, idx) => {
                          if (row.kind === 'bill') {
                            running += row.entry.billAmount;
                            return (
                              <tr
                                key={`b-${row.entry.id}-${idx}`}
                                onClick={() => onSelectEntry(row.entry)}
                                className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                              >
                                <td className="py-2.5 px-3 tabular-nums">{formatDateDisplay(row.date)}</td>
                                <td className="py-2.5 px-3">
                                  <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">#{row.entry.billNumber}</span>{' '}
                                  {row.entry.registrationNumber} ({row.entry.vehicleName})
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(row.entry.billAmount)}</td>
                                <td className="py-2.5 px-3 text-right">—</td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{formatINR(running)}</td>
                              </tr>
                            );
                          }
                          running -= row.payment.amount;
                          const snapshotBal = running;
                          return (
                            <tr key={`p-${row.payment.id}-${idx}`} className="bg-emerald-50/30 dark:bg-emerald-950/10">
                              <td className="py-2.5 px-3 tabular-nums">{formatDateDisplay(row.date)}</td>
                              <td className="py-2.5 px-3">
                                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{row.payment.transactionId}</span>{' '}
                                · {row.payment.paymentMode}
                                {row.payment.referenceNumber ? ` · Ref: ${row.payment.referenceNumber}` : ''}
                                {row.payment.notes ? ` · ${row.payment.notes}` : ''}
                                <span className="ml-2 inline-flex gap-1">
                                  {canExport && (
                                    <button type="button" onClick={() => exportPaymentReceiptPDF(row.payment, snapshotBal, profile)} className="text-[10px] underline text-slate-600 dark:text-slate-300 cursor-pointer">PDF</button>
                                  )}
                                  <a href={buildWhatsAppReceiptUrl(row.payment, snapshotBal, profile)} target="_blank" rel="noopener noreferrer" className="text-[10px] underline text-emerald-700 dark:text-emerald-400">WA</a>
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right">—</td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">{formatINR(row.payment.amount)}</td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{formatINR(running)}</td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
        )
      )}

      {/* Add/Edit Car Bazar Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleSaveAccount} className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editing ? t.carBazar.editAccount : t.carBazar.addAccount}</h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <FormLegend lang={lang} />
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.carBazar.bazarName}<RequiredMark />
              </label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder={t.carBazar.bazarName} className={fldCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.carBazar.ownerName}<OptionalTag lang={lang} />
              </label>
              <input type="text" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder={t.carBazar.ownerName} className={fldCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.entry.contactNumber}<OptionalTag lang={lang} />
              </label>
              <input type="tel" value={contactNumber} onChange={(e) => setContactNumber(e.target.value)} placeholder={t.entry.contactNumber} className={`${fldCls} font-mono`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.entry.address}<OptionalTag lang={lang} />
              </label>
              <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t.entry.address} className={fldCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.carBazar.openingBalance}<OptionalTag lang={lang} />
              </label>
              <input type="number" step="any" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} className={`${fldCls} font-mono`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.common.notes}<OptionalTag lang={lang} />
              </label>
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t.common.notes} className={fldCls} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm cursor-pointer">{t.common.cancel}</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer">{t.common.save}</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        danger
        title={lang === 'hi' ? 'डीलर खाता हटाएं?' : 'Delete Dealer Account?'}
        message={lang === 'hi' ? 'यह खाता रीसायकल बिन में भेज दिया जाएगा।' : 'This account will be moved to the Recycle Bin.'}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        onConfirm={async () => {
          if (deleteTarget) {
            await toggleCarBazarDelete(uid, deleteTarget, true);
            setDeleteTarget(null);
            onToast(lang === 'hi' ? 'खाता रीसायकल बिन में गया।' : 'Account moved to Recycle Bin.');
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

const fldCls = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2.5 text-sm';

const StatBox: React.FC<{ label: string; value: string; tone?: 'default' | 'emerald' | 'red' }> = ({
  label,
  value,
  tone = 'default',
}) => (
  <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3">
    <div className="text-[11px] text-slate-500">{label}</div>
    <div
      className={`mt-1 text-base font-bold font-mono tabular-nums ${
        tone === 'emerald' ? 'text-emerald-700 dark:text-emerald-400' : tone === 'red' ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'
      }`}
    >
      {value}
    </div>
  </div>
);
