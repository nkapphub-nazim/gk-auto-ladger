import {
  collection,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  limit,
  orderBy,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { genId, updateGarageProfile } from './garageStore';
import {
  generateJoinCode,
  isSuperAdminUser,
  normalizeJoinCode,
} from './permissions';
import type {
  AppAccount,
  GarageJoinCode,
  GarageRecord,
  MemberPermissionsDoc,
  MemberScheduleOverride,
  PermissionPreset,
  SuperAdminAuditLog,
  UserPermissions,
} from '../types/garage';

const clean = (val: string | null | undefined, max = 160): string =>
  (val || '').trim().slice(0, max);

/**
 * Subscribe to the signed-in user's own appAccounts/{uid} document in real time.
 * Calls cb(null, false) if the document does not exist yet (new onboarding needed).
 */
export function subscribeMyAccount(
  uid: string,
  onUpdate: (
    account: AppAccount | null,
    loading: boolean,
    error?: string,
    hasPendingWrites?: boolean
  ) => void
): Unsubscribe {
  const ref = doc(db, 'appAccounts', uid);
  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snap) => {
      const pending = snap.metadata.hasPendingWrites;
      if (!snap.exists()) {
        onUpdate(null, false, undefined, pending);
        return;
      }
      onUpdate(snap.data() as AppAccount, false, undefined, pending);
    },
    (err) => {
      onUpdate(null, false, err.message, false);
    }
  );
}

/**
 * Subscribe to the current user's garage record (garages/{garageId}).
 */
export function subscribeGarageRecord(
  garageId: string,
  onUpdate: (garage: GarageRecord | null) => void
): Unsubscribe {
  const ref = doc(db, 'garages', garageId);
  return onSnapshot(
    ref,
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as GarageRecord) : null);
    },
    () => {
      onUpdate(null);
    }
  );
}

/**
 * Subscribe to a staff member's permission doc inside users/{garageId}/memberPermissions/{memberUid}.
 */
export function subscribeMemberPermissions(
  garageId: string,
  memberUid: string,
  onUpdate: (perm: MemberPermissionsDoc | null) => void
): Unsubscribe {
  const ref = doc(db, 'users', garageId, 'memberPermissions', memberUid);
  return onSnapshot(
    ref,
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as MemberPermissionsDoc) : null);
    },
    () => {
      onUpdate(null);
    }
  );
}

function isAccountMissingIndexError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = String((err as { message?: string })?.message || '').toLowerCase();
  return code === 'failed-precondition' || msg.includes('requires an index');
}

export interface AccountsPagedMeta {
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

/**
 * Subscribe to ALL memberPermissions docs for a garage (Garage Admin view).
 */
export function subscribeAllGarageMemberPermissions(
  garageId: string,
  onUpdate: (permsMap: Record<string, MemberPermissionsDoc>) => void
): Unsubscribe {
  const ref = collection(db, 'users', garageId, 'memberPermissions');
  return onSnapshot(
    query(ref, orderBy(documentId()), limit(200)),
    (snap) => {
      const map: Record<string, MemberPermissionsDoc> = {};
      snap.forEach((d) => {
        const data = d.data() as MemberPermissionsDoc;
        map[data.memberUid || d.id] = data;
      });
      onUpdate(map);
    },
    () => {
      onUpdate({});
    }
  );
}

/**
 * Subscribe to newest appAccounts (Super Admin ONLY — enforced in firestore.rules).
 * Uses deterministic orderBy(createdAt desc, documentId desc) with Load More cursor support.
 */
export function subscribeAllAccounts(
  onUpdate: (accounts: AppAccount[]) => void,
  onError?: (err: string) => void,
  options?: { pageSize?: number; onMeta?: (meta: AccountsPagedMeta) => void }
): Unsubscribe {
  const pageSize = options?.pageSize ?? 200;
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
          collection(db, 'appAccounts'),
          orderBy('createdAt', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(pageSize)
        )
      : query(collection(db, 'appAccounts'), limit(500));

    innerUnsub = onSnapshot(
      q,
      (snap) => {
        const list: AppAccount[] = [];
        snap.forEach((d) => list.push(d.data() as AppAccount));
        if (!useOrdered) {
          list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        }
        onUpdate(list);
        options?.onMeta?.({
          lastDoc: useOrdered && snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
          hasMore: useOrdered && snap.docs.length === pageSize,
        });
      },
      (err) => {
        if (useOrdered && isAccountMissingIndexError(err)) {
          attach(false);
          return;
        }
        onError?.(err.message);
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
 * Fetch next page of appAccounts for Super Admin (no 500 hard cap).
 */
export async function fetchMoreAccounts(
  cursorDoc: QueryDocumentSnapshot<DocumentData>,
  pageSize = 200
): Promise<{ items: AppAccount[]; lastDoc: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'appAccounts'),
        orderBy('createdAt', 'desc'),
        orderBy(documentId(), 'desc'),
        startAfter(cursorDoc),
        limit(pageSize)
      )
    );
    const items = snap.docs.map((d) => d.data() as AppAccount);
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : cursorDoc,
      hasMore: snap.docs.length === pageSize,
    };
  } catch {
    return { items: [], lastDoc: cursorDoc, hasMore: false };
  }
}

/**
 * Exact server-side counts for Super Admin KPI cards via getCountFromServer.
 */
export async function fetchAdminAccountCounts(): Promise<{
  totalAdmins?: number;
  pendingAdmins?: number;
  activeAdmins?: number;
}> {
  const col = collection(db, 'appAccounts');
  const out: { totalAdmins?: number; pendingAdmins?: number; activeAdmins?: number } = {};
  await Promise.all([
    getCountFromServer(query(col, where('role', '==', 'admin')))
      .then((s) => {
        out.totalAdmins = s.data().count;
      })
      .catch(() => undefined),
    getCountFromServer(query(col, where('role', '==', 'admin'), where('status', '==', 'pending')))
      .then((s) => {
        out.pendingAdmins = s.data().count;
      })
      .catch(() => undefined),
    getCountFromServer(query(col, where('role', '==', 'admin'), where('status', '==', 'active')))
      .then((s) => {
        out.activeAdmins = s.data().count;
      })
      .catch(() => undefined),
  ]);
  return out;
}

/**
 * Subscribe to linked staff/member accounts belonging to a Garage Admin's garageId.
 */
export function subscribeGarageMembers(
  garageId: string,
  onUpdate: (members: AppAccount[]) => void,
  onError?: (err: string) => void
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
          collection(db, 'appAccounts'),
          where('garageId', '==', garageId),
          orderBy('createdAt', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(200)
        )
      : query(collection(db, 'appAccounts'), where('garageId', '==', garageId), limit(200));

    innerUnsub = onSnapshot(
      q,
      (snap) => {
        const list: AppAccount[] = [];
        snap.forEach((d) => list.push(d.data() as AppAccount));
        list.sort((a, b) => {
          if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
          return (b.createdAt || '').localeCompare(a.createdAt || '');
        });
        onUpdate(list);
      },
      (err) => {
        if (useOrdered && isAccountMissingIndexError(err)) {
          attach(false);
          return;
        }
        onError?.(err.message);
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
 * Subscribe to Super Admin audit logs (Super Admin ONLY).
 */
export function subscribeSuperAdminAuditLogs(
  onUpdate: (logs: SuperAdminAuditLog[]) => void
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
          collection(db, 'superAdminAuditLogs'),
          orderBy('createdAt', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(100)
        )
      : query(collection(db, 'superAdminAuditLogs'), orderBy('createdAt', 'desc'), limit(100));

    innerUnsub = onSnapshot(
      q,
      (snap) => {
        const list: SuperAdminAuditLog[] = [];
        snap.forEach((d) => list.push({ ...(d.data() as SuperAdminAuditLog), id: d.id }));
        onUpdate(list);
      },
      (err) => {
        if (useTieBreak && isAccountMissingIndexError(err)) {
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

export type JoinCodeLookupResult =
  | { status: 'valid'; record: GarageJoinCode }
  | { status: 'used'; record: GarageJoinCode }
  | { status: 'not_found' };

/**
 * Lookup a single GarageJoinCode with distinct status for already-used vs unknown codes.
 */
export async function lookupJoinCodeStatus(rawCode: string): Promise<JoinCodeLookupResult> {
  const code = normalizeJoinCode(rawCode);
  if (code.length < 4) return { status: 'not_found' };
  try {
    const snap = await getDoc(doc(db, 'garageJoinCodes', code));
    if (!snap.exists()) return { status: 'not_found' };
    const data = snap.data() as GarageJoinCode;
    return data.isActive ? { status: 'valid', record: data } : { status: 'used', record: data };
  } catch {
    return { status: 'not_found' };
  }
}

/**
 * Lookup a single active GarageJoinCode by exact code (single-doc get; no list permission).
 */
export async function lookupJoinCode(rawCode: string): Promise<GarageJoinCode | null> {
  const res = await lookupJoinCodeStatus(rawCode);
  return res.status === 'valid' ? res.record : null;
}

/**
 * Subscribe to the Garage Admin's current active Join Code document so the UI
 * auto-rotates to a brand-new code the moment a staff member consumes it.
 */
export function subscribeJoinCodeDoc(
  code: string,
  onUpdate: (docData: GarageJoinCode | null) => void
): Unsubscribe {
  const cleanCode = normalizeJoinCode(code);
  if (!cleanCode) {
    onUpdate(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'garageJoinCodes', cleanCode),
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as GarageJoinCode) : null);
    },
    () => {
      onUpdate(null);
    }
  );
}

async function pickUniqueJoinCode(garageName: string): Promise<string> {
  for (let i = 0; i < 6; i++) {
    const candidate = generateJoinCode(garageName);
    try {
      const snap = await getDoc(doc(db, 'garageJoinCodes', candidate));
      if (!snap.exists()) return candidate;
    } catch {
      return candidate;
    }
  }
  return generateJoinCode(garageName);
}

/**
 * Bootstraps a verified app owner (gkcargarage@gmail.com or nkapphub@gmail.com) as active Super Admin
 * without touching or resetting any existing garage records under users/{uid}.
 */
export async function ensureSuperAdminBootstrap(
  user: User,
  existingGarageName?: string
): Promise<AppAccount | null> {
  if (!isSuperAdminUser(user)) return null;
  const uid = user.uid;
  const accRef = doc(db, 'appAccounts', uid);
  const garageRef = doc(db, 'garages', uid);
  const now = new Date().toISOString();

  let stepOp: OperationType = OperationType.GET;
  let stepPath = `appAccounts/${uid}`;
  try {
    const [accSnap, garageSnap] = await Promise.all([getDoc(accRef), getDoc(garageRef)]);
    let account: AppAccount;
    const garageName = clean(existingGarageName, 120) || 'GK Auto Ledger';

    if (accSnap.exists()) {
      account = accSnap.data() as AppAccount;
      // Guarantee Super Admin is never stuck pending/blocked
      if (account.status !== 'active' || account.role !== 'admin' || account.garageId !== uid) {
        const patch = {
          status: 'active' as const,
          approvedBy: user.email || 'gkcargarage@gmail.com',
          approvedAt: account.approvedAt || now,
          updatedAt: now,
          statusNote: account.statusNote || 'App Owner (Super Admin)',
        };
        stepOp = OperationType.UPDATE;
        stepPath = `appAccounts/${uid}`;
        await updateDoc(accRef, patch);
        account = { ...account, ...patch };
      }
    } else {
      account = {
        uid,
        email: clean(user.email, 180),
        phone: clean(user.phoneNumber, 40),
        displayName: clean(user.displayName || 'GK Auto Ledger Owner', 120),
        garageId: uid,
        garageName,
        role: 'admin',
        status: 'active',
        garageApproved: true,
        createdAt: now,
        updatedAt: now,
        approvedBy: user.email || 'gkcargarage@gmail.com',
        approvedAt: now,
        statusNote: 'App Owner (Super Admin)',
      };
      stepOp = OperationType.CREATE;
      stepPath = `appAccounts/${uid}`;
      await setDoc(accRef, account);

      // Write bootstrap audit log separately so it never blocks account creation
      try {
        const logRef = doc(collection(db, 'superAdminAuditLogs'));
        await setDoc(logRef, {
          id: logRef.id,
          action: 'bootstrap',
          targetUid: uid,
          targetEmail: account.email,
          targetName: account.displayName,
          targetGarageId: uid,
          targetGarageName: garageName,
          actorUid: uid,
          actorEmail: account.email,
          note: 'Super Admin account auto-initialized safely.',
          createdAt: now,
        } satisfies SuperAdminAuditLog);
      } catch {
        // Non-fatal: Super Admin account is already active
      }
    }

    if (!garageSnap.exists()) {
      const code = await pickUniqueJoinCode(account.garageName || garageName);
      const garageDoc: GarageRecord = {
        garageId: uid,
        garageName: account.garageName || garageName,
        adminUid: uid,
        adminEmail: account.email,
        joinCode: code,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      const joinDoc: GarageJoinCode = {
        code,
        garageId: uid,
        garageName: garageDoc.garageName,
        adminUid: uid,
        isActive: true,
        createdAt: now,
      };
      stepOp = OperationType.CREATE;
      stepPath = `garages/${uid}`;
      const batch = writeBatch(db);
      batch.set(garageRef, garageDoc);
      batch.set(doc(db, 'garageJoinCodes', code), joinDoc);
      await batch.commit();
    }

    return account;
  } catch (err) {
    handleFirestoreError(err, stepOp, stepPath);
  }
}

/**
 * Ensures an existing active Garage Admin has a GarageRecord + Join Code.
 */
export async function ensureGarageRecordAndJoinCode(
  adminUid: string,
  adminEmail: string,
  garageName: string
): Promise<GarageRecord | null> {
  const garageRef = doc(db, 'garages', adminUid);
  try {
    const snap = await getDoc(garageRef);
    if (snap.exists()) return snap.data() as GarageRecord;

    const now = new Date().toISOString();
    const cleanName = clean(garageName, 120) || 'GK Auto Ledger';
    const code = await pickUniqueJoinCode(cleanName);
    const garageDoc: GarageRecord = {
      garageId: adminUid,
      garageName: cleanName,
      adminUid,
      adminEmail: clean(adminEmail, 180),
      joinCode: code,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const joinDoc: GarageJoinCode = {
      code,
      garageId: adminUid,
      garageName: cleanName,
      adminUid,
      isActive: true,
      createdAt: now,
    };
    const batch = writeBatch(db);
    batch.set(garageRef, garageDoc);
    batch.set(doc(db, 'garageJoinCodes', code), joinDoc);
    await batch.commit();
    return garageDoc;
  } catch {
    return null;
  }
}

/**
 * Registers a brand-new Garage Admin account (1 Account = 1 Admin).
 * Trial-First Onboarding: Starts immediately in active status with server-time Free Trial
 * (configured globally by Super Admin) instead of waiting in pending approval.
 */
export async function registerAdminAccount(
  user: User,
  params: { garageName: string; displayName: string }
): Promise<AppAccount> {
  const uid = user.uid;
  const now = new Date().toISOString();
  const ownerVerified = isSuperAdminUser(user);
  const garageName = clean(params.garageName, 120) || 'New Garage';
  const displayName =
    clean(params.displayName, 120) ||
    clean(user.displayName, 120) ||
    clean(user.email?.split('@')[0], 120) ||
    'Garage Admin';
  const joinCode = await pickUniqueJoinCode(garageName);

  const account: AppAccount = {
    uid,
    email: clean(user.email, 180),
    phone: clean(user.phoneNumber, 40),
    displayName,
    garageId: uid,
    garageName,
    role: 'admin',
    status: 'active',
    garageApproved: true,
    createdAt: now,
    updatedAt: now,
    approvedBy: ownerVerified ? clean(user.email, 180) : 'auto-trial',
    approvedAt: now,
    statusNote: ownerVerified ? 'App Owner (Super Admin)' : 'Free Trial Started',
  };

  const garageDoc: GarageRecord = {
    garageId: uid,
    garageName,
    adminUid: uid,
    adminEmail: account.email,
    joinCode,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  const joinDoc: GarageJoinCode = {
    code: joinCode,
    garageId: uid,
    garageName,
    adminUid: uid,
    isActive: true,
    createdAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'appAccounts', uid), account);
    batch.set(doc(db, 'garages', uid), garageDoc);
    batch.set(doc(db, 'garageJoinCodes', joinCode), joinDoc);
    await batch.commit();
    return account;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `appAccounts/${uid}`);
  }
}

/**
 * Registers a brand-new Staff / User account linked to an existing garage via Join Code.
 * Does NOT require Super Admin approval (status: 'active', garageApproved: false).
 * Staff remains completely gated until their own Garage Admin approves them.
 */
export async function registerStaffAccountByJoinCode(
  user: User,
  params: { joinCode: string; displayName: string }
): Promise<AppAccount> {
  const code = normalizeJoinCode(params.joinCode);
  const lookup = await lookupJoinCodeStatus(code);
  if (lookup.status === 'used') {
    throw new Error('JOIN_CODE_ALREADY_USED');
  }
  if (lookup.status !== 'valid') {
    throw new Error('INVALID_JOIN_CODE');
  }
  const joinInfo = lookup.record;
  const uid = user.uid;
  const now = new Date().toISOString();
  const displayName =
    clean(params.displayName, 120) ||
    clean(user.displayName, 120) ||
    clean(user.email?.split('@')[0], 120) ||
    clean(user.phoneNumber, 40) ||
    'Staff Member';

  const account: AppAccount = {
    uid,
    email: clean(user.email, 180),
    phone: clean(user.phoneNumber, 40),
    displayName,
    garageId: joinInfo.garageId,
    garageName: joinInfo.garageName,
    joinCodeUsed: code,
    role: 'user',
    status: 'active',
    garageApproved: false,
    createdAt: now,
    updatedAt: now,
    approvedBy: '',
    approvedAt: '',
    statusNote: '',
  };

  try {
    // Atomic single-use consumption: create staff account AND deactivate the Join Code together.
    const batch = writeBatch(db);
    batch.set(doc(db, 'appAccounts', uid), account);
    batch.update(doc(db, 'garageJoinCodes', code), {
      isActive: false,
      usedByUid: uid,
      usedByEmail: account.email,
      usedByName: displayName,
      usedAt: now,
    });
    await batch.commit();
    return account;
  } catch (err) {
    // Re-check in case another staff member consumed this code simultaneously.
    const recheck = await lookupJoinCodeStatus(code);
    if (recheck.status === 'used') {
      throw new Error('JOIN_CODE_ALREADY_USED');
    }
    handleFirestoreError(err, OperationType.WRITE, `appAccounts/${uid}`);
  }
}

/**
 * Re-submits a rejected Admin account back to 'pending' when the user explicitly
 * re-creates their account. Sends a fresh request to Super Admin.
 */
export async function resubmitRejectedAdminAccount(
  existing: AppAccount,
  params: { garageName: string; displayName: string }
): Promise<AppAccount> {
  const now = new Date().toISOString();
  const garageName = clean(params.garageName, 120) || existing.garageName || 'New Garage';
  const displayName = clean(params.displayName, 120) || existing.displayName || 'Garage Admin';
  const patch = {
    status: 'pending' as const,
    statusNote: '',
    approvedBy: '',
    approvedAt: '',
    garageName,
    displayName,
    updatedAt: now,
  };
  try {
    await updateDoc(doc(db, 'appAccounts', existing.uid), patch);
    return {
      ...existing,
      ...patch,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appAccounts/${existing.uid}`);
  }
}

/**
 * Super Admin action: Approve / Block / Reactivate / Update note on any account,
 * with immutable audit log entry written in the same batch.
 */
export async function superAdminUpdateAccountStatus(params: {
  target: AppAccount;
  newStatus: 'active' | 'blocked' | 'rejected';
  action: 'approve' | 'reject' | 'block' | 'reactivate';
  actorUid: string;
  actorEmail: string;
  note?: string;
}): Promise<void> {
  const { target, newStatus, action, actorUid, actorEmail, note = '' } = params;
  const now = new Date().toISOString();
  const cleanNote = clean(note, 280);
  const accRef = doc(db, 'appAccounts', target.uid);
  const logRef = doc(collection(db, 'superAdminAuditLogs'));

  const batch = writeBatch(db);
  const patch: Record<string, unknown> = {
    status: newStatus,
    updatedAt: now,
    statusNote: cleanNote,
  };
  if (newStatus === 'active') {
    patch.approvedBy = clean(actorEmail, 180);
    patch.approvedAt = now;
  } else if (newStatus === 'rejected') {
    patch.approvedBy = '';
    patch.approvedAt = '';
  }
  batch.update(accRef, patch);
  batch.set(logRef, {
    id: logRef.id,
    action,
    targetUid: target.uid,
    targetEmail: target.email || target.phone || '',
    targetName: target.displayName || '',
    targetGarageId: target.garageId || '',
    targetGarageName: target.garageName || '',
    actorUid,
    actorEmail: clean(actorEmail, 180),
    note: cleanNote,
    createdAt: now,
  } satisfies SuperAdminAuditLog);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appAccounts/${target.uid}`);
  }
}

export async function superAdminUpdateNote(params: {
  target: AppAccount;
  actorUid: string;
  actorEmail: string;
  note: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const cleanNote = clean(params.note, 280);
  const accRef = doc(db, 'appAccounts', params.target.uid);
  const logRef = doc(collection(db, 'superAdminAuditLogs'));
  const batch = writeBatch(db);
  batch.update(accRef, { statusNote: cleanNote, updatedAt: now });
  batch.set(logRef, {
    id: logRef.id,
    action: 'note_update',
    targetUid: params.target.uid,
    targetEmail: params.target.email || params.target.phone || '',
    targetName: params.target.displayName || '',
    targetGarageId: params.target.garageId || '',
    targetGarageName: params.target.garageName || '',
    actorUid: params.actorUid,
    actorEmail: clean(params.actorEmail, 180),
    note: cleanNote,
    createdAt: now,
  } satisfies SuperAdminAuditLog);
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appAccounts/${params.target.uid}`);
  }
}

/**
 * Garage Admin action: Approve or revoke a linked staff user's access to this garage.
 */
export async function garageAdminSetMemberApproval(
  memberUid: string,
  garageApproved: boolean,
  currentStatus?: AppAccount['status']
): Promise<void> {
  try {
    const patch: Record<string, unknown> = {
      garageApproved,
      updatedAt: new Date().toISOString(),
    };
    if (garageApproved && currentStatus === 'pending') {
      patch.status = 'active';
    }
    await updateDoc(doc(db, 'appAccounts', memberUid), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appAccounts/${memberUid}`);
  }
}

function sanitizeScheduleOverride(
  override: MemberScheduleOverride
): MemberScheduleOverride {
  const result: MemberScheduleOverride = {
    mode: override.mode,
    overtimeUntilMs:
      override.mode === 'force_on' && typeof override.overtimeUntilMs === 'number' && Number.isFinite(override.overtimeUntilMs)
        ? override.overtimeUntilMs
        : null,
    note: clean(override.note, 200),
  };
  return result;
}

/**
 * Garage Admin action: Save granular permissions for a linked staff user.
 * Preserves existing scheduleOverride when omitted (so Classic layout never wipes overrides).
 */
export async function saveMemberPermissions(params: {
  garageId: string;
  memberUid: string;
  memberRole?: 'staff' | 'manager';
  preset: PermissionPreset;
  permissions: UserPermissions;
  scheduleOverride?: MemberScheduleOverride;
  updatedByUid: string;
  updatedByEmail: string;
}): Promise<void> {
  const { garageId, memberUid, memberRole, preset, permissions, scheduleOverride, updatedByUid, updatedByEmail } = params;
  const resolvedRole: 'staff' | 'manager' =
    memberRole || (preset === 'manager' ? 'manager' : 'staff');
  const now = new Date().toISOString();
  const payload: MemberPermissionsDoc = {
    memberUid,
    garageId,
    memberRole: resolvedRole,
    preset,
    permissions,
    updatedByUid,
    updatedByEmail: clean(updatedByEmail, 180),
    updatedAt: now,
  };
  if (scheduleOverride !== undefined) {
    payload.scheduleOverride = sanitizeScheduleOverride(scheduleOverride);
  }
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', garageId, 'memberPermissions', memberUid), payload, { merge: true });
    const histRef = doc(db, 'users', garageId, 'editHistory', genId('hist'));
    batch.set(histRef, {
      ownerUid: garageId,
      entityType: 'staff',
      entityId: memberUid,
      billNumber: 0,
      registrationNumber: '',
      action: 'update',
      summary:
        scheduleOverride !== undefined
          ? `Updated permissions (${resolvedRole} · ${preset} · access:${scheduleOverride.mode})`
          : `Updated permissions (${resolvedRole} · ${preset})`,
      editedByEmail: clean(updatedByEmail, 180),
      changes: [{ field: 'preset', from: '', to: `${resolvedRole}:${preset}` }],
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `users/${garageId}/memberPermissions/${memberUid}`
    );
  }
}

/**
 * Garage Admin quick action: Immediately update only a Staff/Manager's individual access override
 * (e.g., Overtime ON or instant Lock OFF) without touching unsaved permission checkboxes.
 */
export async function updateMemberScheduleOverride(params: {
  garageId: string;
  memberUid: string;
  memberRole: 'staff' | 'manager';
  preset: PermissionPreset;
  fallbackPermissions: UserPermissions;
  scheduleOverride: MemberScheduleOverride;
  updatedByUid: string;
  updatedByEmail: string;
}): Promise<void> {
  const {
    garageId,
    memberUid,
    memberRole,
    preset,
    fallbackPermissions,
    scheduleOverride,
    updatedByUid,
    updatedByEmail,
  } = params;
  const now = new Date().toISOString();
  const safeOverride = sanitizeScheduleOverride(scheduleOverride);
  const memberRef = doc(db, 'users', garageId, 'memberPermissions', memberUid);
  try {
    const existingSnap = await getDoc(memberRef);
    const batch = writeBatch(db);
    if (existingSnap.exists()) {
      batch.update(memberRef, {
        scheduleOverride: safeOverride,
        updatedByUid,
        updatedByEmail: clean(updatedByEmail, 180),
        updatedAt: now,
      });
    } else {
      const payload: MemberPermissionsDoc = {
        memberUid,
        garageId,
        memberRole,
        preset,
        permissions: fallbackPermissions,
        scheduleOverride: safeOverride,
        updatedByUid,
        updatedByEmail: clean(updatedByEmail, 180),
        updatedAt: now,
      };
      batch.set(memberRef, payload);
    }
    const histRef = doc(db, 'users', garageId, 'editHistory', genId('hist'));
    batch.set(histRef, {
      ownerUid: garageId,
      entityType: 'staff',
      entityId: memberUid,
      billNumber: 0,
      registrationNumber: '',
      action: 'update',
      summary: `Updated member access override (${safeOverride.mode})`,
      editedByEmail: clean(updatedByEmail, 180),
      changes: [{ field: 'scheduleOverride', from: '', to: safeOverride.mode }],
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `users/${garageId}/memberPermissions/${memberUid}`
    );
  }
}

/**
 * Garage Admin action: Rotate the Garage Join Code (deactivates old code, activates new code).
 */
export async function rotateGarageJoinCode(
  garage: GarageRecord
): Promise<string> {
  const now = new Date().toISOString();
  const newCode = await pickUniqueJoinCode(garage.garageName);
  const batch = writeBatch(db);
  if (garage.joinCode) {
    try {
      const oldSnap = await getDoc(doc(db, 'garageJoinCodes', garage.joinCode));
      if (oldSnap.exists() && oldSnap.data()?.isActive !== false) {
        batch.update(doc(db, 'garageJoinCodes', garage.joinCode), {
          isActive: false,
        });
      }
    } catch {
      // Proceed with creating new code and updating garage record even if old lookup fails
    }
  }
  batch.set(doc(db, 'garageJoinCodes', newCode), {
    code: newCode,
    garageId: garage.garageId,
    garageName: garage.garageName,
    adminUid: garage.adminUid,
    isActive: true,
    createdAt: now,
  } satisfies GarageJoinCode);
  batch.update(doc(db, 'garages', garage.garageId), {
    joinCode: newCode,
    updatedAt: now,
  });
  try {
    await batch.commit();
    return newCode;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `garages/${garage.garageId}`);
  }
}

/**
 * Self-only personal profile update (strictly scoped to the signed-in user's own appAccounts/{uid}).
 * Never modifies email, username, role, status, garageId, approvedBy, or approvedAt.
 */
export async function updateMyProfileInfo(
  uid: string,
  params: {
    displayName: string;
    phone: string;
    photoDataUrl?: string;
    notifyServiceReminders?: boolean;
    notifyDuesAlerts?: boolean;
  }
): Promise<void> {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    displayName: clean(params.displayName, 120),
    phone: clean(params.phone, 40),
    updatedAt: now,
  };
  if (params.photoDataUrl !== undefined) {
    patch.photoDataUrl = params.photoDataUrl;
  }
  if (params.notifyServiceReminders !== undefined) {
    patch.notifyServiceReminders = Boolean(params.notifyServiceReminders);
  }
  if (params.notifyDuesAlerts !== undefined) {
    patch.notifyDuesAlerts = Boolean(params.notifyDuesAlerts);
  }
  try {
    await updateDoc(doc(db, 'appAccounts', uid), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appAccounts/${uid}`);
  }
}

/**
 * Garage Admin action: Update Garage Name across users/{uid}, appAccounts/{uid}, and garages/{uid}
 * so Dashboard, Profile Setting, Bills/PDFs, and Super Admin Panel stay synchronized in real time.
 */
export async function updateMyGarageName(
  garageId: string,
  garageName: string
): Promise<string> {
  const cleanName = clean(garageName, 120);
  if (!cleanName) {
    throw new Error('GARAGE_NAME_REQUIRED');
  }
  const now = new Date().toISOString();

  // 1. Live garage profile (drives Dashboard, PDFs, Header)
  await updateGarageProfile(garageId, { garageName: cleanName });

  // 2. Account registry doc
  try {
    await updateDoc(doc(db, 'appAccounts', garageId), {
      garageName: cleanName,
      updatedAt: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appAccounts/${garageId}`);
  }

  // 3. Garage registry doc (safe skip if legacy account lacks doc)
  try {
    const garageRef = doc(db, 'garages', garageId);
    const snap = await getDoc(garageRef);
    if (snap.exists()) {
      await updateDoc(garageRef, {
        garageName: cleanName,
        updatedAt: now,
      });
    }
  } catch {
    // Non-fatal: users/{uid} and appAccounts/{uid} already updated
  }

  return cleanName;
}

/**
 * Garage Admin action: Permanently remove a linked Staff/Manager account (role === 'user')
 * from this garage while keeping ALL vehicle entries, payments, dealers, parts, and logs 100% intact.
 */
export async function garageAdminDeleteStaffMember(params: {
  garageId: string;
  member: AppAccount;
  actorEmail: string;
}): Promise<void> {
  const { garageId, member, actorEmail } = params;
  if (!member || member.role !== 'user' || member.garageId !== garageId || member.uid === garageId) {
    throw new Error('INVALID_STAFF_TARGET');
  }
  const now = new Date().toISOString();
  const label = clean(member.displayName || member.email || member.phone || 'Staff', 120);
  const contact = clean(member.email || member.phone || '', 180);

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'appAccounts', member.uid));
    batch.delete(doc(db, 'users', garageId, 'memberPermissions', member.uid));
    const histRef = doc(db, 'users', garageId, 'editHistory', genId('hist'));
    batch.set(histRef, {
      ownerUid: garageId,
      entityType: 'staff',
      entityId: member.uid,
      billNumber: 0,
      registrationNumber: '',
      action: 'delete',
      summary: `Removed staff access: ${label}${contact ? ` (${contact})` : ''} — all entries preserved`,
      editedByEmail: clean(actorEmail, 180),
      changes: [{ field: 'staffAccess', from: label, to: 'removed' }],
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `appAccounts/${member.uid}`);
  }
}
