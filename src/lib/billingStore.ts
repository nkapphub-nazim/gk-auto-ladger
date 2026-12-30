import {
  collection,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { fetchTrustedServerTime, getDeviceMeta, tsToMs } from './serverClock';
import type {
  AppAccount,
  AuditActionType,
  AuditActorRole,
  AuditLogEntry,
  BillingAccount,
  PaymentQrVaultDoc,
  PaymentReceiptDoc,
  PaymentRequestDoc,
  PlatformConfig,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../types/garage';

const clean = (val: string | null | undefined, max = 160): string =>
  (val || '').trim().slice(0, max);

export const DEFAULT_PLANS: SubscriptionPlan[] = [
  {
    id: 'monthly',
    name: 'Monthly Plan',
    nameHi: 'मासिक प्लान',
    durationDays: 30,
    priceInr: 299,
    description: '30 days full garage access',
  },
  {
    id: 'quarterly',
    name: 'Quarterly Plan',
    nameHi: '3 माह प्लान',
    durationDays: 90,
    priceInr: 799,
    description: '90 days full garage access',
  },
  {
    id: 'annual',
    name: 'Annual Pro',
    nameHi: 'वार्षिक प्रो प्लान',
    durationDays: 365,
    priceInr: 2499,
    description: '365 days best-value access',
  },
];

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  defaultTrialDays: 14,
  defaultQrWindowMinutes: 45,
  plans: DEFAULT_PLANS,
  supportName: 'Nazim Khan',
  supportEmail: 'gkcargarage@gmail.com',
  supportPhone: '9928607893',
  supportWhatsapp: '9928607893',
  allowExpiredExport: true,
};

function genRandomDigits(count = 6): string {
  let out = '';
  const arr = new Uint8Array(count);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    for (let i = 0; i < count; i++) out += String(arr[i] % 10);
  } else {
    for (let i = 0; i < count; i++) out += String(Math.floor(Math.random() * 10));
  }
  return out;
}

export function genBillingId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateSessionCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(6);
  let out = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    for (let i = 0; i < 6; i++) out += chars[arr[i] % chars.length];
  } else {
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  }
  return `QR-${out}`;
}

/**
 * Generates a unique, immutable Admin ID (GK-ADM-XXXXXX) checked against adminIdIndex.
 */
export async function pickUniqueAdminId(): Promise<string> {
  for (let i = 0; i < 12; i++) {
    const candidate = `GK-ADM-${genRandomDigits(6)}`;
    try {
      const snap = await getDoc(doc(db, 'adminIdIndex', candidate));
      if (!snap.exists()) return candidate;
    } catch {
      return candidate;
    }
  }
  return `GK-ADM-${String(Date.now()).slice(-6)}`;
}

/**
 * Normalizes a Firestore BillingAccount document so numeric ms timestamps are always ready for UI.
 */
export function normalizeBillingAccount(raw: BillingAccount): BillingAccount {
  const trialStartMs = tsToMs(raw.trialStartAt) ?? raw.trialStartMs ?? undefined;
  const trialEndsMs = tsToMs(raw.trialEndsAt) ?? raw.trialEndsMs ?? undefined;
  const paidEndsMs = tsToMs(raw.paidEndsAt) ?? raw.paidEndsMs ?? null;
  const maxSeenServerMs = Math.max(
    tsToMs(raw.maxSeenServerTime) ?? 0,
    tsToMs(raw.lastTrustedServerTime) ?? 0,
    raw.maxSeenServerMs ?? 0
  );
  const qrExpiresMs = tsToMs(raw.qrAccess?.expiresAt) ?? raw.qrAccess?.expiresAtMs ?? null;

  return {
    ...raw,
    trialStartMs,
    trialEndsMs,
    paidEndsMs,
    maxSeenServerMs,
    qrAccess: {
      enabled: Boolean(raw.qrAccess?.enabled),
      requestId: raw.qrAccess?.requestId || '',
      requestedPlan: raw.qrAccess?.requestedPlan || '',
      requestedAmount: Number(raw.qrAccess?.requestedAmount) || 0,
      expiresAtMs: qrExpiresMs,
      expiresAt: raw.qrAccess?.expiresAt ?? null,
      sessionCode: raw.qrAccess?.sessionCode || '',
      updatedAt: raw.qrAccess?.updatedAt ?? null,
    },
  };
}

/**
 * Appends an immutable audit log entry to /auditLogs/{logId} with serverTimestamp().
 */
export function buildAuditLogDoc(params: {
  actorUid: string;
  actorRole: AuditActorRole;
  targetAdminUid: string;
  targetAdminId: string;
  garageName: string;
  actionType: AuditActionType;
  details?: Record<string, unknown>;
}): { ref: ReturnType<typeof doc>; data: Record<string, unknown> } {
  const logId = genBillingId('log');
  const ref = doc(db, 'auditLogs', logId);
  const safeDetails = Object.fromEntries(
    Object.entries(params.details || {}).filter(([, value]) => value !== undefined)
  );
  return {
    ref,
    data: {
      logId,
      timestamp: serverTimestamp(),
      actorUid: clean(params.actorUid, 128),
      actorRole: params.actorRole,
      targetAdminUid: clean(params.targetAdminUid, 128),
      targetAdminId: clean(params.targetAdminId, 32) || 'GK-ADM-000000',
      garageName: clean(params.garageName, 120),
      actionType: params.actionType,
      details: safeDetails,
      deviceMeta: getDeviceMeta(),
    },
  };
}

export async function writeAuditLog(params: {
  actorUid: string;
  actorRole: AuditActorRole;
  targetAdminUid: string;
  targetAdminId: string;
  garageName: string;
  actionType: AuditActionType;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    const { ref, data } = buildAuditLogDoc(params);
    await setDoc(ref, data);
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

/**
 * Read global platform config (safe public fields only — NO QR/bank secrets).
 */
export async function getPlatformConfig(): Promise<PlatformConfig> {
  try {
    const snap = await getDoc(doc(db, 'platformConfig', 'global'));
    if (!snap.exists()) return DEFAULT_PLATFORM_CONFIG;
    const d = snap.data() as Partial<PlatformConfig>;
    return {
      defaultTrialDays: Math.max(1, Math.min(365, Number(d.defaultTrialDays) || DEFAULT_PLATFORM_CONFIG.defaultTrialDays)),
      defaultQrWindowMinutes: Math.max(5, Math.min(240, Number(d.defaultQrWindowMinutes) || DEFAULT_PLATFORM_CONFIG.defaultQrWindowMinutes)),
      plans: Array.isArray(d.plans) && d.plans.length > 0 ? d.plans : DEFAULT_PLANS,
      supportName: typeof d.supportName === 'string' ? clean(d.supportName, 80) : DEFAULT_PLATFORM_CONFIG.supportName,
      supportEmail: clean(d.supportEmail, 180) || DEFAULT_PLATFORM_CONFIG.supportEmail,
      supportPhone: clean(d.supportPhone, 40) || DEFAULT_PLATFORM_CONFIG.supportPhone,
      supportWhatsapp:
        typeof d.supportWhatsapp === 'string'
          ? clean(d.supportWhatsapp, 40)
          : clean(d.supportPhone, 40) || DEFAULT_PLATFORM_CONFIG.supportWhatsapp,
      allowExpiredExport: d.allowExpiredExport !== false,
      updatedAt: d.updatedAt,
      updatedByUid: d.updatedByUid,
    };
  } catch {
    return DEFAULT_PLATFORM_CONFIG;
  }
}

export function subscribePlatformConfig(onUpdate: (cfg: PlatformConfig) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'platformConfig', 'global'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(DEFAULT_PLATFORM_CONFIG);
        return;
      }
      const d = snap.data() as Partial<PlatformConfig>;
      onUpdate({
        defaultTrialDays: Math.max(1, Math.min(365, Number(d.defaultTrialDays) || DEFAULT_PLATFORM_CONFIG.defaultTrialDays)),
        defaultQrWindowMinutes: Math.max(5, Math.min(240, Number(d.defaultQrWindowMinutes) || DEFAULT_PLATFORM_CONFIG.defaultQrWindowMinutes)),
        plans: Array.isArray(d.plans) && d.plans.length > 0 ? d.plans : DEFAULT_PLANS,
        supportName: typeof d.supportName === 'string' ? clean(d.supportName, 80) : DEFAULT_PLATFORM_CONFIG.supportName,
        supportEmail: clean(d.supportEmail, 180) || DEFAULT_PLATFORM_CONFIG.supportEmail,
        supportPhone: clean(d.supportPhone, 40) || DEFAULT_PLATFORM_CONFIG.supportPhone,
        supportWhatsapp:
          typeof d.supportWhatsapp === 'string'
            ? clean(d.supportWhatsapp, 40)
            : clean(d.supportPhone, 40) || DEFAULT_PLATFORM_CONFIG.supportWhatsapp,
        allowExpiredExport: d.allowExpiredExport !== false,
        updatedAt: d.updatedAt,
        updatedByUid: d.updatedByUid,
      });
    },
    () => onUpdate(DEFAULT_PLATFORM_CONFIG)
  );
}

/**
 * Super Admin updates global defaults (defaultTrialDays, QR window, plans, support contacts, export permission).
 */
export async function superAdminSavePlatformConfig(params: {
  actorUid: string;
  config: PlatformConfig;
  previousDefaultTrialDays: number;
}): Promise<void> {
  const { actorUid, config, previousDefaultTrialDays } = params;
  const days = Math.max(1, Math.min(365, Math.round(Number(config.defaultTrialDays) || 14)));
  const qrMins = Math.max(5, Math.min(240, Math.round(Number(config.defaultQrWindowMinutes) || 45)));
  const payload = {
    defaultTrialDays: days,
    defaultQrWindowMinutes: qrMins,
    plans: config.plans.slice(0, 6).map((p) => ({
      id: clean(p.id, 32) || genBillingId('plan'),
      name: clean(p.name, 60),
      nameHi: clean(p.nameHi, 60) || clean(p.name, 60),
      durationDays: Math.max(1, Math.min(1825, Math.round(Number(p.durationDays) || 30))),
      priceInr: Math.max(0, Math.round(Number(p.priceInr) || 0)),
      description: clean(p.description, 160),
    })),
    supportName: clean(config.supportName, 80),
    supportEmail: clean(config.supportEmail, 180) || DEFAULT_PLATFORM_CONFIG.supportEmail,
    supportPhone: clean(config.supportPhone, 40),
    supportWhatsapp: clean(config.supportWhatsapp, 40),
    allowExpiredExport: config.allowExpiredExport !== false,
    updatedAt: serverTimestamp(),
    updatedByUid: actorUid,
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'platformConfig', 'global'), payload);
    if (days !== previousDefaultTrialDays) {
      const log = buildAuditLogDoc({
        actorUid,
        actorRole: 'SUPER_ADMIN',
        targetAdminUid: actorUid,
        targetAdminId: 'GLOBAL',
        garageName: 'Platform Config',
        actionType: 'DEFAULT_TRIAL_UPDATED',
        details: {
          previousDefaultTrialDays,
          newDefaultTrialDays: days,
          qrWindowMinutes: qrMins,
        },
      });
      batch.set(log.ref, log.data);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'platformConfig/global');
  }
}

/**
 * Super Admin uploads/updates the private payment QR image in paymentQrVault/current.
 * Never readable by regular Admins unless qrAccess.enabled == true && expiresAt > request.time.
 */
export async function superAdminSaveQrVault(params: {
  actorUid: string;
  qrImageDataUrl: string;
  payeeLabel: string;
}): Promise<void> {
  if (params.qrImageDataUrl.length > 500_000) {
    throw new Error('QR image is too large. Please upload a smaller image (under 350 KB).');
  }
  try {
    await setDoc(doc(db, 'paymentQrVault', 'current'), {
      qrImageDataUrl: params.qrImageDataUrl,
      payeeLabel: clean(params.payeeLabel, 100),
      updatedAt: serverTimestamp(),
      updatedByUid: params.actorUid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'paymentQrVault/current');
  }
}

export async function fetchGatedQrVault(): Promise<PaymentQrVaultDoc | null> {
  try {
    const snap = await getDocFromServer(doc(db, 'paymentQrVault', 'current'));
    if (!snap.exists()) return null;
    return snap.data() as PaymentQrVaultDoc;
  } catch (err) {
    console.warn('Gated QR fetch denied or unavailable:', err);
    return null;
  }
}

export function subscribeBillingAccount(
  adminUid: string,
  onUpdate: (billing: BillingAccount | null, loading: boolean) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'billingAccounts', adminUid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null, false);
        return;
      }
      onUpdate(normalizeBillingAccount(snap.data() as BillingAccount), false);
    },
    () => onUpdate(null, false)
  );
}

function isBillingMissingIndexError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = String((err as { message?: string })?.message || '').toLowerCase();
  return code === 'failed-precondition' || msg.includes('requires an index');
}

export function subscribeAllBillingAccounts(
  onUpdate: (map: Record<string, BillingAccount>) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'billingAccounts'), orderBy(documentId()), limit(500)),
    (snap) => {
      const map: Record<string, BillingAccount> = {};
      snap.forEach((d) => {
        const data = normalizeBillingAccount(d.data() as BillingAccount);
        map[data.adminUid || d.id] = data;
      });
      onUpdate(map);
    },
    () => onUpdate({})
  );
}

/**
 * Fetches billing docs for specific Admin UIDs (used when paginated Admin lists exceed 500 accounts).
 */
export async function fetchBillingAccountsForUids(
  uids: string[]
): Promise<Record<string, BillingAccount>> {
  const unique = Array.from(new Set(uids.map((u) => u.trim()).filter(Boolean)));
  const out: Record<string, BillingAccount> = {};
  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30);
    try {
      const snap = await getDocs(
        query(collection(db, 'billingAccounts'), where(documentId(), 'in', chunk))
      );
      snap.forEach((d) => {
        const data = normalizeBillingAccount(d.data() as BillingAccount);
        out[data.adminUid || d.id] = data;
      });
    } catch {
      // Skip failing chunk gracefully
    }
  }
  return out;
}

/**
 * Exact server-side counts for Super Admin QR & Receipt KPI cards via getCountFromServer.
 */
export async function fetchSuperAdminBillingCounts(): Promise<{
  qrPendingCount?: number;
  receiptPendingCount?: number;
}> {
  const out: { qrPendingCount?: number; receiptPendingCount?: number } = {};
  await Promise.all([
    getCountFromServer(query(collection(db, 'paymentRequests'), where('status', '==', 'pending')))
      .then((s) => {
        out.qrPendingCount = s.data().count;
      })
      .catch(() => undefined),
    getCountFromServer(
      query(collection(db, 'paymentReceipts'), where('status', '==', 'under_verification'))
    )
      .then((s) => {
        out.receiptPendingCount = s.data().count;
      })
      .catch(() => undefined),
  ]);
  return out;
}

/**
 * Ensures a billingAccounts/{adminUid} record exists (for brand-new Admins AND legacy Admins).
 * Uses Firestore serverTimestamp() + authoritative network time so trial bounds cannot be forged.
 */
export async function ensureBillingAccountForAdmin(
  account: AppAccount,
  options?: { isNewSignup?: boolean; isOwnerSuperAdmin?: boolean; actorUid?: string }
): Promise<BillingAccount> {
  const ref = doc(db, 'billingAccounts', account.uid);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return normalizeBillingAccount(existing.data() as BillingAccount);
    }
  } catch {
    // Continue to initialize
  }

  const effectiveActorUid = options?.actorUid || account.uid;
  const isBackfillBySuperAdmin = Boolean(options?.actorUid && options.actorUid !== account.uid);

  const [cfg, clock, adminId] = await Promise.all([
    getPlatformConfig(),
    fetchTrustedServerTime(effectiveActorUid, 0),
    pickUniqueAdminId(),
  ]);

  const trialDays = options?.isOwnerSuperAdmin ? 3650 : Math.max(1, Math.min(365, cfg.defaultTrialDays));
  const trialEndsMs = clock.serverMs + trialDays * 24 * 60 * 60 * 1000;
  const status: SubscriptionStatus = options?.isOwnerSuperAdmin ? 'ACTIVE_PAID' : 'TRIAL_ACTIVE';

  const docData: Record<string, unknown> = {
    adminUid: account.uid,
    adminId,
    garageName: clean(account.garageName, 120) || 'GK Auto Ledger',
    ownerName: clean(account.displayName, 120) || 'Garage Admin',
    email: clean(account.email, 180),
    phone: clean(account.phone, 40),
    subscriptionStatus: status,
    planName: options?.isOwnerSuperAdmin ? 'Super Admin (Owner)' : `Free Trial (${trialDays} days)`,
    trialDaysGranted: trialDays,
    trialStartAt: serverTimestamp(),
    trialEndsAt: Timestamp.fromMillis(trialEndsMs),
    paidEndsAt: null,
    onboardingChoice: options?.isNewSignup && !options?.isOwnerSuperAdmin ? '' : 'trial',
    lastTrustedServerTime: serverTimestamp(),
    maxSeenServerTime: serverTimestamp(),
    clockSkewDetected: clock.skewDetected,
    clockSkewMs: Math.round(clock.skewMs),
    latestReceiptStatus: 'none',
    latestReceiptId: '',
    latestReceiptNote: '',
    qrAccess: {
      enabled: false,
      requestId: '',
      requestedPlan: '',
      requestedAmount: 0,
      expiresAt: null,
      sessionCode: '',
      updatedAt: null,
    },
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(ref, docData);
    batch.set(doc(db, 'adminIdIndex', adminId), {
      adminId,
      adminUid: account.uid,
      createdAt: serverTimestamp(),
    });
    const log = buildAuditLogDoc({
      actorUid: effectiveActorUid,
      actorRole: options?.isOwnerSuperAdmin || isBackfillBySuperAdmin ? 'SUPER_ADMIN' : 'SYSTEM',
      targetAdminUid: account.uid,
      targetAdminId: adminId,
      garageName: account.garageName,
      actionType: 'TRIAL_STARTED',
      details: {
        trialDaysGranted: options?.isOwnerSuperAdmin ? 'unlimited' : trialDays,
        trialEndsAt: options?.isOwnerSuperAdmin ? 'unlimited' : new Date(trialEndsMs).toISOString(),
        isLegacyInit: !options?.isNewSignup,
      },
    });
    batch.set(log.ref, log.data);
    await batch.commit();

    return normalizeBillingAccount({
      ...(docData as unknown as BillingAccount),
      trialStartMs: clock.serverMs,
      trialEndsMs,
      paidEndsMs: null,
      maxSeenServerMs: clock.serverMs,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `billingAccounts/${account.uid}`);
  }
}

/**
 * Admin selects "Start Free Trial" or "Pay Now" on post-signup onboarding screen.
 */
export async function recordOnboardingChoice(
  adminUid: string,
  choice: 'trial' | 'pay_now'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'billingAccounts', adminUid), {
      onboardingChoice: choice,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `billingAccounts/${adminUid}`);
  }
}

/**
 * Records a clock tamper / skew telemetry check and logs CLOCK_TAMPER_DETECTED when skew is real.
 */
export async function recordClockHealthCheck(params: {
  billing: BillingAccount;
  skewDetected: boolean;
  skewMs: number;
  deviceMs: number;
  serverMs: number;
}): Promise<void> {
  const { billing, skewDetected, skewMs, deviceMs, serverMs } = params;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'billingAccounts', billing.adminUid), {
      lastTrustedServerTime: serverTimestamp(),
      maxSeenServerTime: serverTimestamp(),
      clockSkewDetected: skewDetected,
      clockSkewMs: Math.round(skewMs),
      updatedAt: serverTimestamp(),
    });
    if (skewDetected) {
      const log = buildAuditLogDoc({
        actorUid: billing.adminUid,
        actorRole: 'SYSTEM',
        targetAdminUid: billing.adminUid,
        targetAdminId: billing.adminId,
        garageName: billing.garageName,
        actionType: 'CLOCK_TAMPER_DETECTED',
        details: {
          deviceTime: new Date(deviceMs).toISOString(),
          serverTime: new Date(serverMs).toISOString(),
          skewMinutes: Math.round(skewMs / 60000),
        },
      });
      batch.set(log.ref, log.data);
    }
    await batch.commit();
  } catch {
    // Non-fatal telemetry write
  }
}

/**
 * Admin submits a "Request QR Access" purchase request linked to their Admin ID.
 */
export async function requestQrAccess(params: {
  billing: BillingAccount;
  plan: SubscriptionPlan;
}): Promise<PaymentRequestDoc> {
  const { billing, plan } = params;
  const reqId = genBillingId('qrreq');
  const nowMs = Date.now();
  const payload = {
    id: reqId,
    adminUid: billing.adminUid,
    adminId: billing.adminId,
    garageName: clean(billing.garageName, 120),
    ownerName: clean(billing.ownerName, 120),
    phone: clean(billing.phone, 40),
    email: clean(billing.email, 180),
    planId: clean(plan.id, 32),
    planName: clean(plan.name, 60),
    amount: Math.max(0, Number(plan.priceInr) || 0),
    durationDays: Math.max(1, Number(plan.durationDays) || 30),
    status: 'pending' as const,
    createdAt: serverTimestamp(),
    createdAtMs: nowMs,
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'paymentRequests', reqId), payload);
    const log = buildAuditLogDoc({
      actorUid: billing.adminUid,
      actorRole: 'ADMIN',
      targetAdminUid: billing.adminUid,
      targetAdminId: billing.adminId,
      garageName: billing.garageName,
      actionType: 'QR_REQUESTED',
      details: {
        requestId: reqId,
        planName: plan.name,
        amount: plan.priceInr,
        durationDays: plan.durationDays,
      },
    });
    batch.set(log.ref, log.data);
    await batch.commit();
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `paymentRequests/${reqId}`);
  }
}

/**
 * Super Admin unlocks (or revokes) QR visibility for a specific Admin with expiry window.
 */
export async function superAdminSetQrAccess(params: {
  actorUid: string;
  billing: BillingAccount;
  enabled: boolean;
  expiryMinutes?: number;
  requestId?: string;
  planName?: string;
  amount?: number;
}): Promise<void> {
  const {
    actorUid,
    billing,
    enabled,
    expiryMinutes = 45,
    requestId = '',
    planName = '',
    amount = 0,
  } = params;
  const clampedMins = Math.max(5, Math.min(240, Math.round(expiryMinutes)));
  const clock = await fetchTrustedServerTime(actorUid, billing.maxSeenServerMs || 0);
  const expiresMs = clock.serverMs + clampedMins * 60 * 1000;
  const sessionCode = enabled ? generateSessionCode() : '';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'billingAccounts', billing.adminUid), {
      qrAccess: {
        enabled,
        requestId: enabled ? clean(requestId, 80) : '',
        requestedPlan: enabled ? clean(planName || billing.qrAccess.requestedPlan, 60) : '',
        requestedAmount: enabled ? Math.max(0, Number(amount || billing.qrAccess.requestedAmount || 0)) : 0,
        expiresAt: enabled ? Timestamp.fromMillis(expiresMs) : null,
        sessionCode,
        updatedAt: serverTimestamp(),
      },
      updatedAt: serverTimestamp(),
    });
    if (requestId) {
      batch.update(doc(db, 'paymentRequests', requestId), {
        status: enabled ? 'qr_unlocked' : 'cancelled',
      });
    }
    const log = buildAuditLogDoc({
      actorUid,
      actorRole: 'SUPER_ADMIN',
      targetAdminUid: billing.adminUid,
      targetAdminId: billing.adminId,
      garageName: billing.garageName,
      actionType: enabled ? 'QR_UNLOCKED' : 'QR_EXPIRED_OR_REVOKED',
      details: enabled
        ? {
            qrExpiresAt: new Date(expiresMs).toISOString(),
            expiryMinutes: clampedMins,
            sessionCode,
            requestId,
            amount,
          }
        : {
            reason: 'revoked_by_super_admin',
            requestId,
          },
    });
    batch.set(log.ref, log.data);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `billingAccounts/${billing.adminUid}`);
  }
}

/**
 * Super Admin adjusts an Admin's trial end date (extend / reduce / custom date).
 */
export async function superAdminAdjustTrial(params: {
  actorUid: string;
  billing: BillingAccount;
  newTrialEndsMs: number;
  reason?: string;
}): Promise<void> {
  const { actorUid, billing, newTrialEndsMs, reason = '' } = params;
  const previousIso = billing.trialEndsMs ? new Date(billing.trialEndsMs).toISOString() : '';
  const newIso = new Date(newTrialEndsMs).toISOString();
  const nextStatus: SubscriptionStatus =
    billing.subscriptionStatus === 'ACTIVE_PAID'
      ? 'ACTIVE_PAID'
      : billing.subscriptionStatus === 'SUSPENDED'
      ? 'SUSPENDED'
      : newTrialEndsMs > Date.now()
      ? 'TRIAL_ACTIVE'
      : 'EXPIRED';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'billingAccounts', billing.adminUid), {
      trialEndsAt: Timestamp.fromMillis(newTrialEndsMs),
      subscriptionStatus: nextStatus,
      updatedAt: serverTimestamp(),
    });
    const log = buildAuditLogDoc({
      actorUid,
      actorRole: 'SUPER_ADMIN',
      targetAdminUid: billing.adminUid,
      targetAdminId: billing.adminId,
      garageName: billing.garageName,
      actionType: 'TRIAL_EXTENDED_OR_REDUCED',
      details: {
        previousTrialEndsAt: previousIso,
        newTrialEndsAt: newIso,
        reason: clean(reason, 240),
      },
    });
    batch.set(log.ref, log.data);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `billingAccounts/${billing.adminUid}`);
  }
}

/**
 * Super Admin manually changes account subscription status (Trial Active / Active Paid / Expired / Suspended).
 */
export async function superAdminSetSubscriptionStatus(params: {
  actorUid: string;
  billing: BillingAccount;
  nextStatus: SubscriptionStatus;
  paidDurationDays?: number;
  reason?: string;
}): Promise<void> {
  const { actorUid, billing, nextStatus, paidDurationDays = 0, reason = '' } = params;
  const patch: Record<string, unknown> = {
    subscriptionStatus: nextStatus,
    updatedAt: serverTimestamp(),
  };
  if (nextStatus === 'ACTIVE_PAID' && paidDurationDays > 0) {
    const clock = await fetchTrustedServerTime(actorUid, billing.maxSeenServerMs || 0);
    const baseMs = Math.max(clock.serverMs, billing.paidEndsMs || 0);
    patch.paidEndsAt = Timestamp.fromMillis(baseMs + paidDurationDays * 24 * 60 * 60 * 1000);
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'billingAccounts', billing.adminUid), patch);
    if (nextStatus === 'SUSPENDED') {
      batch.update(doc(db, 'appAccounts', billing.adminUid), {
        status: 'blocked',
        statusNote: clean(reason, 240) || 'Suspended by Super Admin',
        updatedAt: new Date().toISOString(),
      });
    } else if (billing.subscriptionStatus === 'SUSPENDED') {
      batch.update(doc(db, 'appAccounts', billing.adminUid), {
        status: 'active',
        statusNote: clean(reason, 240) || 'Reactivated by Super Admin',
        updatedAt: new Date().toISOString(),
      });
    }
    const log = buildAuditLogDoc({
      actorUid,
      actorRole: 'SUPER_ADMIN',
      targetAdminUid: billing.adminUid,
      targetAdminId: billing.adminId,
      garageName: billing.garageName,
      actionType: 'ACCOUNT_SUSPENDED_OR_REACTIVATED',
      details: {
        previousStatus: billing.subscriptionStatus,
        newStatus: nextStatus,
        ...(paidDurationDays > 0 ? { paidDurationDays } : {}),
        reason: clean(reason, 240),
      },
    });
    batch.set(log.ref, log.data);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `billingAccounts/${billing.adminUid}`);
  }
}

/**
 * Compresses an uploaded image receipt (JPG/PNG/WebP) or validates a small PDF for safe Firestore storage.
 */
export async function prepareReceiptFile(file: File): Promise<{
  fileDataUrl: string;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
}> {
  const allowedImage = /^image\/(jpeg|jpg|png|webp)$/i.test(file.type);
  const allowedPdf = file.type === 'application/pdf';
  if (!allowedImage && !allowedPdf) {
    throw new Error('Only JPG, PNG, WebP images or PDF receipts are allowed.');
  }

  if (allowedPdf) {
    if (file.size > 450 * 1024) {
      throw new Error('PDF receipt must be 450 KB or smaller. Please upload a screenshot instead.');
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read PDF file.'));
      reader.readAsDataURL(file);
    });
    return {
      fileDataUrl: dataUrl,
      fileName: clean(file.name, 120) || 'receipt.pdf',
      fileMimeType: 'application/pdf',
      fileSizeBytes: file.size,
    };
  }

  // Image: compress safely to crisp JPEG (<= 1100px max dimension, <= ~360 KB data URL)
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Image must be under 10 MB.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image file.'));
      el.src = objectUrl;
    });
    const maxDim = 1100;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    if (dataUrl.length > 420_000) dataUrl = canvas.toDataURL('image/jpeg', 0.6);
    if (dataUrl.length > 450_000) dataUrl = canvas.toDataURL('image/jpeg', 0.45);
    if (dataUrl.length > 520_000) {
      throw new Error('Receipt image is still too large after compression. Please crop or take a smaller screenshot.');
    }
    const approxBytes = Math.round((dataUrl.length * 3) / 4);
    return {
      fileDataUrl: dataUrl,
      fileName: clean(file.name, 120) || 'receipt.jpg',
      fileMimeType: 'image/jpeg',
      fileSizeBytes: approxBytes,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Admin submits a payment receipt — atomically attaches Admin ID, revokes QR access, and writes audit log.
 */
export async function submitPaymentReceipt(params: {
  billing: BillingAccount;
  requestId: string;
  planName: string;
  durationDays: number;
  amountPaid: number;
  utrRef: string;
  fileDataUrl: string;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
}): Promise<PaymentReceiptDoc> {
  const { billing } = params;
  const receiptId = genBillingId('rcpt');
  const nowMs = Date.now();
  const payload = {
    id: receiptId,
    adminUid: billing.adminUid,
    adminId: billing.adminId,
    garageName: clean(billing.garageName, 120),
    ownerName: clean(billing.ownerName, 120),
    requestId: clean(params.requestId, 80),
    planName: clean(params.planName, 60) || 'Plan Renewal',
    durationDays: Math.max(1, Number(params.durationDays) || 30),
    amountPaid: Math.max(0, Number(params.amountPaid) || 0),
    utrRef: clean(params.utrRef, 80),
    fileName: clean(params.fileName, 120),
    fileMimeType: clean(params.fileMimeType, 60),
    fileSizeBytes: Math.max(0, Math.round(params.fileSizeBytes || 0)),
    fileDataUrl: params.fileDataUrl,
    status: 'under_verification' as const,
    reviewerNote: '',
    deviceMeta: getDeviceMeta(),
    createdAt: serverTimestamp(),
    createdAtMs: nowMs,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'paymentReceipts', receiptId), payload);
    // Auto-revoke QR access immediately after receipt submission + set under verification
    batch.update(doc(db, 'billingAccounts', billing.adminUid), {
      latestReceiptStatus: 'under_verification',
      latestReceiptId: receiptId,
      latestReceiptNote: '',
      qrAccess: {
        enabled: false,
        requestId: '',
        requestedPlan: '',
        requestedAmount: 0,
        expiresAt: null,
        sessionCode: '',
        updatedAt: serverTimestamp(),
      },
      updatedAt: serverTimestamp(),
    });
    if (params.requestId) {
      batch.update(doc(db, 'paymentRequests', params.requestId), {
        status: 'receipt_submitted',
      });
    }
    const log = buildAuditLogDoc({
      actorUid: billing.adminUid,
      actorRole: 'ADMIN',
      targetAdminUid: billing.adminUid,
      targetAdminId: billing.adminId,
      garageName: billing.garageName,
      actionType: 'RECEIPT_SUBMITTED',
      details: {
        receiptId,
        requestId: params.requestId,
        amount: params.amountPaid,
        utrRef: clean(params.utrRef, 80),
        planName: clean(params.planName, 60),
      },
    });
    batch.set(log.ref, log.data);
    await batch.commit();
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `paymentReceipts/${receiptId}`);
  }
}

/**
 * Super Admin approves a payment receipt, activates/extends subscription from trusted server time,
 * and appends immutable audit log entry.
 */
export async function superAdminApproveReceipt(params: {
  actorUid: string;
  billing: BillingAccount;
  receipt: PaymentReceiptDoc;
  durationDays: number;
  note?: string;
}): Promise<void> {
  const { actorUid, billing, receipt, durationDays, note = '' } = params;
  const days = Math.max(1, Math.min(1825, Math.round(durationDays)));
  const clock = await fetchTrustedServerTime(actorUid, billing.maxSeenServerMs || 0);
  const baseMs = Math.max(clock.serverMs, billing.paidEndsMs || 0);
  const newPaidEndsMs = baseMs + days * 24 * 60 * 60 * 1000;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'paymentReceipts', receipt.id), {
      status: 'approved',
      reviewerNote: clean(note, 280),
      reviewedByUid: actorUid,
      reviewedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'billingAccounts', billing.adminUid), {
      subscriptionStatus: 'ACTIVE_PAID',
      planName: clean(receipt.planName, 60) || 'Paid Plan',
      paidEndsAt: Timestamp.fromMillis(newPaidEndsMs),
      latestReceiptStatus: 'approved',
      latestReceiptId: receipt.id,
      latestReceiptNote: clean(note, 280),
      updatedAt: serverTimestamp(),
    });
    if (receipt.requestId) {
      batch.update(doc(db, 'paymentRequests', receipt.requestId), {
        status: 'approved',
      });
    }
    const log = buildAuditLogDoc({
      actorUid,
      actorRole: 'SUPER_ADMIN',
      targetAdminUid: billing.adminUid,
      targetAdminId: billing.adminId,
      garageName: billing.garageName,
      actionType: 'PAYMENT_APPROVED_ACTIVATED',
      details: {
        receiptId: receipt.id,
        utrRef: receipt.utrRef,
        amount: receipt.amountPaid,
        durationDays: days,
        newPaidEndsAt: new Date(newPaidEndsMs).toISOString(),
        reason: clean(note, 240),
      },
    });
    batch.set(log.ref, log.data);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `paymentReceipts/${receipt.id}`);
  }
}

/**
 * Super Admin rejects a payment receipt with reason so Admin can re-upload.
 */
export async function superAdminRejectReceipt(params: {
  actorUid: string;
  billing: BillingAccount;
  receipt: PaymentReceiptDoc;
  reason: string;
}): Promise<void> {
  const { actorUid, billing, receipt, reason } = params;
  const cleanReason = clean(reason, 280) || 'Receipt could not be verified.';
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'paymentReceipts', receipt.id), {
      status: 'rejected',
      reviewerNote: cleanReason,
      reviewedByUid: actorUid,
      reviewedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'billingAccounts', billing.adminUid), {
      latestReceiptStatus: 'rejected',
      latestReceiptId: receipt.id,
      latestReceiptNote: cleanReason,
      updatedAt: serverTimestamp(),
    });
    if (receipt.requestId) {
      batch.update(doc(db, 'paymentRequests', receipt.requestId), {
        status: 'rejected',
      });
    }
    const log = buildAuditLogDoc({
      actorUid,
      actorRole: 'SUPER_ADMIN',
      targetAdminUid: billing.adminUid,
      targetAdminId: billing.adminId,
      garageName: billing.garageName,
      actionType: 'PAYMENT_REJECTED',
      details: {
        receiptId: receipt.id,
        utrRef: receipt.utrRef,
        amount: receipt.amountPaid,
        reason: cleanReason,
      },
    });
    batch.set(log.ref, log.data);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `paymentReceipts/${receipt.id}`);
  }
}

export interface BillingPagedMeta {
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

export function subscribeMyPaymentRequests(
  adminUid: string,
  onUpdate: (items: PaymentRequestDoc[]) => void
): Unsubscribe {
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useOrdered: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const q = useOrdered
      ? query(
          collection(db, 'paymentRequests'),
          where('adminUid', '==', adminUid),
          orderBy('createdAtMs', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(50)
        )
      : query(collection(db, 'paymentRequests'), where('adminUid', '==', adminUid), limit(50));

    innerUnsub = onSnapshot(
      q,
      (snap) => {
        const list: PaymentRequestDoc[] = [];
        snap.forEach((d) => list.push(d.data() as PaymentRequestDoc));
        if (!useOrdered) list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        onUpdate(list);
      },
      (err) => {
        if (useOrdered && isBillingMissingIndexError(err)) {
          attach(false);
          return;
        }
        onUpdate([]);
      }
    );
  };

  attach(true);
  return () => {
    active = false;
    if (innerUnsub) innerUnsub();
  };
}

export function subscribeAllPaymentRequests(
  onUpdate: (items: PaymentRequestDoc[]) => void,
  options?: { pageSize?: number; onMeta?: (meta: BillingPagedMeta) => void }
): Unsubscribe {
  const pageSize = options?.pageSize ?? 120;
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useOrdered: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const q = useOrdered
      ? query(
          collection(db, 'paymentRequests'),
          orderBy('createdAtMs', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(pageSize)
        )
      : query(collection(db, 'paymentRequests'), limit(300));

    innerUnsub = onSnapshot(
      q,
      (snap) => {
        const list: PaymentRequestDoc[] = [];
        snap.forEach((d) => list.push(d.data() as PaymentRequestDoc));
        if (!useOrdered) list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        onUpdate(list);
        options?.onMeta?.({
          lastDoc: useOrdered && snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
          hasMore: useOrdered && snap.docs.length === pageSize,
        });
      },
      (err) => {
        if (useOrdered && isBillingMissingIndexError(err)) {
          attach(false);
          return;
        }
        onUpdate([]);
      }
    );
  };

  attach(true);
  return () => {
    active = false;
    if (innerUnsub) innerUnsub();
  };
}

export async function fetchMorePaymentRequests(
  cursorDoc: QueryDocumentSnapshot<DocumentData>,
  pageSize = 120
): Promise<{ items: PaymentRequestDoc[]; lastDoc: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'paymentRequests'),
        orderBy('createdAtMs', 'desc'),
        orderBy(documentId(), 'desc'),
        startAfter(cursorDoc),
        limit(pageSize)
      )
    );
    const items = snap.docs.map((d) => d.data() as PaymentRequestDoc);
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : cursorDoc,
      hasMore: snap.docs.length === pageSize,
    };
  } catch {
    return { items: [], lastDoc: cursorDoc, hasMore: false };
  }
}

export function subscribeMyPaymentReceipts(
  adminUid: string,
  onUpdate: (items: PaymentReceiptDoc[]) => void
): Unsubscribe {
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useOrdered: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const q = useOrdered
      ? query(
          collection(db, 'paymentReceipts'),
          where('adminUid', '==', adminUid),
          orderBy('createdAtMs', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(50)
        )
      : query(collection(db, 'paymentReceipts'), where('adminUid', '==', adminUid), limit(50));

    innerUnsub = onSnapshot(
      q,
      (snap) => {
        const list: PaymentReceiptDoc[] = [];
        snap.forEach((d) => list.push(d.data() as PaymentReceiptDoc));
        if (!useOrdered) list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        onUpdate(list);
      },
      (err) => {
        if (useOrdered && isBillingMissingIndexError(err)) {
          attach(false);
          return;
        }
        onUpdate([]);
      }
    );
  };

  attach(true);
  return () => {
    active = false;
    if (innerUnsub) innerUnsub();
  };
}

/**
 * Lighter live page (default 60 instead of 300) for base64 receipts to prevent 150MB downloads.
 * Older receipts are loaded smoothly via fetchMorePaymentReceipts().
 */
export function subscribeAllPaymentReceipts(
  onUpdate: (items: PaymentReceiptDoc[]) => void,
  options?: { pageSize?: number; onMeta?: (meta: BillingPagedMeta) => void }
): Unsubscribe {
  const pageSize = options?.pageSize ?? 60;
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useOrdered: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const q = useOrdered
      ? query(
          collection(db, 'paymentReceipts'),
          orderBy('createdAtMs', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(pageSize)
        )
      : query(collection(db, 'paymentReceipts'), limit(100));

    innerUnsub = onSnapshot(
      q,
      (snap) => {
        const list: PaymentReceiptDoc[] = [];
        snap.forEach((d) => list.push(d.data() as PaymentReceiptDoc));
        if (!useOrdered) list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        onUpdate(list);
        options?.onMeta?.({
          lastDoc: useOrdered && snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
          hasMore: useOrdered && snap.docs.length === pageSize,
        });
      },
      (err) => {
        if (useOrdered && isBillingMissingIndexError(err)) {
          attach(false);
          return;
        }
        onUpdate([]);
      }
    );
  };

  attach(true);
  return () => {
    active = false;
    if (innerUnsub) innerUnsub();
  };
}

export async function fetchMorePaymentReceipts(
  cursorDoc: QueryDocumentSnapshot<DocumentData>,
  pageSize = 60
): Promise<{ items: PaymentReceiptDoc[]; lastDoc: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'paymentReceipts'),
        orderBy('createdAtMs', 'desc'),
        orderBy(documentId(), 'desc'),
        startAfter(cursorDoc),
        limit(pageSize)
      )
    );
    const items = snap.docs.map((d) => d.data() as PaymentReceiptDoc);
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : cursorDoc,
      hasMore: snap.docs.length === pageSize,
    };
  } catch {
    return { items: [], lastDoc: cursorDoc, hasMore: false };
  }
}

export function subscribeImmutableAuditLogs(
  onUpdate: (items: AuditLogEntry[]) => void
): Unsubscribe {
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useTieBreak: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const q = useTieBreak
      ? query(
          collection(db, 'auditLogs'),
          orderBy('timestamp', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(100)
        )
      : query(collection(db, 'auditLogs'), orderBy('timestamp', 'desc'), limit(100));

    innerUnsub = onSnapshot(
      q,
      (snap) => {
        const list: AuditLogEntry[] = [];
        snap.forEach((d) => {
          const data = d.data() as AuditLogEntry;
          list.push({
            ...data,
            logId: data.logId || d.id,
            timestampMs: tsToMs(data.timestamp) ?? Date.now(),
          });
        });
        onUpdate(list);
      },
      (err) => {
        if (useTieBreak && isBillingMissingIndexError(err)) {
          attach(false);
          return;
        }
        onUpdate([]);
      }
    );
  };

  attach(true);
  return () => {
    active = false;
    if (innerUnsub) innerUnsub();
  };
}

/**
 * Draws the gated payment QR image onto a protected canvas overlaid with dynamic anti-misuse
 * watermarks (Admin ID, server timestamp, session code).
 */
export async function renderWatermarkedQrCanvas(
  canvas: HTMLCanvasElement,
  qrDataUrl: string,
  watermark: { adminId: string; sessionCode: string; serverTimeText: string }
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('QR image failed to load'));
    el.src = qrDataUrl;
  });

  const size = 340;
  canvas.width = size;
  canvas.height = size;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const pad = 20;
  const drawSize = size - pad * 2;
  ctx.drawImage(img, pad, pad, drawSize, drawSize);

  // Subtle diagonal repeating watermark stamped into the canvas pixels (never blocks scanning!)
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate((-28 * Math.PI) / 180);
  ctx.font = 'bold 12px monospace';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.textAlign = 'center';
  const text = `${watermark.adminId}  •  ${watermark.sessionCode}`;
  for (let y = -size; y <= size; y += 54) {
    ctx.fillText(text, 0, y);
  }
  ctx.restore();

  // Footer micro-stamp directly baked into canvas
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${watermark.adminId} | ${watermark.sessionCode} | ${watermark.serverTimeText}`, size / 2, size - 6);
}
