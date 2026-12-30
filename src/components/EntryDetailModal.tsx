import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  ExternalLink,
  FileDown,
  Maximize2,
  MessageCircle,
  PackagePlus,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  EditHistory,
  GarageProfile,
  Language,
  LineItem,
  PartCategory,
  PaymentMode,
  PaymentTransaction,
  PhotoAttachment,
  UserPermissions,
  VehicleEntry,
} from '../types/garage';
import { formatDateDisplay, formatINR, getStrings, paymentModeLabels, statusLabels, todayISO } from '../lib/i18n';
import {
  buildWhatsAppBillUrl,
  buildWhatsAppReceiptUrl,
  exportBillPDF,
  exportPaymentReceiptPDF,
} from '../lib/exportService';
import {
  appendPartsToEntry,
  genId,
  recordEntryPayment,
  reversePayment,
  softDeleteEntry,
  sumAdvancePayments,
} from '../lib/garageStore';
import { getAccessFlags, maskEntryForRole } from '../lib/permissions';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { ConfirmModal } from './ConfirmModal';
import { FormLegend, OptionalTag, RequiredMark } from './FormFieldHelpers';

interface EntryDetailModalProps {
  entry: VehicleEntry | null;
  payments: PaymentTransaction[];
  editHistory: EditHistory[];
  profile: GarageProfile;
  lang: Language;
  uid: string;
  userEmail: string;
  currentUserUid?: string;
  currentUserName?: string;
  currentUserRole?: string;
  perms?: UserPermissions;
  isAdmin?: boolean;
  serverToday?: string;
  openAddPartsInitially?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canAddParts?: boolean;
  canReceivePayment?: boolean;
  canReversePayment?: boolean;
  canExport?: boolean;
  canViewAuditLogs?: boolean;
  onRequestAdminUnlock?: () => void;
  onClose: () => void;
  onEdit: (entry: VehicleEntry) => void;
  onToast: (msg: string) => void;
}

export const EntryDetailModal: React.FC<EntryDetailModalProps> = ({
  entry,
  payments,
  editHistory,
  profile,
  lang,
  uid,
  userEmail,
  currentUserUid,
  currentUserName,
  currentUserRole,
  perms,
  isAdmin = true,
  serverToday,
  openAddPartsInitially = false,
  canEdit = true,
  canDelete = true,
  canAddParts,
  canReceivePayment = true,
  canReversePayment,
  canExport = true,
  canViewAuditLogs,
  onRequestAdminUnlock,
  onClose,
  onEdit,
  onToast,
}) => {
  const allowReverse = canReversePayment ?? canDelete;
  const flags = perms ? getAccessFlags(perms) : null;
  const allowAddParts = canAddParts ?? (canEdit || Boolean(flags?.canAddParts));
  const allowPrintShare = isAdmin || (canExport && (flags ? flags.canPrintShareBill : true));
  const allowAuditLogs = canViewAuditLogs ?? (isAdmin || Boolean(flags?.canViewAuditLogs));
  const t = getStrings(lang);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [payMode, setPayMode] = useState<PaymentMode>('Cash');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payKey, setPayKey] = useState(() => genId('pk'));
  const [savingPay, setSavingPay] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<PaymentTransaction | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoAttachment | null>(null);
  const [showAddParts, setShowAddParts] = useState(false);
  const [draftParts, setDraftParts] = useState<LineItem[]>([]);
  const [savingParts, setSavingParts] = useState(false);

  useEffect(() => {
    setPayKey(genId('pk'));
    setSavingParts(false);
    if (entry && openAddPartsInitially && allowAddParts) {
      setDraftParts([
        {
          id: genId('li'),
          description: '',
          category: 'Part',
          qty: 1,
          rate: 0,
          amount: 0,
          hsnSac: entry.billType === 'GST' ? entry.hsnSac || '' : '',
        },
      ]);
      setShowAddParts(true);
    } else {
      setShowAddParts(false);
      setDraftParts([]);
    }
  }, [entry?.id, openAddPartsInitially, allowAddParts]);

  if (!entry) return null;

  const masked = perms
    ? maskEntryForRole(entry, perms, { isAdmin, serverToday })
    : { entry, showBill: true, showPaid: true, showDue: true, isDateRestricted: false };
  const displayEntry = masked.entry;
  const { showBill, showPaid, showDue, isDateRestricted } = masked;

  const isGst = displayEntry.billType === 'GST';
  const entryAdvances = showPaid && Array.isArray(displayEntry.advancePayments) ? displayEntry.advancePayments : [];
  const advanceTotal = showPaid ? sumAdvancePayments(entryAdvances) || Number(displayEntry.advanceTotal) || 0 : 0;
  const finalPaidDisplay = showPaid
    ? displayEntry.finalPaidAmount !== undefined
      ? Number(displayEntry.finalPaidAmount) || 0
      : Math.max(0, (Number(displayEntry.totalPaid) || 0) - advanceTotal)
    : 0;
  const totalReceivedDisplay = Math.round((advanceTotal + finalPaidDisplay) * 100) / 100;
  const excessCredit =
    showBill && showPaid
      ? Math.max(0, Math.round((totalReceivedDisplay - (Number(displayEntry.billAmount) || 0)) * 100) / 100)
      : 0;
  const entryPayments = payments
    .filter((p) => p.entryId === entry.id)
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.createdAt.localeCompare(a.createdAt));

  const entryLogs = editHistory
    .filter((h) => h.entityId === entry.id || (h.billNumber === entry.billNumber && entry.billNumber > 0))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPay) return;
    const amt = Number(payAmount) || 0;
    if (amt <= 0) return;
    setSavingPay(true);
    try {
      const txn = await recordEntryPayment(
        uid,
        entry,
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
      setPayKey(genId('pk'));
      onToast(
        lang === 'hi'
          ? `पेमेंट ${txn.transactionId} (${formatINR(amt)}) सेव हो गया!`
          : `Payment ${txn.transactionId} (${formatINR(amt)}) saved!`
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

  const handleDownloadPhoto = (ph: PhotoAttachment) => {
    const link = document.createElement('a');
    link.href = ph.thumbDataUrl;
    link.download = `${entry.registrationNumber}_${ph.kind}_${ph.id}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDelete = async () => {
    await softDeleteEntry(uid, entry, userEmail);
    setShowDeleteConfirm(false);
    onToast(lang === 'hi' ? 'एंट्री रीसायकल बिन में भेज दी गई।' : 'Entry moved to Recycle Bin.');
    onClose();
  };

  const handleReverse = async () => {
    if (!reverseTarget) return;
    await reversePayment(uid, reverseTarget, reverseReason || 'Correction', entry, userEmail);
    setReverseTarget(null);
    setReverseReason('');
    onToast(lang === 'hi' ? 'पेमेंट रिवर्स कर दिया गया।' : 'Payment reversed.');
  };

  const MAX_LINE_ITEMS = 30;
  const existingItems = Array.isArray(entry.lineItems) ? entry.lineItems : [];
  const remainingItemSlots = Math.max(0, MAX_LINE_ITEMS - existingItems.length);

  const makeBlankPartRow = (): LineItem => ({
    id: genId('li'),
    description: '',
    category: 'Part',
    qty: 1,
    rate: 0,
    amount: 0,
    hsnSac: isGst ? entry.hsnSac || '' : '',
  });

  const handleToggleAddParts = () => {
    if (!allowAddParts) {
      onToast(
        lang === 'hi'
          ? 'पार्ट्स जोड़ने की अनुमति नहीं है। Admin से संपर्क करें।'
          : 'You do not have permission to add parts.'
      );
      onRequestAdminUnlock?.();
      return;
    }
    if (!showAddParts) {
      if (remainingItemSlots <= 0) {
        onToast(
          lang === 'hi'
            ? `एक बिल में अधिकतम ${MAX_LINE_ITEMS} आइटम ही जोड़े जा सकते हैं।`
            : `Maximum ${MAX_LINE_ITEMS} items allowed per bill.`
        );
        return;
      }
      setDraftParts((prev) => (prev.length > 0 ? prev : [makeBlankPartRow()]));
      setShowAddParts(true);
    } else {
      setShowAddParts(false);
      setDraftParts([]);
    }
  };

  const updateDraftPart = (id: string, patch: Partial<LineItem>) => {
    setDraftParts((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const merged = { ...row, ...patch };
        const qty = Math.max(0, Number(merged.qty) || 0);
        const rate = Math.max(0, Number(merged.rate) || 0);
        return {
          ...merged,
          qty,
          rate,
          amount: Math.round(qty * rate * 100) / 100,
        };
      })
    );
  };

  const handleAddDraftRow = () => {
    if (existingItems.length + draftParts.length >= MAX_LINE_ITEMS) {
      onToast(
        lang === 'hi'
          ? `अधिकतम ${MAX_LINE_ITEMS} आइटम की सीमा पूरी हो गई है।`
          : `Maximum limit of ${MAX_LINE_ITEMS} items reached.`
      );
      return;
    }
    setDraftParts((prev) => [...prev, makeBlankPartRow()]);
  };

  const draftNewPartsSum = Math.round(
    draftParts.reduce((s, r) => s + (r.category !== 'Labour' ? Math.max(0, Number(r.amount) || 0) : 0), 0) * 100
  ) / 100;
  const draftNewLabourSum = Math.round(
    draftParts.reduce((s, r) => s + (r.category === 'Labour' ? Math.max(0, Number(r.amount) || 0) : 0), 0) * 100
  ) / 100;
  const draftSubtotal = Math.round((draftNewPartsSum + draftNewLabourSum) * 100) / 100;
  const draftGstAmount = isGst
    ? Math.round(((draftSubtotal * Math.max(0, Math.min(100, Number(entry.gstRate) || 0))) / 100) * 100) / 100
    : 0;

  const handleSaveParts = async () => {
    if (savingParts) return;
    if (!allowAddParts) {
      onToast(
        lang === 'hi'
          ? 'पार्ट्स जोड़ने की अनुमति नहीं है। Admin से संपर्क करें।'
          : 'You do not have permission to add parts.'
      );
      onRequestAdminUnlock?.();
      return;
    }
    const validRows = draftParts.filter((r) => r.description.trim().length > 0 || (Number(r.amount) || 0) > 0);
    if (validRows.length === 0) {
      onToast(
        lang === 'hi'
          ? 'कृपया कम से कम एक पार्ट का नाम या राशि दर्ज करें।'
          : 'Please enter at least one part name or amount.'
      );
      return;
    }
    if (existingItems.length + validRows.length > MAX_LINE_ITEMS) {
      onToast(
        lang === 'hi'
          ? `एक बिल में अधिकतम ${MAX_LINE_ITEMS} आइटम ही हो सकते हैं।`
          : `Maximum ${MAX_LINE_ITEMS} items allowed per bill.`
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const staffUid = currentUserUid || uid;
    const staffName = (currentUserName || userEmail.split('@')[0] || 'User').trim().slice(0, 80);
    const staffRole = (currentUserRole || '').trim().slice(0, 32);

    const newItems: LineItem[] = validRows.map((r) => {
      const qty = Math.max(0, Number(r.qty) || 0);
      const rate = Math.max(0, Number(r.rate) || 0);
      const amount = Math.round(qty * rate * 100) / 100;
      return {
        id: r.id || genId('li'),
        description: r.description.trim() || (r.category === 'Labour' ? 'Labour' : r.category),
        category: r.category,
        qty,
        rate,
        amount,
        ...(isGst && r.hsnSac?.trim() ? { hsnSac: r.hsnSac.trim() } : {}),
        addedByUid: staffUid,
        addedByName: staffName,
        ...(staffRole ? { addedByRole: staffRole } : {}),
        addedAt: nowIso,
      };
    });

    setSavingParts(true);
    try {
      await appendPartsToEntry(uid, entry.id, newItems, userEmail);
      setShowAddParts(false);
      setDraftParts([]);
      onToast(lang === 'hi' ? 'पार्ट्स सफलतापूर्वक सेव हो गए!' : 'Parts saved successfully');
    } catch (err) {
      onToast(
        formatFirestoreErrorMessage(
          err,
          lang,
          'पार्ट्स सेव नहीं हो सके (अनुमति त्रुटि)। कृपया दोबारा प्रयास करें।',
          'Could not save parts (permission error). Please try again.'
        )
      );
    } finally {
      setSavingParts(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 pb-safe sm:pb-0 print-surface">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white dark:bg-[#131A26] px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 no-print">
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 font-mono break-words">
              Bill #{entry.billNumber} · {entry.registrationNumber}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {entry.vehicleName} · {formatDateDisplay(entry.entryDate)} · {statusLabels[entry.status][lang]}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Quick Actions 3x2 Uniform Grid */}
          <div className="grid grid-cols-3 gap-2 no-print">
            {/* Row 1, Col 1: Download PDF */}
            <button
              type="button"
              disabled={!allowPrintShare}
              onClick={() => allowPrintShare && exportBillPDF(displayEntry, entryPayments, profile)}
              className="w-full h-11 px-1.5 sm:px-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-slate-200 disabled:dark:bg-slate-800 disabled:text-slate-400 disabled:cursor-not-allowed text-white text-[10.5px] sm:text-xs font-semibold leading-[1.15] inline-flex items-center justify-center gap-1 sm:gap-1.5 text-center transition-colors cursor-pointer min-w-0"
            >
              <FileDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="line-clamp-2">{lang === 'hi' ? 'PDF बिल डाउनलोड' : 'Download PDF'}</span>
            </button>

            {/* Row 1, Col 2: Print */}
            <button
              type="button"
              disabled={!allowPrintShare}
              onClick={() => allowPrintShare && window.print()}
              className="w-full h-11 px-1.5 sm:px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed text-[10.5px] sm:text-xs font-semibold leading-[1.15] inline-flex items-center justify-center gap-1 sm:gap-1.5 text-center transition-colors cursor-pointer min-w-0"
            >
              <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="line-clamp-2">{lang === 'hi' ? 'प्रिंट करें' : 'Print'}</span>
            </button>

            {/* Row 1, Col 3: + Parts */}
            <button
              type="button"
              onClick={handleToggleAddParts}
              aria-expanded={showAddParts}
              className={`w-full h-11 px-1.5 sm:px-2.5 rounded-lg border text-[10.5px] sm:text-xs font-semibold leading-[1.15] inline-flex items-center justify-center gap-1 sm:gap-1.5 text-center transition-colors cursor-pointer min-w-0 ${
                !allowAddParts
                  ? 'border-slate-200 dark:border-slate-800 text-slate-400 opacity-75'
                  : showAddParts
                  ? 'border-cyan-600 bg-cyan-600 text-white hover:bg-cyan-700'
                  : 'border-cyan-600/60 dark:border-cyan-500/60 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-900/50'
              }`}
            >
              <PackagePlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="whitespace-nowrap">{lang === 'hi' ? '+ पार्ट्स' : '+ Parts'}</span>
            </button>

            {/* Row 2, Col 1: Send WhatsApp Bill */}
            {allowPrintShare ? (
              <a
                href={buildWhatsAppBillUrl(displayEntry, profile)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-11 px-1.5 sm:px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] sm:text-xs font-semibold leading-[1.15] inline-flex items-center justify-center gap-1 sm:gap-1.5 text-center transition-colors min-w-0"
              >
                <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="line-clamp-2">{lang === 'hi' ? 'WhatsApp बिल भेजें' : 'Send WhatsApp Bill'}</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="w-full h-11 px-1.5 sm:px-2.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-400 text-[10.5px] sm:text-xs font-semibold leading-[1.15] inline-flex items-center justify-center gap-1 sm:gap-1.5 text-center cursor-not-allowed min-w-0"
              >
                <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="line-clamp-2">{lang === 'hi' ? 'WhatsApp बिल भेजें' : 'Send WhatsApp Bill'}</span>
              </button>
            )}

            {/* Row 2, Col 2: Edit */}
            <button
              type="button"
              onClick={() => {
                if (!canEdit) {
                  onToast(t.entry.adminOnlyNote);
                  onRequestAdminUnlock?.();
                  return;
                }
                onClose();
                onEdit(entry);
              }}
              className={`w-full h-11 px-1.5 sm:px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-transparent text-[10.5px] sm:text-xs font-semibold leading-[1.15] inline-flex items-center justify-center gap-1 sm:gap-1.5 text-center transition-colors cursor-pointer min-w-0 ${
                canEdit ? 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800' : 'text-slate-400 opacity-75'
              }`}
            >
              <Pencil className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="whitespace-nowrap">{t.common.edit}</span>
            </button>

            {/* Row 2, Col 3: Delete */}
            <button
              type="button"
              onClick={() => {
                if (!canDelete) {
                  onToast(t.entry.adminOnlyNote);
                  onRequestAdminUnlock?.();
                  return;
                }
                setShowDeleteConfirm(true);
              }}
              className={`w-full h-11 px-1.5 sm:px-2.5 rounded-lg border text-[10.5px] sm:text-xs font-semibold leading-[1.15] inline-flex items-center justify-center gap-1 sm:gap-1.5 text-center transition-colors cursor-pointer min-w-0 ${
                canDelete
                  ? 'border-red-200 dark:border-red-900 bg-white dark:bg-transparent text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50'
                  : 'border-slate-200 dark:border-slate-800 text-slate-400 opacity-75'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="whitespace-nowrap">{t.common.delete}</span>
            </button>
          </div>

          {/* Inline "+ Add Parts" Quick Panel */}
          {showAddParts && (
            <div className="rounded-xl bg-cyan-50/40 dark:bg-slate-900/60 border border-cyan-200 dark:border-cyan-900/60 p-3.5 sm:p-4 space-y-3 no-print">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-cyan-800 dark:text-cyan-300">
                  <PackagePlus className="w-4 h-4 shrink-0" />
                  <span>{lang === 'hi' ? 'नए पार्ट्स जोड़ें' : 'Add Parts'}</span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {existingItems.length + draftParts.length}/{MAX_LINE_ITEMS}
                </span>
              </div>

              <div className="space-y-2.5">
                {draftParts.map((it) => (
                  <div
                    key={it.id}
                    className="grid grid-cols-12 gap-2 items-center rounded-lg bg-white/80 dark:bg-[#131A26]/80 border border-slate-200/80 dark:border-slate-800 p-2 sm:p-2.5"
                  >
                    <input
                      type="text"
                      value={it.description}
                      onChange={(e) => updateDraftPart(it.id, { description: e.target.value })}
                      placeholder={lang === 'hi' ? 'पार्ट का नाम / विवरण' : 'Part name / description'}
                      className="col-span-12 sm:col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <select
                      value={it.category}
                      onChange={(e) => updateDraftPart(it.id, { category: e.target.value as PartCategory })}
                      className="col-span-4 sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-2 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="Part">Part</option>
                      <option value="Oil">Oil</option>
                      <option value="Labour">Labour</option>
                      <option value="Other">Other</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={it.qty === 0 ? '' : it.qty}
                      onChange={(e) => updateDraftPart(it.id, { qty: e.target.value === '' ? 0 : Number(e.target.value) })}
                      placeholder="Qty"
                      className="col-span-3 sm:col-span-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-2 py-2 text-xs font-mono text-right text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={it.rate === 0 ? '' : it.rate}
                      onChange={(e) => updateDraftPart(it.id, { rate: e.target.value === '' ? 0 : Number(e.target.value) })}
                      placeholder={lang === 'hi' ? 'दर ₹' : 'Rate ₹'}
                      className="col-span-4 sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-2 py-2 text-xs font-mono text-right text-slate-900 dark:text-slate-100"
                    />
                    <div className="col-span-1 sm:col-span-3 flex items-center justify-end gap-1.5">
                      <span className="hidden sm:inline font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                        {formatINR(it.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftParts((prev) =>
                            prev.length <= 1 ? [makeBlankPartRow()] : prev.filter((x) => x.id !== it.id)
                          )
                        }
                        className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                        aria-label={t.common.delete}
                        title={t.common.delete}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {isGst && (
                      <div className="col-span-12 flex items-center justify-between gap-2 pt-0.5">
                        <input
                          type="text"
                          value={it.hsnSac || ''}
                          onChange={(e) => updateDraftPart(it.id, { hsnSac: e.target.value })}
                          placeholder="HSN/SAC (Optional)"
                          className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-2.5 py-1.5 text-[11px] font-mono text-slate-900 dark:text-slate-100"
                        />
                        <span className="sm:hidden font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                          {lang === 'hi' ? 'राशि:' : 'Amt:'} {formatINR(it.amount)}
                        </span>
                      </div>
                    )}
                    {!isGst && (
                      <div className="col-span-12 sm:hidden flex justify-end text-[11px] font-mono font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                        {lang === 'hi' ? 'राशि:' : 'Amt:'} {formatINR(it.amount)}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-cyan-200/70 dark:border-cyan-900/50">
                <button
                  type="button"
                  onClick={handleAddDraftRow}
                  disabled={existingItems.length + draftParts.length >= MAX_LINE_ITEMS}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-cyan-600/60 dark:border-cyan-500/50 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100/60 dark:hover:bg-cyan-900/40 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {lang === 'hi' ? 'एक और पार्ट जोड़ें' : 'Add Another Part'}
                </button>
                <div className="text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-200">
                  <span>
                    {lang === 'hi' ? 'नए आइटम कुल:' : 'Added:'}{' '}
                    <strong>{formatINR(draftSubtotal)}</strong>
                  </span>
                  {isGst && draftGstAmount > 0 && (
                    <span className="ml-2 text-[11px] text-blue-700 dark:text-blue-400">
                      (+GST {entry.gstRate || 0}%: {formatINR(draftGstAmount)})
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingParts}
                  onClick={() => {
                    setShowAddParts(false);
                    setDraftParts([]);
                  }}
                  className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={savingParts}
                  onClick={handleSaveParts}
                  className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  {savingParts ? t.common.loading : lang === 'hi' ? 'पार्ट्स सेव करें' : 'Save Parts'}
                </button>
              </div>
            </div>
          )}

          {/* Bill Summary Numbers — Strictly Omitted When Masked */}
          {(showBill || showPaid || showDue) ? (
            <div className="space-y-2.5">
              <div className={`grid grid-cols-2 ${advanceTotal > 0 && showPaid ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-3`}>
                {showBill && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">{t.entry.billAmount}</div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatINR(displayEntry.billAmount)}
                    </div>
                  </div>
                )}
                {showPaid && advanceTotal > 0 && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-3.5">
                    <div className="text-xs text-amber-800 dark:text-amber-300">
                      {lang === 'hi' ? 'एडवांस जमा' : 'Advance Received'}
                    </div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
                      {formatINR(advanceTotal)}
                    </div>
                  </div>
                )}
                {showPaid && (
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-3.5">
                    <div className="text-xs text-emerald-700 dark:text-emerald-400">
                      {advanceTotal > 0
                        ? lang === 'hi'
                          ? 'फाइनल / अन्य जमा'
                          : 'Final Paid'
                        : t.entry.jamaAmount}
                    </div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatINR(advanceTotal > 0 ? finalPaidDisplay : displayEntry.totalPaid)}
                    </div>
                  </div>
                )}
                {showDue && (
                  <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 p-3.5">
                    <div className="text-xs text-red-700 dark:text-red-400">{t.entry.dueAmount}</div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
                      {formatINR(displayEntry.dueAmount)}
                    </div>
                  </div>
                )}
              </div>
              {excessCredit > 0 && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 text-xs font-medium text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                  <span>
                    {lang === 'hi'
                      ? 'कुल प्राप्त राशि बिल राशि से अधिक है (एडवांस क्रेडिट / अतिरिक्त)'
                      : 'Total received exceeds bill amount (Advance Credit / Excess)'}
                  </span>
                  <span className="font-mono font-bold tabular-nums">{formatINR(excessCredit)}</span>
                </div>
              )}
            </div>
          ) : isDateRestricted ? (
            <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              {lang === 'hi'
                ? 'आपके खाते में केवल आज की एंट्री की राशि देखने की अनुमति है।'
                : "Your account can only view financial amounts for today's entries."}
            </div>
          ) : null}

          {/* Printable Garage Header & Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm border-t border-b border-slate-200 dark:border-slate-800 py-4">
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {lang === 'hi' ? 'ग्राहक जानकारी' : 'Customer Info'}
                {isGst ? ` · ${t.entry.gstBill}` : ''}
              </div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">{entry.ownerName}</div>
              <div className="text-slate-600 dark:text-slate-400 font-mono text-xs">
                {entry.contactNumber || '—'}
                {entry.alternateContactNumber ? ` / ${entry.alternateContactNumber}` : ''}
              </div>
              <div className="text-slate-600 dark:text-slate-400">{entry.address || '—'}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {entry.customerType === 'CarBazar'
                  ? `${lang === 'hi' ? 'डीलर खाता' : 'Dealer Account'}: ${entry.carBazarName}`
                  : 'General Customer'}
              </div>
              {isGst && (
                <div className="text-xs text-slate-600 dark:text-slate-400 font-mono">
                  {entry.customerGstin ? `GSTIN: ${entry.customerGstin}` : 'GSTIN: —'}
                  {entry.hsnSac ? ` · HSN/SAC: ${entry.hsnSac}` : ''}
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{lang === 'hi' ? 'गाड़ी जानकारी' : 'Vehicle Info'}</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {entry.vehicleCompany ? `${entry.vehicleCompany} ` : ''}{entry.vehicleName}
              </div>
              <div className="font-mono text-xs text-slate-600 dark:text-slate-400">
                {entry.registrationNumber} · {entry.meterReading || 0} KM
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                {entry.mechanicName ? `Mechanic: ${entry.mechanicName} · ` : ''}
                {entry.deliveryDate ? `Delivery: ${formatDateDisplay(entry.deliveryDate)}` : ''}
              </div>
              <div className="text-slate-700 dark:text-slate-300">{entry.workDetails || '—'}</div>
              {entry.remarks && <div className="text-xs text-slate-500 dark:text-slate-400">{entry.remarks}</div>}
              {(entry.createdByEmail || entry.updatedByEmail) && (
                <div className="text-[11px] text-slate-400">
                  {entry.createdByEmail ? `By: ${entry.createdByEmail}` : ''}
                  {entry.updatedByEmail && entry.updatedByEmail !== entry.createdByEmail ? ` · Updated: ${entry.updatedByEmail}` : ''}
                </div>
              )}
            </div>
          </div>

          {/* Billing / GST Breakdown — Strictly Hidden When Bill Amount is Masked */}
          {showBill && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span>Parts: {formatINR(displayEntry.partsTotal)}</span>
              <span>Labour: {formatINR(displayEntry.labourTotal)}</span>
              {(displayEntry.otherCharges || 0) > 0 && <span>Other: {formatINR(displayEntry.otherCharges || 0)}</span>}
              {displayEntry.discount > 0 && <span>Disc: -{formatINR(displayEntry.discount)}</span>}
              {isGst && (
                <>
                  <span>Taxable: {formatINR(displayEntry.taxableAmount || 0)}</span>
                  {displayEntry.gstMode === 'IGST' ? (
                    <span>IGST ({displayEntry.gstRate || 0}%): {formatINR(displayEntry.igst || 0)}</span>
                  ) : (
                    <>
                      <span>CGST: {formatINR(displayEntry.cgst || 0)}</span>
                      <span>SGST: {formatINR(displayEntry.sgst || 0)}</span>
                    </>
                  )}
                  <span className="font-semibold text-blue-700 dark:text-blue-400">Total GST: {formatINR(displayEntry.totalGst || 0)}</span>
                </>
              )}
            </div>
          )}

          {/* Line Items */}
          {displayEntry.lineItems && displayEntry.lineItems.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">{t.entry.partsLabour}</h3>
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-xs min-w-[420px]">
                  <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500">
                    <tr>
                      <th className="py-2 px-3 text-left">{lang === 'hi' ? 'विवरण' : 'Item'}</th>
                      <th className="py-2 px-3 text-left">{lang === 'hi' ? 'श्रेणी' : 'Type'}</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      {showBill && <th className="py-2 px-3 text-right">{lang === 'hi' ? 'दर' : 'Rate'}</th>}
                      {showBill && <th className="py-2 px-3 text-right">{lang === 'hi' ? 'राशि' : 'Amount'}</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {displayEntry.lineItems.map((it) => (
                      <tr key={it.id}>
                        <td className="py-2 px-3 text-slate-900 dark:text-slate-100">
                          <div>
                            {it.description}
                            {it.barcode ? <span className="ml-2 font-mono text-[10px] text-slate-400">{it.barcode}</span> : null}
                          </div>
                          {it.addedByName && (
                            <div className="no-print mt-0.5 text-[10px] font-medium text-slate-400 dark:text-slate-500">
                              {lang === 'hi' ? `जोड़ा: ${it.addedByName}` : `Added by: ${it.addedByName}`}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-500">{it.category}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{it.qty}</td>
                        {showBill && <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(it.rate)}</td>}
                        {showBill && <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">{formatINR(it.amount)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Photos */}
          {entry.photos && entry.photos.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">{t.entry.photos}</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {entry.photos.map((ph) => (
                  <div key={ph.id} className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setLightboxPhoto(ph)}
                      className="relative block w-full group cursor-pointer"
                      title={t.entry.fullscreenPhoto}
                    >
                      <img
                        src={ph.thumbDataUrl}
                        alt={ph.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-24 object-cover"
                      />
                      <span className="absolute bottom-1 right-1 p-1 rounded bg-black/60 text-white opacity-90">
                        <Maximize2 className="w-3 h-3" />
                      </span>
                    </button>
                    <div className="px-2 py-1.5 flex items-center justify-between gap-1 text-[11px]">
                      <span className="truncate text-slate-600 dark:text-slate-400">
                        {ph.kind === 'bill' ? 'Bill' : 'Vehicle'}
                        {ph.compressedSizeKB ? ` · ${ph.compressedSizeKB}KB` : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDownloadPhoto(ph)}
                          className="text-slate-600 dark:text-slate-300 hover:text-blue-700 cursor-pointer"
                          title={t.common.download}
                        >
                          <Download className="w-3 h-3" />
                        </button>
                        {ph.driveViewUrl && (
                          <a href={ph.driveViewUrl} target="_blank" rel="noopener noreferrer" className="text-blue-700 dark:text-blue-400 flex items-center gap-0.5">
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Advance Payments Breakdown */}
          {entryAdvances.length > 0 && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'hi' ? 'एडवांस पेमेंट विवरण' : 'Advance Payments'}
                </h3>
                <span className="text-xs font-mono font-bold tabular-nums text-amber-700 dark:text-amber-300">
                  {lang === 'hi' ? 'कुल एडवांस' : 'Total Advance'}: {formatINR(advanceTotal)}
                </span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-amber-200 dark:border-amber-900/60 rounded-xl overflow-hidden bg-amber-50/30 dark:bg-amber-950/10">
                {entryAdvances.map((adv) => (
                  <div key={adv.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatDateDisplay(adv.date)} · {paymentModeLabels[adv.paymentMode]?.[lang] || adv.paymentMode}
                      </div>
                      {(adv.referenceNumber || adv.notes) && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {adv.referenceNumber ? `Ref: ${adv.referenceNumber}` : ''}
                          {adv.referenceNumber && adv.notes ? ' · ' : ''}
                          {adv.notes || ''}
                        </div>
                      )}
                    </div>
                    <div className="font-mono font-bold tabular-nums text-amber-800 dark:text-amber-300 shrink-0">
                      {formatINR(adv.amount)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Add Payment Form (if Due > 0 and allowed and unmasked) */}
          {showDue && displayEntry.dueAmount > 0 && canReceivePayment && (
            <form onSubmit={handleAddPayment} className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 p-4 space-y-3 no-print">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.entry.addPayment}</h3>
                  <FormLegend lang={lang} className="mt-0.5" />
                </div>
                <button
                  type="button"
                  onClick={() => setPayAmount(String(entry.dueAmount))}
                  className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {lang === 'hi' ? `पूरा बकाया भरें (${formatINR(entry.dueAmount)})` : `Fill full due (${formatINR(entry.dueAmount)})`}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'hi' ? 'जमा राशि ₹' : 'Amount ₹'}<RequiredMark />
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={entry.dueAmount}
                    step="any"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder={lang === 'hi' ? 'जमा राशि ₹' : 'Amount ₹'}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t.common.date}<RequiredMark />
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t.entry.paymentMode}
                  </label>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2 text-sm"
                  >
                    {(['Cash', 'UPI', 'Bank', 'Card', 'Other'] as PaymentMode[]).map((m) => (
                      <option key={m} value={m}>{paymentModeLabels[m][lang]}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t.entry.referenceNumber}<OptionalTag lang={lang} />
                  </label>
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder={t.entry.referenceNumber}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'hi' ? 'पेमेंट नोट्स' : 'Payment notes'}<OptionalTag lang={lang} />
                  </label>
                  <input
                    type="text"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder={lang === 'hi' ? 'पेमेंट नोट्स' : 'Payment notes'}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingPay}
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  {savingPay ? t.common.loading : t.entry.addPayment}
                </button>
              </div>
            </form>
          )}

          {/* Payment History — Strictly Gated by Paid Visibility */}
          {showPaid && (
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">{t.entry.paymentHistory}</h3>
              {entryPayments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">{lang === 'hi' ? 'अभी कोई पेमेंट दर्ज नहीं है।' : 'No payments recorded yet.'}</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {entryPayments.map((p) => (
                    <div key={p.id} className={`p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${p.isReversed ? 'opacity-50 line-through bg-slate-50 dark:bg-slate-900' : ''}`}>
                      <div>
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatINR(p.amount)} · {p.transactionId}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {formatDateDisplay(p.paymentDate)} · {paymentModeLabels[p.paymentMode][lang]}
                          {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ''}
                          {p.receivedByEmail ? ` · ${p.receivedByEmail}` : ''}
                          {p.notes ? ` · ${p.notes}` : ''}
                        </div>
                      </div>
                      {!p.isReversed && (
                        <div className="flex items-center gap-1.5 no-print">
                          {allowPrintShare && (
                            <button
                              type="button"
                              onClick={() => exportPaymentReceiptPDF(p, displayEntry.dueAmount, profile)}
                              className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Receipt PDF"
                            >
                              PDF
                            </button>
                          )}
                          {allowPrintShare && (
                            <a
                              href={buildWhatsAppReceiptUrl(p, displayEntry.dueAmount, profile)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              WhatsApp
                            </a>
                          )}
                          {allowReverse && (
                            <button
                              type="button"
                              onClick={() => setReverseTarget(p)}
                              className="p-1.5 rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                              title={t.common.reverse}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Edit History Audit Trail — Strictly Gated by Admin / canViewAuditLogs */}
          {allowAuditLogs && (
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                <Clock className="w-4 h-4 text-slate-400" />
                {t.entry.editHistory}
              </h3>
              {entryLogs.length === 0 ? (
                <p className="text-xs text-slate-500">—</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {entryLogs.slice(0, 12).map((h) => (
                    <div key={h.id} className="rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 px-3 py-2">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{h.summary}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {new Date(h.createdAt).toLocaleString('en-IN')} · {h.editedByEmail || userEmail}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={showDeleteConfirm}
        danger
        title={lang === 'hi' ? 'एंट्री डिलीट करें?' : 'Delete Entry?'}
        message={t.entry.deleteConfirm}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        onConfirm={handleDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />

      {reverseTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 no-print">
          <div className="max-w-sm w-full rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'hi' ? 'पेमेंट रिवर्स करें' : 'Reverse Payment'} ({reverseTarget.transactionId})
            </h3>
            <p className="text-xs text-slate-500">
              {lang === 'hi'
                ? 'सुरक्षा के लिए पेमेंट डिलीट नहीं होता, केवल कारण के साथ रिवर्स किया जाता है।'
                : 'Payments are never silently deleted — they are marked Reversed with an audit reason.'}
            </p>
            <input
              type="text"
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder={lang === 'hi' ? 'कारण लिखें...' : 'Reason for reversal...'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReverseTarget(null)} className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">
                {t.common.cancel}
              </button>
              <button type="button" onClick={handleReverse} className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white cursor-pointer">
                {t.common.reverse}
              </button>
            </div>
          </div>
        </div>
      )}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/90 p-4 no-print"
          onClick={() => setLightboxPhoto(null)}
        >
          <div className="w-full max-w-4xl flex items-center justify-between text-white mb-3" onClick={(e) => e.stopPropagation()}>
            <div className="text-sm font-medium">
              {entry.registrationNumber} · {lightboxPhoto.kind === 'bill' ? 'Bill Photo' : 'Vehicle Photo'}
              {lightboxPhoto.originalSizeKB && lightboxPhoto.compressedSizeKB
                ? ` (${lightboxPhoto.originalSizeKB}KB → ${lightboxPhoto.compressedSizeKB}KB)`
                : ''}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadPhoto(lightboxPhoto)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {t.common.download}
              </button>
              {lightboxPhoto.driveViewUrl && (
                <a
                  href={lightboxPhoto.driveViewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                >
                  Drive <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <img
            src={lightboxPhoto.thumbDataUrl}
            alt={lightboxPhoto.label}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[80dvh] max-w-full rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
