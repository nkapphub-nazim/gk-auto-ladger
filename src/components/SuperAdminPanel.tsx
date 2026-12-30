import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  FileText,
  History,
  Lock,
  Mail,
  MessageCircle,
  MessageSquare,
  Phone,
  QrCode,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  superAdminUpdateAccountStatus,
  superAdminUpdateNote,
} from '../lib/accountStore';
import {
  ensureBillingAccountForAdmin,
  fetchGatedQrVault,
  prepareReceiptFile,
  superAdminAdjustTrial,
  superAdminApproveReceipt,
  superAdminRejectReceipt,
  superAdminSavePlatformConfig,
  superAdminSaveQrVault,
  superAdminSetQrAccess,
  superAdminSetSubscriptionStatus,
} from '../lib/billingStore';
import { computeRemainingTime } from '../lib/serverClock';
import { isSuperAdminEmailOnly } from '../lib/permissions';
import { useBackHandler } from '../lib/backStack';
import {
  formatDeletionCountdown,
  purgeGarageFirestoreData,
  scheduleLegacyDeletionRequest,
  updateDeletionRequestStatus,
} from '../lib/deletionRequests';
import { ConfirmModal } from './ConfirmModal';
import type {
  AccountDeletionRequest,
  AccountStatus,
  AppAccount,
  AuditActionType,
  AuditLogEntry,
  BillingAccount,
  Language,
  PaymentReceiptDoc,
  PaymentRequestDoc,
  PlatformConfig,
  SubscriptionPlan,
  SubscriptionStatus,
  SuperAdminAuditLog,
} from '../types/garage';

const AUDIT_ACTION_TYPES: AuditActionType[] = [
  'TRIAL_STARTED',
  'DEFAULT_TRIAL_UPDATED',
  'TRIAL_EXTENDED_OR_REDUCED',
  'CLOCK_TAMPER_DETECTED',
  'QR_REQUESTED',
  'QR_UNLOCKED',
  'QR_EXPIRED_OR_REVOKED',
  'RECEIPT_SUBMITTED',
  'PAYMENT_APPROVED_ACTIVATED',
  'PAYMENT_REJECTED',
  'ACCOUNT_SUSPENDED_OR_REACTIVATED',
];

type AdminFilterMode =
  | 'all'
  | AccountStatus
  | 'expired'
  | 'qr_pending'
  | 'receipt_pending';

function toWaDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function toTelHref(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
}

interface SuperAdminPanelProps {
  lang: Language;
  actorUid: string;
  actorEmail: string;
  accounts: AppAccount[];
  auditLogs: SuperAdminAuditLog[];
  billingMap?: Record<string, BillingAccount>;
  paymentRequests?: PaymentRequestDoc[];
  paymentReceipts?: PaymentReceiptDoc[];
  immutableAuditLogs?: AuditLogEntry[];
  deletionRequests?: AccountDeletionRequest[];
  platformConfig?: PlatformConfig;
  serverNowMs?: number;
  onClose?: () => void;
  onToast: (msg: string) => void;
  serverCounts?: {
    totalAdmins?: number;
    pendingAdmins?: number;
    activeAdmins?: number;
    qrPendingCount?: number;
    receiptPendingCount?: number;
  } | null;
  hasMoreAccounts?: boolean;
  loadingMoreAccounts?: boolean;
  onLoadMoreAccounts?: () => void;
  hasMoreRequests?: boolean;
  loadingMoreRequests?: boolean;
  onLoadMoreRequests?: () => void;
  hasMoreReceipts?: boolean;
  loadingMoreReceipts?: boolean;
  onLoadMoreReceipts?: () => void;
}

export const SuperAdminPanel: React.FC<SuperAdminPanelProps> = ({
  lang,
  actorUid,
  actorEmail,
  accounts,
  auditLogs,
  billingMap = {},
  paymentRequests = [],
  paymentReceipts = [],
  immutableAuditLogs = [],
  deletionRequests = [],
  platformConfig,
  serverNowMs,
  onClose,
  onToast,
  serverCounts = null,
  hasMoreAccounts = false,
  loadingMoreAccounts = false,
  onLoadMoreAccounts,
  hasMoreRequests = false,
  loadingMoreRequests = false,
  onLoadMoreRequests,
  hasMoreReceipts = false,
  loadingMoreReceipts = false,
  onLoadMoreReceipts,
}) => {
  const [section, setSection] = useState<'accounts' | 'settings' | 'logs' | 'deletions'>('accounts');
  const [delBusyId, setDelBusyId] = useState<string | null>(null);
  const [delNoteMap, setDelNoteMap] = useState<Record<string, string>>({});
  const [purgeConfirmReq, setPurgeConfirmReq] = useState<AccountDeletionRequest | null>(null);
  const [statusFilter, setStatusFilter] = useState<AdminFilterMode>('all');
  const [queryText, setQueryText] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const adminListRef = useRef<HTMLDivElement | null>(null);

  // Legacy account status modal
  const [actionModal, setActionModal] = useState<{
    target: AppAccount;
    kind: 'approve' | 'reject' | 'block' | 'reactivate' | 'note';
    note: string;
  } | null>(null);

  // Trial adjustment modal
  const [trialModal, setTrialModal] = useState<{
    billing: BillingAccount;
    customDate: string;
    reason: string;
  } | null>(null);

  // QR unlock modal
  const [qrUnlockModal, setQrUnlockModal] = useState<{
    billing: BillingAccount;
    requestId: string;
    planName: string;
    amount: string;
    expiryMinutes: string;
  } | null>(null);

  // Receipt review modal
  const [receiptModal, setReceiptModal] = useState<{
    receipt: PaymentReceiptDoc;
    billing: BillingAccount;
    durationDays: string;
    note: string;
  } | null>(null);

  // Global settings & QR Vault state
  const [cfgTrialDays, setCfgTrialDays] = useState(String(platformConfig?.defaultTrialDays ?? 14));
  const [cfgQrMins, setCfgQrMins] = useState(String(platformConfig?.defaultQrWindowMinutes ?? 45));
  const [cfgSupportName, setCfgSupportName] = useState(platformConfig?.supportName ?? 'Nazim Khan');
  const [cfgSupportEmail, setCfgSupportEmail] = useState(platformConfig?.supportEmail ?? 'gkcargarage@gmail.com');
  const [cfgSupportPhone, setCfgSupportPhone] = useState(platformConfig?.supportPhone ?? '9928607893');
  const [cfgSupportWhatsapp, setCfgSupportWhatsapp] = useState(
    platformConfig?.supportWhatsapp ?? platformConfig?.supportPhone ?? '9928607893'
  );
  const [cfgAllowExport, setCfgAllowExport] = useState(platformConfig?.allowExpiredExport !== false);
  const [cfgPlans, setCfgPlans] = useState<SubscriptionPlan[]>(platformConfig?.plans || []);
  const [cfgBusy, setCfgBusy] = useState(false);

  const [vaultPayeeLabel, setVaultPayeeLabel] = useState('');
  const [vaultQrDataUrl, setVaultQrDataUrl] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);

  // Audit Log tab filters
  const [logMode, setLogMode] = useState<'immutable' | 'legacy'>('immutable');
  const [logActionFilter, setLogActionFilter] = useState<string>('all');
  const [logAdminIdFilter, setLogAdminIdFilter] = useState('');
  const [logDateFrom, setLogDateFrom] = useState('');
  const [logDateTo, setLogDateTo] = useState('');

  useEffect(() => {
    if (!platformConfig) return;
    setCfgTrialDays(String(platformConfig.defaultTrialDays));
    setCfgQrMins(String(platformConfig.defaultQrWindowMinutes));
    setCfgSupportName(platformConfig.supportName ?? '');
    setCfgSupportEmail(platformConfig.supportEmail);
    setCfgSupportPhone(platformConfig.supportPhone);
    setCfgSupportWhatsapp(platformConfig.supportWhatsapp ?? platformConfig.supportPhone ?? '');
    setCfgAllowExport(platformConfig.allowExpiredExport);
    setCfgPlans(platformConfig.plans);
  }, [platformConfig]);

  useEffect(() => {
    if (section !== 'settings') return;
    fetchGatedQrVault()
      .then((vault) => {
        if (vault) {
          setVaultQrDataUrl(vault.qrImageDataUrl || '');
          setVaultPayeeLabel(vault.payeeLabel || '');
        }
      })
      .catch(() => {});
  }, [section]);

  useBackHandler(Boolean(actionModal || trialModal || qrUnlockModal || receiptModal), () => {
    if (!busyUid) {
      setActionModal(null);
      setTrialModal(null);
      setQrUnlockModal(null);
      setReceiptModal(null);
    }
  });

  const adminAccounts = useMemo(
    () => accounts.filter((a) => a.role === 'admin'),
    [accounts]
  );

  // Auto-backfill permanent Admin IDs (GK-ADM-XXXXXX) & billing docs for legacy Admin accounts
  const backfillAttemptedRef = useRef<Set<string>>(new Set());
  const [backfillFailedUids, setBackfillFailedUids] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!actorUid || adminAccounts.length === 0) return;
    // Wait until at least one billing record arrives (or owner is loaded) to avoid racing initial snapshot
    if (Object.keys(billingMap).length === 0) return;
    const missing = adminAccounts.filter(
      (acc) => !billingMap[acc.uid] && !backfillAttemptedRef.current.has(acc.uid)
    );
    if (missing.length === 0) return;

    missing.forEach((acc) => {
      backfillAttemptedRef.current.add(acc.uid);
      const isOwner = isSuperAdminEmailOnly(acc.email);
      void ensureBillingAccountForAdmin(acc, {
        isNewSignup: false,
        isOwnerSuperAdmin: isOwner,
        actorUid,
      }).catch(() => {
        setBackfillFailedUids((prev) => ({ ...prev, [acc.uid]: true }));
      });
    });
  }, [actorUid, adminAccounts, billingMap]);

  const handleManualInitBilling = async (acc: AppAccount) => {
    setBusyUid(acc.uid);
    try {
      const isOwner = isSuperAdminEmailOnly(acc.email);
      await ensureBillingAccountForAdmin(acc, {
        isNewSignup: false,
        isOwnerSuperAdmin: isOwner,
        actorUid,
      });
      setBackfillFailedUids((prev) => {
        const next = { ...prev };
        delete next[acc.uid];
        return next;
      });
      onToast(lang === 'hi' ? 'Admin ID तैयार हो गई।' : 'Admin ID generated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to generate Admin ID.');
    } finally {
      setBusyUid(null);
    }
  };

  const pendingReceiptsByUid = useMemo(() => {
    const map: Record<string, PaymentReceiptDoc[]> = {};
    for (const r of paymentReceipts) {
      if (r.status === 'under_verification') {
        (map[r.adminUid] ||= []).push(r);
      }
    }
    return map;
  }, [paymentReceipts]);

  const pendingRequestsByUid = useMemo(() => {
    const map: Record<string, PaymentRequestDoc[]> = {};
    for (const r of paymentRequests) {
      if (r.status === 'pending') {
        (map[r.adminUid] ||= []).push(r);
      }
    }
    return map;
  }, [paymentRequests]);

  const nowMs = serverNowMs || Date.now();

  const isTrialOrSubExpired = (acc: AppAccount): boolean => {
    if (isSuperAdminEmailOnly(acc.email)) return false;
    const b = billingMap[acc.uid];
    if (!b) return false;
    if (b.subscriptionStatus === 'EXPIRED') return true;
    const targetMs =
      b.subscriptionStatus === 'ACTIVE_PAID' ? b.paidEndsMs : b.trialEndsMs;
    if (!targetMs) return false;
    return computeRemainingTime(targetMs, nowMs).expired;
  };

  const counts = useMemo(() => {
    const total = adminAccounts.length;
    const pending = adminAccounts.filter((a) => a.status === 'pending').length;
    const active = adminAccounts.filter((a) => a.status === 'active').length;
    const expired = adminAccounts.filter((a) => isTrialOrSubExpired(a)).length;
    const rejected = adminAccounts.filter((a) => a.status === 'rejected').length;
    const blocked = adminAccounts.filter((a) => a.status === 'blocked').length;
    const pendingReceipts = paymentReceipts.filter((r) => r.status === 'under_verification').length;
    const pendingQr = paymentRequests.filter((r) => r.status === 'pending').length;
    const receiptAdmins = adminAccounts.filter(
      (a) => (pendingReceiptsByUid[a.uid]?.length || 0) > 0
    ).length;
    const qrAdmins = adminAccounts.filter(
      (a) => (pendingRequestsByUid[a.uid]?.length || 0) > 0
    ).length;
    return {
      total:
        hasMoreAccounts && typeof serverCounts?.totalAdmins === 'number'
          ? Math.max(total, serverCounts.totalAdmins)
          : total,
      pending:
        hasMoreAccounts && typeof serverCounts?.pendingAdmins === 'number'
          ? Math.max(pending, serverCounts.pendingAdmins)
          : pending,
      active:
        hasMoreAccounts && typeof serverCounts?.activeAdmins === 'number'
          ? Math.max(active, serverCounts.activeAdmins)
          : active,
      expired,
      rejected,
      blocked,
      pendingReceipts:
        hasMoreReceipts && typeof serverCounts?.receiptPendingCount === 'number'
          ? Math.max(pendingReceipts, serverCounts.receiptPendingCount)
          : pendingReceipts,
      pendingQr:
        hasMoreRequests && typeof serverCounts?.qrPendingCount === 'number'
          ? Math.max(pendingQr, serverCounts.qrPendingCount)
          : pendingQr,
      receiptAdmins,
      qrAdmins,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    adminAccounts,
    billingMap,
    nowMs,
    paymentReceipts,
    paymentRequests,
    pendingReceiptsByUid,
    pendingRequestsByUid,
    serverCounts,
    hasMoreAccounts,
    hasMoreRequests,
    hasMoreReceipts,
  ]);

  const handleKpiClick = (nextFilter: AdminFilterMode) => {
    setSection('accounts');
    setStatusFilter(nextFilter);
    setQueryText('');
    requestAnimationFrame(() => {
      adminListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return adminAccounts.filter((acc) => {
      if (statusFilter === 'expired') {
        if (!isTrialOrSubExpired(acc)) return false;
      } else if (statusFilter === 'qr_pending') {
        if ((pendingRequestsByUid[acc.uid]?.length || 0) === 0) return false;
      } else if (statusFilter === 'receipt_pending') {
        if ((pendingReceiptsByUid[acc.uid]?.length || 0) === 0) return false;
      } else if (statusFilter !== 'all' && acc.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const b = billingMap[acc.uid];
      return (
        (acc.displayName || '').toLowerCase().includes(q) ||
        (acc.email || '').toLowerCase().includes(q) ||
        (acc.phone || '').toLowerCase().includes(q) ||
        (b?.phone || '').toLowerCase().includes(q) ||
        (acc.garageName || '').toLowerCase().includes(q) ||
        (b?.adminId || '').toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    adminAccounts,
    statusFilter,
    queryText,
    billingMap,
    nowMs,
    pendingRequestsByUid,
    pendingReceiptsByUid,
  ]);

  const filteredImmutableLogs = useMemo(() => {
    const qId = logAdminIdFilter.trim().toLowerCase();
    const fromMs = logDateFrom ? new Date(logDateFrom + 'T00:00:00').getTime() : null;
    const toMs = logDateTo ? new Date(logDateTo + 'T23:59:59').getTime() : null;
    return immutableAuditLogs.filter((entry) => {
      if (logActionFilter !== 'all' && entry.actionType !== logActionFilter) return false;
      if (qId && !(entry.targetAdminId || '').toLowerCase().includes(qId) && !(entry.garageName || '').toLowerCase().includes(qId)) {
        return false;
      }
      const ts = entry.timestampMs || 0;
      if (fromMs && ts < fromMs) return false;
      if (toMs && ts > toMs) return false;
      return true;
    });
  }, [immutableAuditLogs, logActionFilter, logAdminIdFilter, logDateFrom, logDateTo]);

  const formatDateTime = (isoOrMs?: string | number) => {
    if (!isoOrMs) return '—';
    try {
      return new Date(isoOrMs).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return String(isoOrMs).slice(0, 16);
    }
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    const { target, kind, note } = actionModal;
    setBusyUid(target.uid);
    try {
      if (kind === 'note') {
        await superAdminUpdateNote({ target, actorUid, actorEmail, note });
        onToast(lang === 'hi' ? 'नोट अपडेट हो गया।' : 'Status note updated.');
      } else {
        await superAdminUpdateAccountStatus({
          target,
          newStatus: kind === 'block' ? 'blocked' : kind === 'reject' ? 'rejected' : 'active',
          action: kind,
          actorUid,
          actorEmail,
          note,
        });
        onToast(
          kind === 'block'
            ? lang === 'hi' ? 'अकाउंट ब्लॉक कर दिया गया।' : 'Account suspended/blocked.'
            : kind === 'reject'
            ? lang === 'hi' ? 'अकाउंट अनुरोध अस्वीकार (Rejected) कर दिया गया।' : 'Admin account request rejected.'
            : lang === 'hi' ? 'अकाउंट सक्रिय (Active) कर दिया गया।' : 'Account approved and activated.'
        );
      }
      setActionModal(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleAdjustTrialQuick = async (billing: BillingAccount, deltaDays: number) => {
    setBusyUid(billing.adminUid);
    try {
      const baseMs = Math.max(billing.trialEndsMs || nowMs, nowMs);
      const nextMs = deltaDays > 0 ? baseMs + deltaDays * 86400000 : (billing.trialEndsMs || nowMs) + deltaDays * 86400000;
      await superAdminAdjustTrial({
        actorUid,
        billing,
        newTrialEndsMs: nextMs,
        reason: deltaDays > 0 ? `Extended by +${deltaDays} days` : `Reduced by ${deltaDays} days`,
      });
      onToast(lang === 'hi' ? 'ट्रायल अवधि अपडेट हो गई।' : 'Trial period updated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to adjust trial.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleAdjustTrialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trialModal || !trialModal.customDate) return;
    setBusyUid(trialModal.billing.adminUid);
    try {
      const targetMs = new Date(trialModal.customDate + 'T23:59:59').getTime();
      if (!Number.isFinite(targetMs)) throw new Error('Invalid date');
      await superAdminAdjustTrial({
        actorUid,
        billing: trialModal.billing,
        newTrialEndsMs: targetMs,
        reason: trialModal.reason || 'Custom trial end date',
      });
      onToast(lang === 'hi' ? 'ट्रायल दिनांक सेव हो गई।' : 'Custom trial date saved.');
      setTrialModal(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update trial.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleQrUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrUnlockModal) return;
    setBusyUid(qrUnlockModal.billing.adminUid);
    try {
      await superAdminSetQrAccess({
        actorUid,
        billing: qrUnlockModal.billing,
        enabled: true,
        expiryMinutes: Number(qrUnlockModal.expiryMinutes) || platformConfig?.defaultQrWindowMinutes || 45,
        requestId: qrUnlockModal.requestId,
        planName: qrUnlockModal.planName,
        amount: Number(qrUnlockModal.amount) || 0,
      });
      onToast(lang === 'hi' ? 'Admin के लिए QR खोल दिया गया।' : 'QR unlocked for this Admin.');
      setQrUnlockModal(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to unlock QR.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleQrRevoke = async (billing: BillingAccount) => {
    setBusyUid(billing.adminUid);
    try {
      await superAdminSetQrAccess({
        actorUid,
        billing,
        enabled: false,
        requestId: billing.qrAccess.requestId || '',
      });
      onToast(lang === 'hi' ? 'QR एक्सेस बंद कर दिया गया।' : 'QR access revoked.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to revoke QR.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleApproveReceipt = async () => {
    if (!receiptModal) return;
    setBusyUid(receiptModal.billing.adminUid);
    try {
      await superAdminApproveReceipt({
        actorUid,
        billing: receiptModal.billing,
        receipt: receiptModal.receipt,
        durationDays: Number(receiptModal.durationDays) || receiptModal.receipt.durationDays || 30,
        note: receiptModal.note,
      });
      onToast(lang === 'hi' ? 'भुगतान स्वीकृत और प्लान सक्रिय!' : 'Payment approved and plan activated!');
      setReceiptModal(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to approve receipt.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleRejectReceipt = async () => {
    if (!receiptModal) return;
    setBusyUid(receiptModal.billing.adminUid);
    try {
      await superAdminRejectReceipt({
        actorUid,
        billing: receiptModal.billing,
        receipt: receiptModal.receipt,
        reason: receiptModal.note || 'UTR or amount did not match.',
      });
      onToast(lang === 'hi' ? 'रसीद अस्वीकृत की गई।' : 'Receipt rejected.');
      setReceiptModal(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to reject receipt.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleSubStatusChange = async (billing: BillingAccount, nextStatus: SubscriptionStatus) => {
    setBusyUid(billing.adminUid);
    try {
      await superAdminSetSubscriptionStatus({
        actorUid,
        billing,
        nextStatus,
        paidDurationDays: nextStatus === 'ACTIVE_PAID' ? 30 : 0,
        reason: `Changed to ${nextStatus} by Super Admin`,
      });
      onToast(lang === 'hi' ? 'सब्सक्रिप्शन स्थिति अपडेट हुई।' : `Status set to ${nextStatus}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleSaveGlobalConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setCfgBusy(true);
    try {
      await superAdminSavePlatformConfig({
        actorUid,
        previousDefaultTrialDays: platformConfig?.defaultTrialDays ?? 14,
        config: {
          defaultTrialDays: Number(cfgTrialDays) || 14,
          defaultQrWindowMinutes: Number(cfgQrMins) || 45,
          plans: cfgPlans,
          supportName: cfgSupportName.trim(),
          supportEmail: cfgSupportEmail.trim(),
          supportPhone: cfgSupportPhone.trim(),
          supportWhatsapp: cfgSupportWhatsapp.trim(),
          allowExpiredExport: cfgAllowExport,
        },
      });
      onToast(
        lang === 'hi'
          ? 'ग्लोबल सेटिंग्स और सपोर्ट विवरण सेव हो गए।'
          : 'Global settings & support details saved.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save config.');
    } finally {
      setCfgBusy(false);
    }
  };

  const handleUploadQrImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVaultBusy(true);
    try {
      const prepared = await prepareReceiptFile(file);
      if (prepared.fileMimeType === 'application/pdf') {
        throw new Error('Please upload an image file (JPG/PNG/WebP) for the payment QR.');
      }
      setVaultQrDataUrl(prepared.fileDataUrl);
      await superAdminSaveQrVault({
        actorUid,
        qrImageDataUrl: prepared.fileDataUrl,
        payeeLabel: vaultPayeeLabel || 'GK Auto Ledger',
      });
      onToast(lang === 'hi' ? 'भुगतान QR सुरक्षित वॉल्ट में सेव हुआ।' : 'Payment QR saved to gated vault.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'QR upload failed.');
    } finally {
      setVaultBusy(false);
      e.target.value = '';
    }
  };

  const handleSaveVaultLabel = async () => {
    if (!vaultQrDataUrl) return;
    setVaultBusy(true);
    try {
      await superAdminSaveQrVault({
        actorUid,
        qrImageDataUrl: vaultQrDataUrl,
        payeeLabel: vaultPayeeLabel || 'GK Auto Ledger',
      });
      onToast(lang === 'hi' ? 'QR विवरण अपडेट हुआ।' : 'QR label updated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update QR.');
    } finally {
      setVaultBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>{lang === 'hi' ? 'Super Admin कंट्रोल पैनल' : 'Super Admin Control Panel'}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {lang === 'hi'
              ? 'Admin ट्रायल, QR अनलॉक, रसीद सत्यापन और अपरिवर्तनीय ऑडिट लॉग'
              : 'Manage Admin trials, gated QR access, receipt verification, and immutable audit logs'}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'hi' ? 'बंद करें' : 'Close'}
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Top Tabs */}
      <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 gap-1">
        <button
          type="button"
          onClick={() => setSection('accounts')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
            section === 'accounts'
              ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          {lang === 'hi' ? 'अकाउंट्स' : 'Admins'} ({counts.total})
        </button>
        <button
          type="button"
          onClick={() => setSection('settings')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
            section === 'settings'
              ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          {lang === 'hi' ? 'सेटिंग्स व QR' : 'Settings & QR'}
        </button>
        <button
          type="button"
          onClick={() => setSection('logs')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
            section === 'logs'
              ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          {lang === 'hi' ? 'ऑडिट लॉग' : 'Audit Logs'}
        </button>
        <button
          type="button"
          onClick={() => setSection('deletions')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
            section === 'deletions'
              ? 'bg-red-600 text-white shadow-xs'
              : 'text-red-700 dark:text-red-400'
          }`}
        >
          <Trash2 className="w-3.5 h-3.5" />
          {lang === 'hi' ? 'डिलीशन अनुरोध' : 'Deletions'} (
          {
            deletionRequests.filter(
              (r) =>
                (r.status === 'pending' ||
                  r.status === 'scheduled' ||
                  r.status === 'in_review') &&
                !r.dataPurged
            ).length
          }
          )
        </button>
      </div>

      {/* Interactive KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => handleKpiClick('all')}
          className={`text-left w-full rounded-2xl bg-white dark:bg-[#131A26] border p-4 cursor-pointer transition-all active:scale-[0.98] ${
            section === 'accounts' && statusFilter === 'all'
              ? 'border-slate-800 dark:border-slate-200 ring-2 ring-slate-800/20 dark:ring-slate-200/20 shadow-xs'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
          }`}
        >
          <div className="text-xs font-medium text-slate-500">
            {lang === 'hi' ? 'कुल Admin खाते' : 'Total Admins'}
          </div>
          <div className="mt-1 flex items-end justify-between gap-2">
            <span className="text-2xl font-extrabold font-mono text-slate-900 dark:text-slate-100">
              {counts.total}
            </span>
            <span className="text-[10px] font-semibold text-slate-400">
              {lang === 'hi' ? 'देखें →' : 'View →'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleKpiClick('qr_pending')}
          className={`text-left w-full rounded-2xl bg-blue-50 dark:bg-blue-950/30 border p-4 cursor-pointer transition-all active:scale-[0.98] ${
            section === 'accounts' && statusFilter === 'qr_pending'
              ? 'border-blue-600 dark:border-blue-400 ring-2 ring-blue-500/25 shadow-xs'
              : 'border-blue-200 dark:border-blue-900 hover:border-blue-400 dark:hover:border-blue-700'
          }`}
        >
          <div className="text-xs font-semibold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
            <QrCode className="w-3.5 h-3.5 shrink-0" />
            <span>{lang === 'hi' ? 'QR अनुरोध' : 'QR Requests'}</span>
          </div>
          <div className="mt-1 flex items-end justify-between gap-2">
            <span className="text-2xl font-extrabold font-mono text-blue-700 dark:text-blue-400">
              {counts.pendingQr}
            </span>
            <span className="text-[10px] font-semibold text-blue-600/80 dark:text-blue-400/80">
              {lang === 'hi' ? 'देखें →' : 'View →'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleKpiClick('receipt_pending')}
          className={`text-left w-full rounded-2xl bg-amber-50 dark:bg-amber-950/30 border p-4 cursor-pointer transition-all active:scale-[0.98] ${
            section === 'accounts' && statusFilter === 'receipt_pending'
              ? 'border-amber-600 dark:border-amber-400 ring-2 ring-amber-500/25 shadow-xs'
              : 'border-amber-200 dark:border-amber-900 hover:border-amber-400 dark:hover:border-amber-700'
          }`}
        >
          <div className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>{lang === 'hi' ? 'लंबित रसीदें' : 'Pending Receipts'}</span>
          </div>
          <div className="mt-1 flex items-end justify-between gap-2">
            <span className="text-2xl font-extrabold font-mono text-amber-700 dark:text-amber-400">
              {counts.pendingReceipts}
            </span>
            <span className="text-[10px] font-semibold text-amber-700/80 dark:text-amber-400/80">
              {lang === 'hi' ? 'देखें →' : 'View →'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleKpiClick('active')}
          className={`text-left w-full rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border p-4 cursor-pointer transition-all active:scale-[0.98] ${
            section === 'accounts' && statusFilter === 'active'
              ? 'border-emerald-600 dark:border-emerald-400 ring-2 ring-emerald-500/25 shadow-xs'
              : 'border-emerald-200 dark:border-emerald-900 hover:border-emerald-400 dark:hover:border-emerald-700'
          }`}
        >
          <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{lang === 'hi' ? 'सक्रिय (Active)' : 'Active Admins'}</span>
          </div>
          <div className="mt-1 flex items-end justify-between gap-2">
            <span className="text-2xl font-extrabold font-mono text-emerald-700 dark:text-emerald-400">
              {counts.active}
            </span>
            <span className="text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-400/80">
              {lang === 'hi' ? 'देखें →' : 'View →'}
            </span>
          </div>
        </button>
      </div>

      {/* SECTION: ADMINS */}
      {section === 'accounts' && (
        <>
          <div
            ref={adminListRef}
            className="scroll-mt-4 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-3.5 space-y-3"
          >
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder={
                    lang === 'hi'
                      ? 'Admin ID, नाम, ईमेल, मोबाइल या गैराज से खोजें...'
                      : 'Search by Admin ID, name, email, phone, or garage...'
                  }
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-xs"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as AdminFilterMode)}
                aria-label={lang === 'hi' ? 'Admin फ़िल्टर' : 'Filter admins'}
                className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-xs font-semibold text-slate-700 dark:text-slate-200 sm:w-52 shrink-0 cursor-pointer"
              >
                <option value="all">
                  {lang === 'hi' ? `सभी (${counts.total})` : `All (${counts.total})`}
                </option>
                <option value="qr_pending">
                  {lang === 'hi'
                    ? `QR अनुरोध (${counts.pendingQr})`
                    : `QR Requests (${counts.pendingQr})`}
                </option>
                <option value="receipt_pending">
                  {lang === 'hi'
                    ? `लंबित रसीदें (${counts.pendingReceipts})`
                    : `Pending Receipts (${counts.pendingReceipts})`}
                </option>
                <option value="active">
                  {lang === 'hi'
                    ? `Active (${counts.active})`
                    : `Active (${counts.active})`}
                </option>
                <option value="expired">
                  {lang === 'hi'
                    ? `समाप्त / Expired (${counts.expired})`
                    : `Expired (${counts.expired})`}
                </option>
                <option value="pending">
                  {lang === 'hi'
                    ? `नया साइनअप लंबित (${counts.pending})`
                    : `Signup Approval (${counts.pending})`}
                </option>
                <option value="rejected">
                  {lang === 'hi'
                    ? `Rejected (${counts.rejected})`
                    : `Rejected (${counts.rejected})`}
                </option>
                <option value="blocked">
                  {lang === 'hi'
                    ? `Blocked (${counts.blocked})`
                    : `Blocked (${counts.blocked})`}
                </option>
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  'all',
                  'qr_pending',
                  'receipt_pending',
                  'active',
                  'expired',
                  'pending',
                  'rejected',
                  'blocked',
                ] as const
              ).map((st) => {
                const active = statusFilter === st;
                const label =
                  st === 'all'
                    ? `${lang === 'hi' ? 'सभी' : 'All'} (${counts.total})`
                    : st === 'qr_pending'
                    ? `${lang === 'hi' ? 'QR अनुरोध' : 'QR Requests'} (${counts.pendingQr})`
                    : st === 'receipt_pending'
                    ? `${lang === 'hi' ? 'रसीदें' : 'Receipts'} (${counts.pendingReceipts})`
                    : st === 'pending'
                    ? `${lang === 'hi' ? 'साइनअप लंबित' : 'Signup Pending'} (${counts.pending})`
                    : st === 'active'
                    ? `Active (${counts.active})`
                    : st === 'expired'
                    ? `${lang === 'hi' ? 'समाप्त' : 'Expired'} (${counts.expired})`
                    : st === 'rejected'
                    ? `Rejected (${counts.rejected})`
                    : `Blocked (${counts.blocked})`;
                const activeCls =
                  st === 'expired'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : st === 'receipt_pending'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : st === 'active'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-blue-700 text-white border-blue-700';
                const inactiveCls =
                  st === 'expired' && counts.expired > 0
                    ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900'
                    : st === 'receipt_pending' && counts.pendingReceipts > 0
                    ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900'
                    : st === 'qr_pending' && counts.pendingQr > 0
                    ? 'bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-900'
                    : 'bg-white dark:bg-[#0B0F19] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700';
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      active ? activeCls : inactiveCls
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500">
              {lang === 'hi' ? 'कोई अकाउंट नहीं मिला।' : 'No matching accounts found.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filtered.map((acc) => {
                const isOwnerAccount = isSuperAdminEmailOnly(acc.email);
                const billing = billingMap[acc.uid];
                const qrReqs = pendingRequestsByUid[acc.uid] || [];
                const pendingRcpts = pendingReceiptsByUid[acc.uid] || [];
                const qrActive = Boolean(
                  billing?.qrAccess.enabled &&
                    billing?.qrAccess.expiresAtMs &&
                    billing.qrAccess.expiresAtMs > nowMs
                );
                const subRem = billing
                  ? computeRemainingTime(
                      billing.subscriptionStatus === 'ACTIVE_PAID'
                        ? billing.paidEndsMs
                        : billing.trialEndsMs,
                      nowMs
                    )
                  : null;

                const contactPhone = (acc.phone || billing?.phone || '').trim();
                const telHref = toTelHref(contactPhone);
                const waDigits = toWaDigits(contactPhone);
                const waText = encodeURIComponent(
                  lang === 'hi'
                    ? `नमस्ते ${acc.displayName || ''}, GK Auto Ledger सपोर्ट टीम की ओर से संपर्क किया जा रहा है${
                        billing?.adminId ? ` (Admin ID: ${billing.adminId})` : ''
                      }.`
                    : `Hello ${acc.displayName || ''}, contacting you from GK Auto Ledger support${
                        billing?.adminId ? ` (Admin ID: ${billing.adminId})` : ''
                      }.`
                );

                const topAccentClass = isOwnerAccount
                  ? 'border-t-blue-600 dark:border-t-blue-500'
                  : acc.status === 'blocked'
                  ? 'border-t-red-600 dark:border-t-red-500'
                  : acc.status === 'pending' || acc.status === 'rejected'
                  ? 'border-t-amber-500 dark:border-t-amber-400'
                  : subRem?.expired
                  ? 'border-t-rose-500 dark:border-t-rose-400'
                  : 'border-t-emerald-600 dark:border-t-emerald-500';

                return (
                  <div
                    key={acc.uid}
                    className={`rounded-2xl bg-white dark:bg-[#131A26] border-2 border-slate-300 dark:border-slate-600 border-t-4 ${topAccentClass} shadow-sm p-4 space-y-3`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {acc.displayName || '—'}
                          {isOwnerAccount && (
                            <span className="ml-1.5 text-[10px] font-bold text-blue-700 dark:text-blue-400">
                              (Owner)
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-slate-600 dark:text-slate-400 break-all mt-0.5">
                          {acc.email || (lang === 'hi' ? 'ईमेल उपलब्ध नहीं' : 'No email')}
                        </div>
                        {contactPhone ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-slate-700 dark:text-slate-200">
                              <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                              {contactPhone}
                            </span>
                            {!isOwnerAccount && telHref && (
                              <a
                                href={telHref}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-[10px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50"
                              >
                                <Phone className="w-2.5 h-2.5" />
                                {lang === 'hi' ? 'कॉल' : 'Call'}
                              </a>
                            )}
                            {!isOwnerAccount && waDigits && (
                              <a
                                href={`https://wa.me/${waDigits}?text=${waText}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                              >
                                <MessageCircle className="w-2.5 h-2.5" />
                                WhatsApp
                              </a>
                            )}
                          </div>
                        ) : (
                          !isOwnerAccount && (
                            <div className="mt-1 text-[10px] text-slate-400 italic">
                              {lang === 'hi' ? 'मोबाइल नंबर उपलब्ध नहीं' : 'No phone number added'}
                            </div>
                          )
                        )}
                        {billing?.adminId ? (
                          <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 text-[10px] font-mono font-bold text-blue-700 dark:text-blue-300">
                            {billing.adminId}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyUid === acc.uid}
                            onClick={() => handleManualInitBilling(acc)}
                            className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-300 cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-950/40"
                          >
                            {busyUid === acc.uid || !backfillFailedUids[acc.uid]
                              ? lang === 'hi'
                                ? 'Admin ID बन रही है...'
                                : 'Generating ID...'
                              : lang === 'hi'
                              ? 'Admin ID बनाएं'
                              : 'Generate Admin ID'}
                          </button>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase shrink-0 ${
                          acc.status === 'active'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : acc.status === 'blocked'
                            ? 'bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                        }`}
                      >
                        {acc.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 dark:bg-[#0B0F19] p-2.5 text-[11px]">
                      <div className="min-w-0">
                        <div className="text-slate-500 flex items-center gap-1">
                          <Building2 className="w-3 h-3 shrink-0" />
                          {lang === 'hi' ? 'गैराज' : 'Garage'}
                        </div>
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {acc.garageName || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">{lang === 'hi' ? 'सब्सक्रिप्शन' : 'Subscription'}</div>
                        <div className="font-bold text-blue-700 dark:text-blue-400">
                          {isOwnerAccount
                            ? 'UNLIMITED'
                            : billing
                            ? billing.subscriptionStatus.replace('_', ' ')
                            : lang === 'hi'
                            ? 'तैयार हो रहा...'
                            : 'Initializing...'}
                        </div>
                      </div>
                      {isOwnerAccount ? (
                        <div className="col-span-2 flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800">
                          <span className="text-slate-500 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            Super Admin (Owner)
                          </span>
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            {lang === 'hi' ? 'Unlimited · कोई समाप्ति नहीं' : 'Unlimited · No Expiry'}
                          </span>
                        </div>
                      ) : (
                        billing &&
                        subRem && (
                          <div className="col-span-2 flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800">
                            <span className="text-slate-500 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {billing.planName}
                            </span>
                            <span
                              className={`font-mono font-bold ${
                                subRem.expired
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {lang === 'hi' ? subRem.labelHi : subRem.labelEn}
                            </span>
                          </div>
                        )
                      )}
                    </div>

                    {/* Alert indicators for pending QR requests / pending receipts */}
                    {!isOwnerAccount && (qrReqs.length > 0 || pendingRcpts.length > 0) && (
                      <div className="flex flex-wrap gap-1.5">
                        {qrReqs.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              billing &&
                              setQrUnlockModal({
                                billing,
                                requestId: qrReqs[0].id,
                                planName: qrReqs[0].planName,
                                amount: String(qrReqs[0].amount),
                                expiryMinutes: String(platformConfig?.defaultQrWindowMinutes || 45),
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <QrCode className="w-3 h-3" />
                            {lang === 'hi' ? 'QR अनुरोध' : 'QR Request'}: ₹{qrReqs[0].amount}
                          </button>
                        )}
                        {pendingRcpts.length > 0 && billing && (
                          <button
                            type="button"
                            onClick={() =>
                              setReceiptModal({
                                receipt: pendingRcpts[0],
                                billing,
                                durationDays: String(pendingRcpts[0].durationDays || 30),
                                note: '',
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            {lang === 'hi' ? 'रसीद जांचें' : 'Review Receipt'} (₹{pendingRcpts[0].amountPaid})
                          </button>
                        )}
                      </div>
                    )}

                    {/* Per-Admin Billing & Security Controls */}
                    {!isOwnerAccount && billing && (
                      <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50/50 dark:bg-slate-900/40">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase text-slate-500 mr-1">
                            {lang === 'hi' ? 'ट्रायल:' : 'Trial:'}
                          </span>
                          <button
                            type="button"
                            disabled={busyUid === acc.uid}
                            onClick={() => handleAdjustTrialQuick(billing, 7)}
                            className="px-2 py-1 rounded-md border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-950 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                          >
                            +7d
                          </button>
                          <button
                            type="button"
                            disabled={busyUid === acc.uid}
                            onClick={() => handleAdjustTrialQuick(billing, -3)}
                            className="px-2 py-1 rounded-md border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-950 text-[10px] font-bold text-rose-700 dark:text-rose-300 cursor-pointer"
                          >
                            -3d
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setTrialModal({
                                billing,
                                customDate: billing.trialEndsMs
                                  ? new Date(billing.trialEndsMs).toISOString().slice(0, 10)
                                  : new Date(nowMs + 14 * 86400000).toISOString().slice(0, 10),
                                reason: '',
                              })
                            }
                            className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[10px] font-bold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CalendarClock className="w-3 h-3" />
                            {lang === 'hi' ? 'तिथि' : 'Date'}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                          <span className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
                            {qrActive ? (
                              <Unlock className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Lock className="w-3 h-3 text-slate-400" />
                            )}
                            {qrActive
                              ? `${lang === 'hi' ? 'QR खुला' : 'QR ON'} (${billing.qrAccess.sessionCode})`
                              : lang === 'hi'
                              ? 'QR लॉक'
                              : 'QR Locked'}
                          </span>
                          <div className="flex gap-1.5">
                            {qrActive ? (
                              <button
                                type="button"
                                disabled={busyUid === acc.uid}
                                onClick={() => handleQrRevoke(billing)}
                                className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
                              >
                                {lang === 'hi' ? 'QR बंद करें' : 'Revoke QR'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyUid === acc.uid}
                                onClick={() =>
                                  setQrUnlockModal({
                                    billing,
                                    requestId: qrReqs[0]?.id || '',
                                    planName: qrReqs[0]?.planName || 'Manual Renewal',
                                    amount: String(qrReqs[0]?.amount || platformConfig?.plans[0]?.priceInr || 299),
                                    expiryMinutes: String(platformConfig?.defaultQrWindowMinutes || 45),
                                  })
                                }
                                className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold cursor-pointer"
                              >
                                {lang === 'hi' ? 'QR खोलें' : 'Unlock QR'}
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                          <span className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
                            <CreditCard className="w-3 h-3" />
                            {lang === 'hi' ? 'स्थिति' : 'Status'}
                          </span>
                          <select
                            value={billing.subscriptionStatus}
                            disabled={busyUid === acc.uid}
                            onChange={(e) =>
                              handleSubStatusChange(billing, e.target.value as SubscriptionStatus)
                            }
                            className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[10px] font-bold text-slate-800 dark:text-slate-200"
                          >
                            <option value="TRIAL_ACTIVE">TRIAL_ACTIVE</option>
                            <option value="ACTIVE_PAID">ACTIVE_PAID</option>
                            <option value="EXPIRED">EXPIRED</option>
                            <option value="SUSPENDED">SUSPENDED</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Account Action Row (existing features preserved) */}
                    {!isOwnerAccount && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {acc.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              disabled={busyUid === acc.uid}
                              onClick={() =>
                                setActionModal({ target: acc, kind: 'approve', note: acc.statusNote || '' })
                              }
                              className="flex-1 min-w-[100px] h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {lang === 'hi' ? 'Approve' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={busyUid === acc.uid}
                              onClick={() =>
                                setActionModal({ target: acc, kind: 'reject', note: '' })
                              }
                              className="flex-1 min-w-[100px] h-8 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              {lang === 'hi' ? 'Reject' : 'Reject'}
                            </button>
                          </>
                        )}
                        {acc.status === 'active' && (
                          <button
                            type="button"
                            disabled={busyUid === acc.uid}
                            onClick={() =>
                              setActionModal({ target: acc, kind: 'block', note: acc.statusNote || '' })
                            }
                            className="flex-1 h-8 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            {lang === 'hi' ? 'Block / रोकें' : 'Suspend / Block'}
                          </button>
                        )}
                        {acc.status === 'blocked' && (
                          <button
                            type="button"
                            disabled={busyUid === acc.uid}
                            onClick={() =>
                              setActionModal({ target: acc, kind: 'reactivate', note: '' })
                            }
                            className="flex-1 h-8 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {lang === 'hi' ? 'चालू करें' : 'Reactivate'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setActionModal({ target: acc, kind: 'note', note: acc.statusNote || '' })
                          }
                          className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          {lang === 'hi' ? 'नोट' : 'Note'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {(hasMoreAccounts || hasMoreRequests || hasMoreReceipts) && (
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 px-4 py-3">
              {hasMoreAccounts && onLoadMoreAccounts && (
                <button
                  type="button"
                  disabled={loadingMoreAccounts}
                  onClick={onLoadMoreAccounts}
                  className="h-9 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  {loadingMoreAccounts
                    ? lang === 'hi'
                      ? 'लोड हो रहा है...'
                      : 'Loading...'
                    : lang === 'hi'
                    ? 'और Admin खाते लोड करें (+200)'
                    : 'Load More Admins (+200)'}
                </button>
              )}
              {hasMoreRequests && onLoadMoreRequests && (
                <button
                  type="button"
                  disabled={loadingMoreRequests}
                  onClick={onLoadMoreRequests}
                  className="h-9 px-4 rounded-xl border border-blue-300 dark:border-blue-800 bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-300 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {loadingMoreRequests
                    ? lang === 'hi'
                      ? 'लोड हो रहा है...'
                      : 'Loading...'
                    : lang === 'hi'
                    ? 'और QR अनुरोध लोड करें'
                    : 'Load More QR Requests'}
                </button>
              )}
              {hasMoreReceipts && onLoadMoreReceipts && (
                <button
                  type="button"
                  disabled={loadingMoreReceipts}
                  onClick={onLoadMoreReceipts}
                  className="h-9 px-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-[#131A26] text-amber-800 dark:text-amber-300 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {loadingMoreReceipts
                    ? lang === 'hi'
                      ? 'लोड हो रहा है...'
                      : 'Loading...'
                    : lang === 'hi'
                    ? 'और रसीदें लोड करें (+60)'
                    : 'Load More Receipts (+60)'}
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* SECTION: GLOBAL SETTINGS & QR VAULT */}
      {section === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={handleSaveGlobalConfig}
            className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Settings className="w-4 h-4 text-blue-600" />
              {lang === 'hi' ? 'ग्लोबल ट्रायल व प्लान सेटिंग्स' : 'Global Trial & Plan Settings'}
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'hi' ? 'डिफ़ॉल्ट फ्री ट्रायल (दिन)' : 'Default Free Trial (days)'}
                </label>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={cfgTrialDays}
                  onChange={(e) => setCfgTrialDays(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'hi' ? 'QR खुलने का समय (मिनट)' : 'Default QR Window (mins)'}
                </label>
                <input
                  type="number"
                  min="5"
                  max="240"
                  value={cfgQrMins}
                  onChange={(e) => setCfgQrMins(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-sm"
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {lang === 'hi' ? 'सपोर्ट एवं संपर्क विवरण (Live Global)' : 'Support & Contact Details (Live Global)'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {lang === 'hi'
                    ? 'यहाँ बदली गई जानकारी Suspended / Blocked स्क्रीन, Trial Expired, Payment सहायता, Legal और Contact Us पेज पर अपने-आप अपडेट हो जाती है।'
                    : 'Changes saved here automatically update Suspended / Blocked screen, Trial Expired, Payment help, Legal footer, and Contact Us page.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {lang === 'hi' ? 'सपोर्ट नाम / टीम' : 'Support Contact Name'}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={cfgSupportName}
                    onChange={(e) => setCfgSupportName(e.target.value)}
                    placeholder={lang === 'hi' ? 'जैसे: GK Auto Ledger Support' : 'e.g. GK Auto Ledger Support'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {lang === 'hi' ? 'सहायता ईमेल' : 'Support Email'}
                  </label>
                  <input
                    type="email"
                    maxLength={180}
                    value={cfgSupportEmail}
                    onChange={(e) => setCfgSupportEmail(e.target.value)}
                    placeholder="support@example.com"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {lang === 'hi' ? 'सहायता कॉल नंबर' : 'Support Phone Number'}
                  </label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={cfgSupportPhone}
                    onChange={(e) => setCfgSupportPhone(e.target.value)}
                    placeholder="9928607893"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {lang === 'hi' ? 'WhatsApp नंबर (वैकल्पिक)' : 'WhatsApp Number (optional)'}
                  </label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={cfgSupportWhatsapp}
                    onChange={(e) => setCfgSupportWhatsapp(e.target.value)}
                    placeholder="9928607893"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={cfgAllowExport}
                onChange={(e) => setCfgAllowExport(e.target.checked)}
                className="rounded border-slate-300"
              />
              {lang === 'hi'
                ? 'ट्रायल समाप्ति पर केवल-पढ़ने योग्य डेटा बैकअप (JSON) की अनुमति दें'
                : 'Allow read-only JSON backup export when trial expires'}
            </label>

            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {lang === 'hi' ? 'भुगतान प्लान सूची' : 'Subscription Plans'}
              </p>
              {cfgPlans.map((p, idx) => (
                <div key={p.id} className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={p.name}
                    onChange={(e) => {
                      const next = [...cfgPlans];
                      next[idx] = { ...p, name: e.target.value };
                      setCfgPlans(next);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
                    placeholder="Name"
                  />
                  <input
                    type="number"
                    min="0"
                    value={p.priceInr}
                    onChange={(e) => {
                      const next = [...cfgPlans];
                      next[idx] = { ...p, priceInr: Number(e.target.value) || 0 };
                      setCfgPlans(next);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
                    placeholder="₹ Price"
                  />
                  <input
                    type="number"
                    min="1"
                    value={p.durationDays}
                    onChange={(e) => {
                      const next = [...cfgPlans];
                      next[idx] = { ...p, durationDays: Number(e.target.value) || 30 };
                      setCfgPlans(next);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
                    placeholder="Days"
                  />
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={cfgBusy}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {cfgBusy
                ? lang === 'hi' ? 'सेव हो रहा है...' : 'Saving...'
                : lang === 'hi' ? 'ग्लोबल सेटिंग्स सेव करें' : 'Save Global Settings'}
            </button>
          </form>

          {/* Gated Payment QR Vault */}
          <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-600" />
              {lang === 'hi' ? 'सुरक्षित भुगतान QR वॉल्ट' : 'Private Payment QR Vault'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {lang === 'hi'
                ? 'यह QR छवि डिफ़ॉल्ट रूप से सभी उपयोगकर्ताओं से छिपी रहती है। यह केवल उसी Admin को दिखेगी जिसके लिए आप इसे अस्थायी रूप से खोलेंगे।'
                : 'This QR image is blocked by Firestore rules for everyone except Super Admin or an Admin with an active, unexpired QR unlock window.'}
            </p>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'hi' ? 'भुगतान प्राप्तकर्ता का नाम' : 'Payee Label'}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={vaultPayeeLabel}
                  onChange={(e) => setVaultPayeeLabel(e.target.value)}
                  placeholder="e.g. GK Auto Ledger / UPI"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
                />
                {vaultQrDataUrl && (
                  <button
                    type="button"
                    disabled={vaultBusy}
                    onClick={handleSaveVaultLabel}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                  >
                    {lang === 'hi' ? 'अपडेट' : 'Update'}
                  </button>
                )}
              </div>
            </div>

            {vaultQrDataUrl ? (
              <div className="flex flex-col items-center rounded-2xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-4">
                <img
                  src={vaultQrDataUrl}
                  alt="Payment QR preview"
                  className="w-48 h-48 object-contain rounded-xl bg-white p-2 border border-slate-200"
                />
                <span className="mt-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  {lang === 'hi' ? 'QR वॉल्ट में सुरक्षित है' : 'QR stored securely in vault'}
                </span>
              </div>
            ) : (
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-4 text-xs text-amber-800 dark:text-amber-300 text-center">
                {lang === 'hi' ? 'अभी कोई भुगतान QR अपलोड नहीं किया गया है।' : 'No payment QR uploaded yet.'}
              </div>
            )}

            <label className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              {vaultBusy
                ? lang === 'hi' ? 'अपलोड हो रहा है...' : 'Uploading...'
                : vaultQrDataUrl
                ? lang === 'hi' ? 'QR छवि बदलें' : 'Replace QR Image'
                : lang === 'hi' ? 'QR छवि अपलोड करें' : 'Upload QR Image'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleUploadQrImage}
              />
            </label>
          </div>
        </div>
      )}

      {/* SECTION: IMMUTABLE & LEGACY AUDIT LOGS */}
      {section === 'logs' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setLogMode('immutable')}
                className={`px-3 py-1 rounded text-[11px] font-bold cursor-pointer ${
                  logMode === 'immutable'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {lang === 'hi' ? 'अपरिवर्तनीय सुरक्षा लॉग' : 'Billing & Security Logs'} ({immutableAuditLogs.length})
              </button>
              <button
                type="button"
                onClick={() => setLogMode('legacy')}
                className={`px-3 py-1 rounded text-[11px] font-bold cursor-pointer ${
                  logMode === 'legacy'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {lang === 'hi' ? 'अकाउंट लॉग' : 'Account Logs'} ({auditLogs.length})
              </button>
            </div>
          </div>

          {logMode === 'immutable' ? (
            <>
              <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <select
                  value={logActionFilter}
                  onChange={(e) => setLogActionFilter(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-xs"
                >
                  <option value="all">{lang === 'hi' ? 'सभी एक्शन' : 'All Actions'}</option>
                  {AUDIT_ACTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={logAdminIdFilter}
                  onChange={(e) => setLogAdminIdFilter(e.target.value)}
                  placeholder="Admin ID / Garage..."
                  className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-xs"
                />
                <input
                  type="date"
                  value={logDateFrom}
                  onChange={(e) => setLogDateFrom(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-xs"
                />
                <input
                  type="date"
                  value={logDateTo}
                  onChange={(e) => setLogDateTo(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-xs"
                />
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
                {filteredImmutableLogs.length === 0 ? (
                  <div className="py-12 text-center text-sm text-slate-500">
                    {lang === 'hi' ? 'कोई सुरक्षा ऑडिट लॉग नहीं मिला।' : 'No matching audit logs found.'}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredImmutableLogs.map((log) => (
                      <div key={log.logId} className="p-3.5 text-xs space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
                              {log.actionType}
                            </span>
                            <span className="font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                              {log.targetAdminId}
                            </span>
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {log.garageName}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-500">
                            {formatDateTime(log.timestampMs)} · {log.actorRole}
                          </span>
                        </div>
                        {log.details && Object.keys(log.details).length > 0 && (
                          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 break-all bg-slate-50 dark:bg-[#0B0F19] rounded-lg px-2.5 py-1.5">
                            {JSON.stringify(log.details)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
              {auditLogs.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  {lang === 'hi' ? 'अभी कोई ऑडिट लॉग नहीं है।' : 'No audit logs yet.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="p-3.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          <span className="uppercase font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 mr-1.5">
                            {log.action}
                          </span>
                          {log.targetName || log.targetEmail}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {log.targetEmail} · {log.targetGarageName}
                        </div>
                        {log.note && (
                          <div className="text-[11px] text-slate-700 dark:text-slate-300">{log.note}</div>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 shrink-0">
                        {formatDateTime(log.createdAt)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SECTION: ACCOUNT DELETION REQUESTS */}
      {section === 'deletions' && (
        <div className="space-y-3">
          <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 px-3.5 py-2.5 text-[11px] text-blue-900 dark:text-blue-200 leading-relaxed">
            <strong>{lang === 'hi' ? 'नोट:' : 'Note:'}</strong>{' '}
            {lang === 'hi'
              ? '"Delete Data & Complete" से उस गैराज का सारा Firestore डेटा स्थायी रूप से हट जाता है और अकाउंट/बिलिंग ब्लॉक हो जाते हैं। यदि यूज़र ने खुद 7 दिन बाद डिलीट नहीं किया हो, तो खाली Firebase Auth लॉगिन UID को Firebase Console → Authentication से हटाना होता है। ऑडिट लॉग व पेमेंट रसीद कानूनी रिकॉर्ड के रूप में सुरक्षित रहती हैं।'
              : '"Delete Data & Complete" permanently wipes all Firestore garage data and suspends the account/billing. If the user has not self-deleted their login after 7 days, remove the orphaned Auth UID from Firebase Console → Authentication. Audit logs and payment receipts stay retained for legal compliance.'}
          </div>

          {deletionRequests.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500">
              {lang === 'hi' ? 'अभी कोई अकाउंट डिलीशन अनुरोध नहीं है।' : 'No account deletion requests yet.'}
            </div>
          ) : (
            <div className="space-y-3">
              {deletionRequests.map((req) => {
                const draftNote = delNoteMap[req.id] ?? req.adminNote;
                const isBusy = delBusyId === req.id;
                const targetAccount = accounts.find((a) => a.uid === req.uid) || null;
                const targetBilling = billingMap[req.uid] || null;
                const effectiveNow = serverNowMs || Date.now();
                const countdown = req.scheduledDeleteAtMs
                  ? formatDeletionCountdown(req.scheduledDeleteAtMs, effectiveNow, lang)
                  : null;
                const isAccountBlocked = targetAccount?.status === 'blocked';
                const isBillingSuspended = targetBilling?.subscriptionStatus === 'SUSPENDED';

                const runSuspend = async () => {
                  setDelBusyId(req.id);
                  try {
                    if (targetBilling && !isBillingSuspended) {
                      await superAdminSetSubscriptionStatus({
                        actorUid,
                        billing: targetBilling,
                        nextStatus: 'SUSPENDED',
                        reason: draftNote || 'Suspended due to account deletion request',
                      });
                    } else if (targetAccount && !isAccountBlocked) {
                      await superAdminUpdateAccountStatus({
                        target: targetAccount,
                        newStatus: 'blocked',
                        action: 'block',
                        actorUid,
                        actorEmail,
                        note: draftNote || 'Suspended due to account deletion request',
                      });
                    }
                    onToast(
                      lang === 'hi'
                        ? 'अकाउंट तुरंत सस्पेंड / ब्लॉक कर दिया गया।'
                        : 'Account suspended / blocked immediately.'
                    );
                  } catch (err) {
                    onToast((err as Error)?.message || 'Suspend failed');
                  } finally {
                    setDelBusyId(null);
                  }
                };

                const runStopAndRestore = async () => {
                  setDelBusyId(req.id);
                  try {
                    await updateDeletionRequestStatus({
                      requestId: req.id,
                      status: 'rejected',
                      adminNote: draftNote || 'Deletion stopped and account restored by Super Admin',
                      reviewedByEmail: actorEmail,
                      clearCancelFlag: true,
                    });
                    if (targetBilling && isBillingSuspended) {
                      await superAdminSetSubscriptionStatus({
                        actorUid,
                        billing: targetBilling,
                        nextStatus:
                          targetBilling.paidEndsMs && targetBilling.paidEndsMs > effectiveNow
                            ? 'ACTIVE_PAID'
                            : 'TRIAL_ACTIVE',
                        reason: 'Restored after stopping deletion request',
                      });
                    } else if (targetAccount && isAccountBlocked) {
                      await superAdminUpdateAccountStatus({
                        target: targetAccount,
                        newStatus: 'active',
                        action: 'reactivate',
                        actorUid,
                        actorEmail,
                        note: 'Restored after stopping deletion request',
                      });
                    }
                    onToast(
                      lang === 'hi'
                        ? 'डिलीशन रोक दिया गया व अकाउंट बहाल किया गया।'
                        : 'Deletion stopped and account restored.'
                    );
                  } catch (err) {
                    onToast((err as Error)?.message || 'Restore failed');
                  } finally {
                    setDelBusyId(null);
                  }
                };

                const runStart7dLock = async () => {
                  setDelBusyId(req.id);
                  try {
                    await scheduleLegacyDeletionRequest({
                      requestId: req.id,
                      adminNote: draftNote || '7-day cooling-off lock started by Super Admin',
                      reviewedByEmail: actorEmail,
                    });
                    onToast(
                      lang === 'hi'
                        ? '7-दिन प्रतीक्षा लॉक शुरू हो गया।'
                        : '7-day cooling-off lock started.'
                    );
                  } catch (err) {
                    onToast((err as Error)?.message || 'Schedule failed');
                  } finally {
                    setDelBusyId(null);
                  }
                };

                return (
                  <div
                    key={req.id}
                    className={`rounded-2xl bg-white dark:bg-[#131A26] border p-4 space-y-2.5 text-xs ${
                      req.cancelRequested && req.status !== 'cancelled' && req.status !== 'rejected'
                        ? 'border-red-400 dark:border-red-700'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {/* Alert if user requested to stop deletion */}
                    {req.cancelRequested && req.status !== 'cancelled' && req.status !== 'rejected' && (
                      <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 px-3 py-2 text-red-800 dark:text-red-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <strong>
                            {lang === 'hi'
                              ? 'चेतावनी: यूज़र ने डिलीशन रोकने की request की है!'
                              : 'ALERT: User requested to STOP deletion!'}
                          </strong>
                          {req.cancelRequestNote ? ` — ${req.cancelRequestNote}` : ''}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {req.garageName || req.displayName || req.email}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 truncate">
                          {req.email} · {req.role.toUpperCase()} ·{' '}
                          {req.scope === 'garage_and_account' ? 'Garage + Account' : 'Staff Only'}
                        </div>
                        <div className="text-slate-700 dark:text-slate-300">
                          <strong>{lang === 'hi' ? 'कारण:' : 'Reason:'}</strong> {req.reason}
                          {req.notes ? ` — ${req.notes}` : ''}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              req.emailVerified
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            <Mail className="w-3 h-3" />
                            {req.emailVerified ? 'Email ✓' : req.phoneOtpVerified ? 'Email —' : 'Legacy'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              req.reauthVerified
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            <ShieldCheck className="w-3 h-3" />
                            {req.reauthVerified ? 'Re-Auth ✓' : 'No Re-Auth'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              req.phoneOtpVerified
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            <Smartphone className="w-3 h-3" />
                            {req.phoneOtpVerified ? 'OTP ✓' : 'No OTP'}
                          </span>
                          {countdown && req.status === 'scheduled' && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                countdown.ready
                                  ? 'bg-red-600 text-white'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                              }`}
                            >
                              <Clock className="w-3 h-3" />
                              {countdown.ready ? 'READY TO DELETE' : countdown.label}
                            </span>
                          )}
                          {req.dataPurged && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-600 text-white">
                              DATA PURGED ✓
                            </span>
                          )}
                          {req.authDeletedBySelf && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-600 text-white">
                              AUTH DELETED BY USER
                            </span>
                          )}
                          {isAccountBlocked && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                              ACCOUNT BLOCKED
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                          req.status === 'pending'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                            : req.status === 'scheduled'
                            ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200'
                            : req.status === 'in_review'
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                            : req.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>

                    {req.status !== 'cancelled' && req.status !== 'rejected' && (
                      <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <input
                          type="text"
                          value={draftNote}
                          onChange={(e) =>
                            setDelNoteMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder={lang === 'hi' ? 'समीक्षा नोट लिखें...' : 'Review note...'}
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-xs"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          {req.status === 'pending' && !req.scheduledDeleteAtMs && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runStart7dLock()}
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-semibold cursor-pointer"
                            >
                              <Clock className="w-3.5 h-3.5" />
                              <span>{lang === 'hi' ? '7d लॉक शुरू करें' : 'Start 7d Lock'}</span>
                            </button>
                          )}

                          {(targetAccount || targetBilling) && (!isAccountBlocked || !isBillingSuspended) && !req.dataPurged && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runSuspend()}
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-semibold cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>{lang === 'hi' ? 'अकाउंट सस्पेंड करें' : 'Suspend Account'}</span>
                            </button>
                          )}

                          {!req.dataPurged && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runStopAndRestore()}
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold cursor-pointer"
                            >
                              <Undo2 className="w-3.5 h-3.5" />
                              <span>{lang === 'hi' ? 'रोकें / बहाल करें' : 'Stop / Restore'}</span>
                            </button>
                          )}

                          {!req.dataPurged && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setPurgeConfirmReq(req)}
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white font-bold cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>
                                {lang === 'hi' ? 'डेटा मिटाएं व पूर्ण करें' : 'Delete Data & Complete'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(purgeConfirmReq)}
        title={
          lang === 'hi'
            ? 'स्थायी रूप से डेटा डिलीट करें?'
            : 'Permanently Delete Garage Data?'
        }
        message={
          purgeConfirmReq
            ? lang === 'hi'
              ? `क्या आप वाकई "${purgeConfirmReq.garageName || purgeConfirmReq.email}" का सारा Firestore वर्कशॉप डेटा (entries, bills, payments, staff, reminders, parts) स्थायी रूप से मिटाना और अकाउंट ब्लॉक करना चाहते हैं? इसे वापस नहीं लाया जा सकता।${
                  purgeConfirmReq.scheduledDeleteAtMs &&
                  (serverNowMs || Date.now()) < purgeConfirmReq.scheduledDeleteAtMs
                    ? ' (ध्यान दें: 7 दिन की प्रतीक्षा अवधि अभी पूरी नहीं हुई है!)'
                    : ''
                }`
              : `Permanently delete ALL Firestore workshop data (entries, bills, payments, staff, reminders, parts) and block "${purgeConfirmReq.garageName || purgeConfirmReq.email}"? This cannot be undone.${
                  purgeConfirmReq.scheduledDeleteAtMs &&
                  (serverNowMs || Date.now()) < purgeConfirmReq.scheduledDeleteAtMs
                    ? ' (Warning: the 7-day cooling-off window has NOT finished yet!)'
                    : ''
                }`
            : ''
        }
        confirmLabel={lang === 'hi' ? 'हाँ, स्थायी मिटाएं' : 'Yes, Delete Data'}
        cancelLabel={lang === 'hi' ? 'रद्द करें' : 'Cancel'}
        onCancel={() => setPurgeConfirmReq(null)}
        onConfirm={async () => {
          if (!purgeConfirmReq) return;
          const req = purgeConfirmReq;
          setPurgeConfirmReq(null);
          setDelBusyId(req.id);
          try {
            let deletedDocs = 0;
            let purgeOk = true;
            if (req.scope === 'garage_and_account') {
              const res = await purgeGarageFirestoreData(req.uid, 'super_admin');
              deletedDocs = res.deletedDocs;
              purgeOk = res.fullyPurged || res.failedCollections.length === 0;
            }
            const targetAccount = accounts.find((a) => a.uid === req.uid) || null;
            const targetBilling = billingMap[req.uid] || null;
            if (targetBilling && targetBilling.subscriptionStatus !== 'SUSPENDED') {
              await superAdminSetSubscriptionStatus({
                actorUid,
                billing: targetBilling,
                nextStatus: 'SUSPENDED',
                reason: 'Data purged per account deletion request',
              });
            } else if (targetAccount && targetAccount.status !== 'blocked') {
              await superAdminUpdateAccountStatus({
                target: targetAccount,
                newStatus: 'blocked',
                action: 'block',
                actorUid,
                actorEmail,
                note: 'Data purged per account deletion request',
              });
            }
            const draftNote = delNoteMap[req.id] ?? req.adminNote;
            await updateDeletionRequestStatus({
              requestId: req.id,
              status: 'completed',
              adminNote:
                draftNote ||
                `Data purged (${deletedDocs} docs deleted) & account blocked by Super Admin`,
              reviewedByEmail: actorEmail,
              dataPurged: purgeOk,
              dataPurgedAtMs: Date.now(),
            });
            onToast(
              lang === 'hi'
                ? `डेटा डिलीट पूर्ण (${deletedDocs} रिकॉर्ड हटे) व अकाउंट ब्लॉक किया गया।`
                : `Data purged (${deletedDocs} docs deleted) and account blocked.`
            );
          } catch (err) {
            onToast((err as Error)?.message || 'Purge failed');
          } finally {
            setDelBusyId(null);
          }
        }}
      />

      {/* MODAL: Legacy Account Action */}
      {actionModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          onClick={() => setActionModal(null)}
        >
          <form
            onSubmit={handleConfirmAction}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {actionModal.kind === 'approve'
                ? 'Approve Account'
                : actionModal.kind === 'reject'
                ? 'Reject Request'
                : actionModal.kind === 'block'
                ? 'Suspend / Block Account'
                : actionModal.kind === 'reactivate'
                ? 'Reactivate Account'
                : 'Update Status Note'}
            </h3>
            <textarea
              rows={3}
              maxLength={280}
              value={actionModal.note}
              onChange={(e) => setActionModal({ ...actionModal, note: e.target.value })}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2 text-xs"
              placeholder={lang === 'hi' ? 'कारण / नोट (वैकल्पिक)' : 'Reason / note (optional)'}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busyUid === actionModal.target.uid}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                {busyUid === actionModal.target.uid ? '...' : lang === 'hi' ? 'पुष्टि करें' : 'Confirm'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Adjust Trial Custom Date */}
      {trialModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          onClick={() => setTrialModal(null)}
        >
          <form
            onSubmit={handleAdjustTrialSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {lang === 'hi' ? 'ट्रायल समाप्ति तिथि बदलें' : 'Adjust Trial End Date'}
            </h3>
            <p className="text-xs font-mono text-blue-600 dark:text-blue-400">
              {trialModal.billing.adminId} · {trialModal.billing.garageName}
            </p>
            <input
              type="date"
              required
              value={trialModal.customDate}
              onChange={(e) => setTrialModal({ ...trialModal, customDate: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-sm"
            />
            <input
              type="text"
              value={trialModal.reason}
              onChange={(e) => setTrialModal({ ...trialModal, reason: e.target.value })}
              placeholder={lang === 'hi' ? 'कारण (वैकल्पिक)' : 'Reason (optional)'}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTrialModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busyUid === trialModal.billing.adminUid}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'hi' ? 'सेव करें' : 'Save Date'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Unlock QR for Specific Admin */}
      {qrUnlockModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          onClick={() => setQrUnlockModal(null)}
        >
          <form
            onSubmit={handleQrUnlockSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {lang === 'hi' ? 'इस Admin के लिए QR खोलें' : 'Unlock Payment QR'}
            </h3>
            <p className="text-xs font-mono text-blue-600 dark:text-blue-400">
              {qrUnlockModal.billing.adminId} · {qrUnlockModal.billing.garageName}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'hi' ? 'समय सीमा (मिनट)' : 'Expiry (mins)'}
                </label>
                <input
                  type="number"
                  min="5"
                  max="240"
                  value={qrUnlockModal.expiryMinutes}
                  onChange={(e) => setQrUnlockModal({ ...qrUnlockModal, expiryMinutes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'hi' ? 'राशि (₹)' : 'Amount (₹)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={qrUnlockModal.amount}
                  onChange={(e) => setQrUnlockModal({ ...qrUnlockModal, amount: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-sm"
                />
              </div>
            </div>
            <input
              type="text"
              value={qrUnlockModal.planName}
              onChange={(e) => setQrUnlockModal({ ...qrUnlockModal, planName: e.target.value })}
              placeholder="Plan Name"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQrUnlockModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busyUid === qrUnlockModal.billing.adminUid}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'hi' ? 'QR अनलॉक करें' : 'Unlock QR'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Review Payment Receipt */}
      {receiptModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 overflow-y-auto"
          onClick={() => setReceiptModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {lang === 'hi' ? 'भुगतान रसीद सत्यापन' : 'Verify Payment Receipt'}
                </h3>
                <p className="text-xs font-mono text-blue-600 dark:text-blue-400">
                  {receiptModal.receipt.adminId} · {receiptModal.receipt.garageName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] p-3 text-xs space-y-1 font-mono">
              <div>UTR: <strong>{receiptModal.receipt.utrRef}</strong></div>
              <div>Amount: <strong>₹{receiptModal.receipt.amountPaid}</strong> · {receiptModal.receipt.planName}</div>
              <div className="text-[10px] text-slate-500">
                Submitted: {formatDateTime(receiptModal.receipt.createdAtMs)}
              </div>
            </div>

            {receiptModal.receipt.fileMimeType === 'application/pdf' ? (
              <a
                href={receiptModal.receipt.fileDataUrl}
                download={receiptModal.receipt.fileName || 'receipt.pdf'}
                className="flex items-center justify-center gap-2 rounded-xl border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-4 py-3 text-xs font-bold text-blue-700 dark:text-blue-300"
              >
                <FileText className="w-4 h-4" />
                {lang === 'hi' ? 'PDF रसीद डाउनलोड कर देखें' : 'Download PDF Receipt to Inspect'}
              </a>
            ) : (
              <img
                src={receiptModal.receipt.fileDataUrl}
                alt="Payment receipt"
                className="w-full max-h-72 object-contain rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100"
              />
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'hi' ? 'सक्रियण अवधि (दिन)' : 'Activate Days'}
                </label>
                <input
                  type="number"
                  min="1"
                  max="1825"
                  value={receiptModal.durationDays}
                  onChange={(e) => setReceiptModal({ ...receiptModal, durationDays: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'hi' ? 'नोट / अस्वीकृति कारण' : 'Note / Reject Reason'}
                </label>
                <input
                  type="text"
                  value={receiptModal.note}
                  onChange={(e) => setReceiptModal({ ...receiptModal, note: e.target.value })}
                  placeholder={lang === 'hi' ? 'वैकल्पिक...' : 'Optional...'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={busyUid === receiptModal.billing.adminUid}
                onClick={handleRejectReceipt}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'hi' ? 'अस्वीकार (Reject)' : 'Reject'}
              </button>
              <button
                type="button"
                disabled={busyUid === receiptModal.billing.adminUid}
                onClick={handleApproveReceipt}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'hi' ? 'स्वीकृत और सक्रिय करें' : 'Approve & Activate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
