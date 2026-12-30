import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AccountDeletionRequest,
  AccountRole,
  DeletionRequestScope,
  DeletionRequestStatus,
} from '../types/garage';

const COLLECTION = 'accountDeletionRequests';

/** Standard 7-day cooling-off / grace period before permanent deletion. */
export const DELETION_GRACE_DAYS = 7;
export const DELETION_GRACE_MS = DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000;

/** All Firestore subcollections scoped under /users/{uid}. */
const ALL_GARAGE_SUBCOLLECTIONS = [
  'entries',
  'payments',
  'carBazars',
  'editHistory',
  'partsCatalog',
  'serviceReminders',
  'backups',
  'staff',
  'memberPermissions',
  'accessControl',
] as const;

/** Subcollections an active Admin may delete directly during self-deletion (payments/editHistory/accessControl stay protected for Super Admin final wipe). */
const SELF_DELETABLE_SUBCOLLECTIONS = [
  'entries',
  'carBazars',
  'partsCatalog',
  'serviceReminders',
  'backups',
  'staff',
  'memberPermissions',
] as const;

function toMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    try {
      return (val as { toMillis: () => number }).toMillis();
    } catch {
      return 0;
    }
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function normalizeRequest(id: string, raw: Record<string, unknown>): AccountDeletionRequest {
  const scope: DeletionRequestScope =
    raw.scope === 'garage_and_account' ? 'garage_and_account' : 'user_account_only';
  const status: DeletionRequestStatus =
    raw.status === 'pending' ||
    raw.status === 'scheduled' ||
    raw.status === 'in_review' ||
    raw.status === 'completed' ||
    raw.status === 'rejected' ||
    raw.status === 'cancelled'
      ? raw.status
      : 'pending';
  const role: AccountRole = raw.role === 'admin' ? 'admin' : 'user';

  return {
    id,
    uid: String(raw.uid || '').slice(0, 128),
    email: String(raw.email || '').slice(0, 180),
    displayName: String(raw.displayName || '').slice(0, 120),
    garageId: String(raw.garageId || '').slice(0, 128),
    garageName: String(raw.garageName || '').slice(0, 120),
    role,
    scope,
    reason: String(raw.reason || '').slice(0, 120),
    notes: String(raw.notes || '').slice(0, 500),
    status,
    adminNote: String(raw.adminNote || '').slice(0, 400),
    reviewedByEmail: String(raw.reviewedByEmail || '').slice(0, 180),
    emailVerified: raw.emailVerified === true,
    reauthVerified: raw.reauthVerified === true,
    phoneOtpVerified: raw.phoneOtpVerified === true,
    verifiedPhone: String(raw.verifiedPhone || '').slice(0, 32),
    confirmedAtMs: toMs(raw.confirmedAtMs),
    scheduledDeleteAtMs: toMs(raw.scheduledDeleteAtMs),
    cancelRequested: raw.cancelRequested === true,
    cancelRequestNote: String(raw.cancelRequestNote || '').slice(0, 400),
    dataPurged: raw.dataPurged === true,
    dataPurgedAtMs: toMs(raw.dataPurgedAtMs),
    authDeletedBySelf: raw.authDeletedBySelf === true,
    createdAtMs: toMs(raw.createdAt),
    updatedAtMs: toMs(raw.updatedAt),
  };
}

/** True when a deletion request should suspend/lock normal workspace access. */
export function isDeletionLockActive(req: AccountDeletionRequest | null | undefined): boolean {
  if (!req) return false;
  if (req.dataPurged) return false;
  return req.status === 'scheduled' || req.status === 'in_review';
}

/** Compute human-friendly countdown text for the 7-day cooling-off window. */
export function formatDeletionCountdown(
  scheduledDeleteAtMs: number,
  nowMs: number,
  lang: 'hi' | 'en'
): { ready: boolean; remainingMs: number; days: number; hours: number; minutes: number; label: string } {
  if (!scheduledDeleteAtMs || scheduledDeleteAtMs <= 0) {
    return {
      ready: false,
      remainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      label: lang === 'hi' ? 'निर्धारित तिथि उपलब्ध नहीं' : 'No scheduled date',
    };
  }
  const remainingMs = Math.max(0, scheduledDeleteAtMs - nowMs);
  if (remainingMs <= 0) {
    return {
      ready: true,
      remainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      label: lang === 'hi' ? '7 दिन पूर्ण — स्थायी डिलीशन हेतु तैयार' : '7 days complete — Ready to delete',
    };
  }
  const totalMinutes = Math.ceil(remainingMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const label =
    days > 0
      ? lang === 'hi'
        ? `${days} दिन ${hours} घंटे शेष`
        : `${days}d ${hours}h left`
      : hours > 0
      ? lang === 'hi'
        ? `${hours} घंटे ${minutes} मि. शेष`
        : `${hours}h ${minutes}m left`
      : lang === 'hi'
      ? `${minutes} मिनट शेष`
      : `${minutes}m left`;
  return { ready: false, remainingMs, days, hours, minutes, label };
}

/**
 * Submit a real, verified account deletion request with a mandatory 7-day cooling-off period.
 * Firestore rules independently enforce email_verified == true and 7-day scheduledDeleteAtMs.
 */
export async function submitVerifiedDeletionRequest(params: {
  uid: string;
  email: string;
  displayName: string;
  garageId: string;
  garageName: string;
  role: AccountRole;
  scope: DeletionRequestScope;
  reason: string;
  notes: string;
  emailVerified: boolean;
  phoneOtpVerified: boolean;
  verifiedPhone?: string;
}): Promise<string> {
  const nowMs = Date.now();
  const scheduledDeleteAtMs = nowMs + DELETION_GRACE_MS;
  const safeId = `del_${params.uid}_${nowMs}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  const path = `${COLLECTION}/${safeId}`;
  const ref = doc(db, COLLECTION, safeId);
  try {
    await setDoc(ref, {
      id: safeId,
      uid: params.uid.slice(0, 128),
      email: params.email.trim().slice(0, 180),
      displayName: params.displayName.trim().slice(0, 120),
      garageId: params.garageId.slice(0, 128),
      garageName: params.garageName.trim().slice(0, 120),
      role: params.role,
      scope: params.scope,
      reason: params.reason.trim().slice(0, 120),
      notes: params.notes.trim().slice(0, 500),
      status: 'scheduled',
      adminNote: '',
      reviewedByEmail: '',
      emailVerified: Boolean(params.emailVerified),
      reauthVerified: true,
      phoneOtpVerified: Boolean(params.phoneOtpVerified),
      verifiedPhone: (params.verifiedPhone || '').trim().slice(0, 32),
      confirmedAtMs: nowMs,
      scheduledDeleteAtMs,
      cancelRequested: false,
      cancelRequestNote: '',
      dataPurged: false,
      dataPurgedAtMs: 0,
      authDeletedBySelf: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return safeId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

/**
 * Cancel or request stopping an active deletion request (e.g., if sent by mistake or by someone else).
 * If not yet purged, immediately sets status to 'cancelled' so the rightful owner regains access.
 */
export async function requestStopDeletion(params: {
  requestId: string;
  note: string;
  cancelImmediately: boolean;
}): Promise<void> {
  const path = `${COLLECTION}/${params.requestId}`;
  const cleanNote = params.note.trim().slice(0, 400);
  try {
    if (params.cancelImmediately) {
      await updateDoc(doc(db, COLLECTION, params.requestId), {
        status: 'cancelled',
        cancelRequested: true,
        cancelRequestNote: cleanNote,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, COLLECTION, params.requestId), {
        cancelRequested: true,
        cancelRequestNote: cleanNote,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

export async function cancelDeletionRequest(requestId: string): Promise<void> {
  return requestStopDeletion({
    requestId,
    note: 'Cancelled by account owner',
    cancelImmediately: true,
  });
}

/**
 * Marks a scheduled request as completed after the user self-deletes their account post 7-day lock.
 */
export async function markSelfDeletionCompleted(params: {
  requestId: string;
  dataPurged: boolean;
}): Promise<void> {
  const path = `${COLLECTION}/${params.requestId}`;
  try {
    await updateDoc(doc(db, COLLECTION, params.requestId), {
      status: 'completed',
      authDeletedBySelf: true,
      dataPurged: params.dataPurged,
      dataPurgedAtMs: params.dataPurged ? Date.now() : 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

/**
 * Super Admin action: convert a legacy 'pending' request into a 7-day 'scheduled' locked request.
 */
export async function scheduleLegacyDeletionRequest(params: {
  requestId: string;
  adminNote: string;
  reviewedByEmail: string;
}): Promise<void> {
  const path = `${COLLECTION}/${params.requestId}`;
  try {
    await updateDoc(doc(db, COLLECTION, params.requestId), {
      status: 'scheduled',
      scheduledDeleteAtMs: Date.now() + DELETION_GRACE_MS,
      adminNote: params.adminNote.trim().slice(0, 400),
      reviewedByEmail: params.reviewedByEmail.trim().slice(0, 180),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

export async function updateDeletionRequestStatus(params: {
  requestId: string;
  status: Exclude<DeletionRequestStatus, ''>;
  adminNote: string;
  reviewedByEmail: string;
  dataPurged?: boolean;
  dataPurgedAtMs?: number;
  clearCancelFlag?: boolean;
}): Promise<void> {
  const path = `${COLLECTION}/${params.requestId}`;
  const patch: Record<string, unknown> = {
    status: params.status,
    adminNote: params.adminNote.trim().slice(0, 400),
    reviewedByEmail: params.reviewedByEmail.trim().slice(0, 180),
    updatedAt: serverTimestamp(),
  };
  if (typeof params.dataPurged === 'boolean') {
    patch.dataPurged = params.dataPurged;
  }
  if (typeof params.dataPurgedAtMs === 'number') {
    patch.dataPurgedAtMs = params.dataPurgedAtMs;
  }
  if (params.clearCancelFlag) {
    patch.cancelRequested = false;
  }
  try {
    await updateDoc(doc(db, COLLECTION, params.requestId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

/**
 * Deletes all documents in a Firestore subcollection in safe batches (max 350 ops per batch).
 * If softDeleteFirst is true, marks non-deleted docs isDeleted=true first (required for self-deletion
 * on entries/carBazars under strict security rules).
 */
async function deleteCollectionInBatches(
  targetUid: string,
  subcollection: string,
  softDeleteFirst: boolean
): Promise<number> {
  let totalDeleted = 0;
  const colRef = collection(db, 'users', targetUid, subcollection);
  const nowIso = new Date().toISOString();

  // Loop in chunks of 300 so very large garages never exceed Firestore batch limits
  while (true) {
    const snap = await getDocs(query(colRef, limit(300)));
    if (snap.empty) break;

    if (softDeleteFirst) {
      const toSoftDelete = snap.docs.filter((d) => (d.data() as Record<string, unknown>).isDeleted !== true);
      if (toSoftDelete.length > 0) {
        const softBatch = writeBatch(db);
        for (const d of toSoftDelete) {
          if (subcollection === 'entries') {
            softBatch.update(d.ref, { isDeleted: true, deletedAt: nowIso, updatedAt: nowIso });
          } else {
            softBatch.update(d.ref, { isDeleted: true, updatedAt: nowIso });
          }
        }
        await softBatch.commit();
      }
    }

    const delBatch = writeBatch(db);
    for (const d of snap.docs) {
      delBatch.delete(d.ref);
    }
    await delBatch.commit();
    totalDeleted += snap.size;

    if (snap.size < 300) break;
  }

  return totalDeleted;
}

/**
 * Permanently deletes Firestore workshop data for a garage UID.
 * - mode 'super_admin': deletes ALL 10 subcollections + /users/{uid} root profile.
 * - mode 'self': deletes all subcollections the active Admin is permitted to delete
 *   (entries, carBazars, partsCatalog, serviceReminders, backups, staff, memberPermissions);
 *   payments, editHistory, accessControl, and /users/{uid} remain strictly protected for
 *   Super Admin final wipe so normal users can never tamper with audit logs.
 *
 * Legally required collections (immutableAuditLogs, superAdminAuditLogs, paymentReceipts)
 * are NEVER touched.
 */
export async function purgeGarageFirestoreData(
  targetUid: string,
  mode: 'super_admin' | 'self'
): Promise<{ deletedDocs: number; fullyPurged: boolean; failedCollections: string[] }> {
  const cleanUid = targetUid.trim();
  if (!cleanUid) {
    return { deletedDocs: 0, fullyPurged: false, failedCollections: [] };
  }
  const list = mode === 'super_admin' ? ALL_GARAGE_SUBCOLLECTIONS : SELF_DELETABLE_SUBCOLLECTIONS;
  let deletedDocs = 0;
  const failedCollections: string[] = [];

  for (const sub of list) {
    const softDeleteFirst = mode === 'self' && (sub === 'entries' || sub === 'carBazars');
    try {
      deletedDocs += await deleteCollectionInBatches(cleanUid, sub, softDeleteFirst);
    } catch (err) {
      console.warn(`Purge skipped/failed for users/${cleanUid}/${sub}:`, err);
      failedCollections.push(sub);
    }
  }

  let rootDeleted = false;
  if (mode === 'super_admin') {
    try {
      await deleteDoc(doc(db, 'users', cleanUid));
      rootDeleted = true;
      deletedDocs += 1;
    } catch (err) {
      console.warn(`Purge skipped/failed for users/${cleanUid}:`, err);
      failedCollections.push('profile');
    }
  }

  const fullyPurged = mode === 'super_admin' && rootDeleted && failedCollections.length === 0;
  return { deletedDocs, fullyPurged, failedCollections };
}

function isDeletionMissingIndexError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = String((err as { message?: string })?.message || '').toLowerCase();
  return code === 'failed-precondition' || msg.includes('requires an index');
}

export function subscribeMyDeletionRequests(
  uid: string,
  onData: (rows: AccountDeletionRequest[]) => void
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
          collection(db, COLLECTION),
          where('uid', '==', uid),
          orderBy('createdAtMs', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(20)
        )
      : query(collection(db, COLLECTION), where('uid', '==', uid), limit(20));

    innerUnsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => normalizeRequest(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        onData(rows);
      },
      (err) => {
        if (useOrdered && isDeletionMissingIndexError(err)) {
          attach(false);
          return;
        }
        const code = (err as { code?: string })?.code || '';
        if (code === 'permission-denied') {
          onData([]);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, COLLECTION);
      }
    );
  };

  attach(true);
  return () => {
    active = false;
    if (innerUnsub) innerUnsub();
  };
}

export function subscribeAllDeletionRequests(
  onData: (rows: AccountDeletionRequest[]) => void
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
          collection(db, COLLECTION),
          orderBy('createdAtMs', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(200)
        )
      : query(collection(db, COLLECTION), limit(200));

    innerUnsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => normalizeRequest(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        onData(rows);
      },
      (err) => {
        if (useOrdered && isDeletionMissingIndexError(err)) {
          attach(false);
          return;
        }
        const code = (err as { code?: string })?.code || '';
        if (code === 'permission-denied') {
          onData([]);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, COLLECTION);
      }
    );
  };

  attach(true);
  return () => {
    active = false;
    if (innerUnsub) innerUnsub();
  };
}
