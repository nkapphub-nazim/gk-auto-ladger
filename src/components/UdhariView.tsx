import React, { useMemo, useState } from 'react';
import { MessageCircle, IndianRupee, Search, Users, X } from 'lucide-react';
import type {
  CarBazarAccount,
  CustomerSummary,
  GarageProfile,
  Language,
  PaymentMode,
  PaymentTransaction,
  VehicleEntry,
} from '../types/garage';
import { formatDateDisplay, formatINR, getStrings, paymentModeLabels, todayISO } from '../lib/i18n';
import { aggregateGeneralCustomers, computeCarBazarLedger, genId, recordEntryPayment } from '../lib/garageStore';
import { buildWhatsAppReceiptUrl, buildWhatsAppReminderUrl, exportPaymentReceiptPDF } from '../lib/exportService';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { FormLegend, OptionalTag, RequiredMark } from './FormFieldHelpers';
import { useBackHandler } from '../lib/backStack';

interface UdhariViewProps {
  lang: Language;
  uid: string;
  userEmail: string;
  profile: GarageProfile;
  entries: VehicleEntry[];
  payments: PaymentTransaction[];
  carBazars: CarBazarAccount[];
  canReceivePayment?: boolean;
  canExport?: boolean;
  onSelectEntry: (entry: VehicleEntry) => void;
  onOpenCarBazar: () => void;
  onClose?: () => void;
  onToast: (msg: string) => void;
}

export const UdhariView: React.FC<UdhariViewProps> = ({
  lang,
  uid,
  userEmail,
  profile,
  entries,
  payments,
  carBazars,
  canReceivePayment = true,
  canExport = true,
  onSelectEntry,
  onOpenCarBazar,
  onClose,
  onToast,
}) => {
  const t = getStrings(lang);
  const [section, setSection] = useState<'general' | 'carBazar'>('general');
  const [viewMode, setViewMode] = useState<'active' | 'customers' | 'paid'>('active');
  const [searchQ, setSearchQ] = useState('');
  const [payTarget, setPayTarget] = useState<VehicleEntry | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [payMode, setPayMode] = useState<PaymentMode>('Cash');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payKey, setPayKey] = useState('');
  const [savingPay, setSavingPay] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<{ payment: PaymentTransaction; dueAfter: number } | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSummary | null>(null);

  useBackHandler(Boolean(selectedCustomer), () => setSelectedCustomer(null));
  useBackHandler(Boolean(payTarget), () => {
    setPayTarget(null);
    setLastReceipt(null);
  });

  const activeGeneralDues = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return entries
      .filter((e) => !e.isDeleted && e.customerType === 'General' && e.dueAmount > 0)
      .filter((e) => {
        if (!q) return true;
        return (
          e.registrationNumber.toLowerCase().includes(q) ||
          e.ownerName.toLowerCase().includes(q) ||
          e.contactNumber.toLowerCase().includes(q) ||
          e.vehicleName.toLowerCase().includes(q) ||
          String(e.billNumber).includes(q)
        );
      })
      .sort((a, b) => b.dueAmount - a.dueAmount);
  }, [entries, searchQ]);

  const paidGeneralHistory = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return entries
      .filter((e) => !e.isDeleted && e.customerType === 'General' && e.dueAmount <= 0)
      .filter((e) => {
        if (!q) return true;
        return (
          e.registrationNumber.toLowerCase().includes(q) ||
          e.ownerName.toLowerCase().includes(q) ||
          e.contactNumber.toLowerCase().includes(q) ||
          e.vehicleName.toLowerCase().includes(q) ||
          String(e.billNumber).includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [entries, searchQ]);

  const generalCustomers = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return aggregateGeneralCustomers(entries).filter((c) => {
      if (!q) return true;
      return (
        c.ownerName.toLowerCase().includes(q) ||
        c.contactNumber.toLowerCase().includes(q) ||
        c.entries.some((e) => e.registrationNumber.toLowerCase().includes(q))
      );
    });
  }, [entries, searchQ]);

  const generalTotalDue = useMemo(
    () => entries.filter((e) => !e.isDeleted && e.customerType === 'General').reduce((s, e) => s + e.dueAmount, 0),
    [entries]
  );

  const bazarLedgers = useMemo(() => {
    return carBazars
      .filter((cb) => !cb.isDeleted)
      .map((account) => ({
        account,
        ...computeCarBazarLedger(account, entries, payments),
      }))
      .sort((a, b) => b.closingBalance - a.closingBalance);
  }, [carBazars, entries, payments]);

  const bazarTotalDue = bazarLedgers.reduce((s, l) => s + Math.max(0, l.closingBalance), 0);

  const handleReceivePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || savingPay) return;
    const amt = Number(payAmt) || 0;
    if (amt <= 0) return;
    setSavingPay(true);
    try {
      const txn = await recordEntryPayment(
        uid,
        payTarget,
        {
          amount: amt,
          paymentDate: payDate,
          paymentMode: payMode,
          referenceNumber: payRef.trim(),
          notes: payNotes,
          idempotencyKey: payKey || genId('upk'),
        },
        userEmail
      );
      const dueAfter = Math.max(0, payTarget.dueAmount - amt);
      setLastReceipt({ payment: txn, dueAfter });
      setPayTarget(null);
      setPayAmt('');
      setPayRef('');
      setPayNotes('');
      setPayKey('');
      onToast(
        dueAfter === 0
          ? lang === 'hi'
            ? 'पूरा भुगतान प्राप्त! एंट्री Active बकाया भुगतान से हटाकर Paid History में सुरक्षित रखी गई।'
            : 'Paid in full! Entry moved out of Active Dues Payment and preserved in Paid History.'
          : lang === 'hi'
          ? `पेमेंट ${formatINR(amt)} सेव हुआ। शेष बकाया: ${formatINR(dueAfter)}`
          : `Payment ${formatINR(amt)} saved. Balance due: ${formatINR(dueAfter)}`
      );
    } catch (err) {
      onToast(
        formatFirestoreErrorMessage(
          err,
          lang,
          'पेमेंट सेव नहीं हो सका (अनुमति त्रुटि)। कृपया पेज रिफ्रेश करके दोबारा लॉगिन करें।',
          'Could not save payment (permission error). Please refresh and sign in again.'
        )
      );
    } finally {
      setSavingPay(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.udhari.title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.udhari.settledNote}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-3 text-xs font-mono tabular-nums mr-1">
            <span className="text-amber-700 dark:text-amber-400 font-semibold">
              General: {formatINR(generalTotalDue)}
            </span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="text-blue-700 dark:text-blue-400 font-semibold">
              {lang === 'hi' ? 'डीलर खाता' : 'Dealer Account'}: {formatINR(bazarTotalDue)}
            </span>
          </div>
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
        <div className="flex sm:hidden w-full items-center gap-2 text-xs font-mono tabular-nums">
          <span className="text-amber-700 dark:text-amber-400 font-semibold">
            General: {formatINR(generalTotalDue)}
          </span>
          <span aria-hidden="true" className="text-slate-400">·</span>
          <span className="text-blue-700 dark:text-blue-400 font-semibold">
            {lang === 'hi' ? 'डीलर खाता' : 'Dealer Account'}: {formatINR(bazarTotalDue)}
          </span>
        </div>
      </div>

      {/* Section Switch: General vs Car Bazar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setSection('general')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              section === 'general'
                ? 'bg-white dark:bg-[#131A26] text-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.udhari.generalTab}
          </button>
          <button
            type="button"
            onClick={() => setSection('carBazar')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              section === 'carBazar'
                ? 'bg-white dark:bg-[#131A26] text-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.udhari.carBazarTab}
          </button>
        </div>

        {section === 'general' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder={lang === 'hi' ? 'नाम, फोन, गाड़ी खोजें...' : 'Search name, phone, reg...'}
                className="pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] text-xs w-52"
              />
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setViewMode('active')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  viewMode === 'active'
                    ? 'bg-white dark:bg-[#131A26] text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t.udhari.activeList}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('customers')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  viewMode === 'customers'
                    ? 'bg-white dark:bg-[#131A26] text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                {t.udhari.customerWise}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('paid')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  viewMode === 'paid'
                    ? 'bg-white dark:bg-[#131A26] text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t.udhari.paidHistory}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Last Payment Receipt Quick Share Bar */}
      {lastReceipt && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-emerald-900 dark:text-emerald-200">
            <strong>{lastReceipt.payment.transactionId}</strong> · {formatINR(lastReceipt.payment.amount)} ({lastReceipt.payment.ownerName})
          </div>
          <div className="flex items-center gap-2">
            {canExport && (
              <button
                type="button"
                onClick={() => exportPaymentReceiptPDF(lastReceipt.payment, lastReceipt.dueAfter, profile)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
              >
                {t.udhari.printReceipt}
              </button>
            )}
            <a
              href={buildWhatsAppReceiptUrl(lastReceipt.payment, lastReceipt.dueAfter, profile)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {t.udhari.receiptWhatsapp}
            </a>
            <button type="button" onClick={() => setLastReceipt(null)} className="p-1 text-emerald-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* A. General Customer Udhari */}
      {section === 'general' && viewMode === 'active' && (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
          {activeGeneralDues.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">{t.udhari.noActiveDue}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-left text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">{t.common.date}</th>
                    <th className="py-3 px-4">{lang === 'hi' ? 'गाड़ी / काम' : 'Vehicle / Work'}</th>
                    <th className="py-3 px-4">{lang === 'hi' ? 'मालिक / फोन' : 'Owner / Phone'}</th>
                    <th className="py-3 px-4 text-right">{lang === 'hi' ? 'बिल' : 'Bill'}</th>
                    <th className="py-3 px-4 text-right">{lang === 'hi' ? 'जमा' : 'Paid'}</th>
                    <th className="py-3 px-4 text-right">{lang === 'hi' ? 'बकाया' : 'Due'}</th>
                    <th className="py-3 px-4 text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {activeGeneralDues.map((e) => {
                    const cust = generalCustomers.find(
                      (c) => c.key === ((e.contactNumber || '').replace(/\D/g, '') || e.ownerName.trim().toLowerCase())
                    );
                    return (
                      <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDateDisplay(e.entryDate)}
                          <div className="font-mono text-blue-700 dark:text-blue-400">#{e.billNumber}</div>
                        </td>
                        <td className="py-3 px-4 cursor-pointer" onClick={() => onSelectEntry(e)}>
                          <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{e.registrationNumber}</div>
                          <div className="text-xs text-slate-600 dark:text-slate-400">{e.vehicleName} · {e.workDetails || 'Service'}</div>
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => cust && setSelectedCustomer(cust)}
                            className="text-left hover:underline cursor-pointer"
                          >
                            <div className="font-medium text-blue-700 dark:text-blue-400">{e.ownerName}</div>
                            <div className="text-xs font-mono text-slate-500">{e.contactNumber || '—'}</div>
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(e.billAmount)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(e.totalPaid)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-red-600 dark:text-red-400">{formatINR(e.dueAmount)}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canReceivePayment && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayTarget(e);
                                  setPayAmt(String(e.dueAmount));
                                  setPayDate(todayISO());
                                  setPayRef('');
                                  setPayKey(genId('upk'));
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                              >
                                <IndianRupee className="w-3.5 h-3.5" />
                                {lang === 'hi' ? 'जमा' : 'Pay'}
                              </button>
                            )}
                            <a
                              href={buildWhatsAppReminderUrl(
                                e.ownerName,
                                e.contactNumber,
                                e.dueAmount,
                                `गाड़ी: ${e.registrationNumber} (${e.vehicleName})\nबिल #: ${e.billNumber} (${formatDateDisplay(e.entryDate)})`,
                                profile
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                              title={t.udhari.sendReminder}
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Customer-Wise Account Grouping (5 cars under one customer!) */}
      {section === 'general' && viewMode === 'customers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {generalCustomers.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setSelectedCustomer(c)}
              className="text-left rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 hover:border-blue-500 p-5 transition-colors cursor-pointer"
            >
              <div className="font-semibold text-base text-slate-900 dark:text-slate-100">{c.ownerName}</div>
              <div className="text-xs font-mono text-slate-500 mt-0.5">
                {c.contactNumber || '—'} · {c.entries.length} {t.udhari.vehiclesCount}
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <div className="text-slate-400">{lang === 'hi' ? 'बिल' : 'Billed'}</div>
                  <div className="font-mono font-semibold tabular-nums">{formatINR(c.totalBilled)}</div>
                </div>
                <div>
                  <div className="text-slate-400">{lang === 'hi' ? 'जमा' : 'Paid'}</div>
                  <div className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(c.totalPaid)}</div>
                </div>
                <div>
                  <div className="text-slate-400">{lang === 'hi' ? 'बकाया' : 'Due'}</div>
                  <div className={`font-mono font-bold tabular-nums ${c.totalDue > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600'}`}>
                    {formatINR(c.totalDue)}
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Paid History Tab (Settled General Bills) */}
      {section === 'general' && viewMode === 'paid' && (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
          {paidGeneralHistory.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">{t.udhari.noPaidHistory}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-left text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">{t.common.date}</th>
                    <th className="py-3 px-4">{lang === 'hi' ? 'गाड़ी / काम' : 'Vehicle / Work'}</th>
                    <th className="py-3 px-4">{lang === 'hi' ? 'मालिक / फोन' : 'Owner / Phone'}</th>
                    <th className="py-3 px-4 text-right">{lang === 'hi' ? 'बिल' : 'Bill'}</th>
                    <th className="py-3 px-4 text-right">{lang === 'hi' ? 'जमा' : 'Paid'}</th>
                    <th className="py-3 px-4 text-right">{t.common.status}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {paidGeneralHistory.map((e) => (
                    <tr
                      key={e.id}
                      onClick={() => onSelectEntry(e)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateDisplay(e.entryDate)}
                        <div className="font-mono text-blue-700 dark:text-blue-400">#{e.billNumber}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{e.registrationNumber}</div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">{e.vehicleName} · {e.workDetails || 'Service'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{e.ownerName}</div>
                        <div className="text-xs font-mono text-slate-500">{e.contactNumber || '—'}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(e.billAmount)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">{formatINR(e.totalPaid)}</td>
                      <td className="py-3 px-4 text-right text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {lang === 'hi' ? 'चुकता (Paid)' : 'Settled'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* B. Car Bazar Udhari Summary */}
      {section === 'carBazar' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onOpenCarBazar}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              {lang === 'hi' ? 'पूरा डीलर खाता लेज़र खोलें' : 'Open Full Dealer Account Ledger'}
            </button>
          </div>
          {bazarLedgers.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500">
              {t.carBazar.noAccounts}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {bazarLedgers.map(({ account, entries: ents, totalBills, totalPayments, openingBalance, closingBalance }) => (
                <div
                  key={account.id}
                  className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900 dark:text-slate-100">{account.name}</h3>
                      <p className="text-xs text-slate-500">{account.ownerName} · {account.contactNumber || '—'}</p>
                    </div>
                    <span className="text-xs font-mono text-slate-400">{ents.length} cars</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>Opening: <span className="font-mono font-semibold tabular-nums">{formatINR(openingBalance)}</span></div>
                    <div>Bills: <span className="font-mono font-semibold tabular-nums">{formatINR(totalBills)}</span></div>
                    <div>Paid: <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(totalPayments)}</span></div>
                    <div>Closing: <span className="font-mono font-bold tabular-nums text-red-600 dark:text-red-400">{formatINR(closingBalance)}</span></div>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onOpenCarBazar}
                      className="flex-1 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {t.udhari.viewLedger}
                    </button>
                    {closingBalance > 0 && (
                      <a
                        href={buildWhatsAppReminderUrl(
                          account.name,
                          account.contactNumber,
                          closingBalance,
                          `कुल गाड़ियां: ${ents.length}\nकुल बिल: ${formatINR(totalBills)}\nजमा राशि: ${formatINR(totalPayments)}`,
                          profile
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Receive Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleReceivePayment}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-6 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.udhari.receivePayment}</h3>
              <button type="button" onClick={() => setPayTarget(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              <strong>{payTarget.ownerName}</strong> · {payTarget.registrationNumber} · Bill #{payTarget.billNumber}
              <div className="mt-1 font-mono text-red-600 dark:text-red-400 font-semibold">
                {t.entry.dueAmount}: {formatINR(payTarget.dueAmount)}
              </div>
            </div>
            <FormLegend lang={lang} />
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {lang === 'hi' ? 'जमा राशि (₹)' : 'Amount (₹)'}<RequiredMark />
              </label>
              <input
                type="number"
                required
                min={1}
                max={payTarget.dueAmount}
                step="any"
                value={payAmt}
                onChange={(e) => setPayAmt(e.target.value)}
                placeholder="Amount ₹"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2.5 text-sm font-mono tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.common.date}<RequiredMark />
                </label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.entry.paymentMode}
                </label>
                <select
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2.5 text-sm"
                >
                  {(['Cash', 'UPI', 'Bank', 'Card', 'Other'] as PaymentMode[]).map((m) => (
                    <option key={m} value={m}>{paymentModeLabels[m][lang]}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.entry.referenceNumber}<OptionalTag lang={lang} />
              </label>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder={t.entry.referenceNumber}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2.5 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.common.notes}<OptionalTag lang={lang} />
              </label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder={t.common.notes}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2.5 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm cursor-pointer">
                {t.common.cancel}
              </button>
              <button type="submit" disabled={savingPay} className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer">
                {savingPay ? t.common.loading : t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full Customer Account Modal (All vehicles of one customer in one view!) */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-2xl max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 sm:p-6 pb-safe sm:pb-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 break-words">{selectedCustomer.ownerName}</h3>
                <p className="text-xs text-slate-500 font-mono break-words">
                  {selectedCustomer.contactNumber || '—'} · {selectedCustomer.address || ''} · {selectedCustomer.entries.length} {t.udhari.vehiclesCount}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedCustomer(null)} className="p-1.5 text-slate-400 cursor-pointer shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:gap-3 text-center">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-3">
                <div className="text-xs text-slate-500">{lang === 'hi' ? 'कुल बिल' : 'Total Billed'}</div>
                <div className="font-mono font-bold tabular-nums">{formatINR(selectedCustomer.totalBilled)}</div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3">
                <div className="text-xs text-emerald-700 dark:text-emerald-400">{lang === 'hi' ? 'कुल जमा' : 'Total Paid'}</div>
                <div className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(selectedCustomer.totalPaid)}</div>
              </div>
              <div className="rounded-xl bg-red-50 dark:bg-red-950/30 p-3">
                <div className="text-xs text-red-700 dark:text-red-400">{lang === 'hi' ? 'कुल बकाया' : 'Total Due'}</div>
                <div className="font-mono font-bold tabular-nums text-red-600 dark:text-red-400">{formatINR(selectedCustomer.totalDue)}</div>
              </div>
            </div>
            {selectedCustomer.totalDue > 0 && (
              <a
                href={buildWhatsAppReminderUrl(
                  selectedCustomer.ownerName,
                  selectedCustomer.contactNumber,
                  selectedCustomer.totalDue,
                  `कुल ${selectedCustomer.entries.length} गाड़ियों का हिसाब`,
                  profile
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
              >
                <MessageCircle className="w-4 h-4" />
                {t.udhari.sendReminder}
              </a>
            )}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {selectedCustomer.entries
                .sort((a, b) => b.entryDate.localeCompare(a.entryDate))
                .map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(null);
                      onSelectEntry(e);
                    }}
                    className="w-full p-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                        #{e.billNumber} · {e.registrationNumber} · {e.vehicleName}
                      </div>
                      <div className="text-xs text-slate-500">{formatDateDisplay(e.entryDate)} · {e.workDetails || 'Service'}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums text-xs">
                      <div>{formatINR(e.billAmount)}</div>
                      <div className={e.dueAmount > 0 ? 'text-red-600 font-bold' : 'text-emerald-600 font-semibold'}>
                        Due: {formatINR(e.dueAmount)}
                      </div>
                    </div>
                  </button>
                ))}
            </div>
            {(() => {
              const entryIds = new Set(selectedCustomer.entries.map((e) => e.id));
              const custPayments = payments
                .filter((p) => !p.isReversed && entryIds.has(p.entryId))
                .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
              if (custPayments.length === 0) return null;
              return (
                <div className="space-y-2 pt-2">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t.entry.paymentHistory}</h4>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {custPayments.map((p) => (
                      <div key={p.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{formatINR(p.amount)}</span>
                          <span className="text-slate-500 ml-2">
                            {formatDateDisplay(p.paymentDate)} · {p.paymentMode} · #{p.billNumber}
                            {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ''}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400">{p.transactionId}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
