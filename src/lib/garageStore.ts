import {
  collection,
  count,
  doc,
  documentId,
  getAggregateFromServer,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  runTransaction,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  sum,
  onSnapshot,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { isSuperAdminEmailOnly } from './permissions';
import { todayISO } from './i18n';
import type {
  AdvancePayment,
  BackupRecord,
  BillType,
  CarBazarAccount,
  CustomerSummary,
  EditChangeItem,
  EditHistory,
  GarageProfile,
  GstMode,
  LineItem,
  PaymentMode,
  PaymentTransaction,
  ServiceReminder,
  SparePartItem,
  StaffMember,
  VehicleEntry,
} from '../types/garage';
import {
  DEFAULT_ALERT_DAYS_BEFORE,
  DEFAULT_INTERVAL_KM,
  DEFAULT_INTERVAL_MONTHS,
  ISO_DATE_REGEX,
  clampKmPerDay,
  computeReminderSchedule,
  normalizeRegNo,
} from './serviceReminder';

export function generatePinSalt(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPin(pin: string, salt?: string): Promise<string> {
  const clean = pin.trim();
  if (!clean) return '';
  const payload = salt ? `gk_garage_pin:${salt}:${clean}` : `gk_garage_pin:${clean}`;
  const data = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyAdminPin(
  pin: string,
  storedHash?: string,
  storedSalt?: string
): Promise<{ valid: boolean; needsSaltUpgrade: boolean }> {
  if (!storedHash) {
    return { valid: true, needsSaltUpgrade: false };
  }
  if (storedSalt) {
    const saltedHash = await hashPin(pin, storedSalt);
    return { valid: saltedHash === storedHash, needsSaltUpgrade: false };
  }
  // Backward-compatible verification for legacy unsalted/static-salted hashes
  const legacyHash = await hashPin(pin);
  return { valid: legacyHash === storedHash, needsSaltUpgrade: legacyHash === storedHash };
}

export function calculateBillTotals(params: {
  partsTotal: number;
  labourTotal: number;
  otherCharges?: number;
  discount: number;
  billType: BillType;
  gstMode: GstMode;
  gstRate: number;
}): {
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalGst: number;
  billAmount: number;
} {
  const parts = Math.max(0, Number(params.partsTotal) || 0);
  const labour = Math.max(0, Number(params.labourTotal) || 0);
  const other = Math.max(0, Number(params.otherCharges) || 0);
  const disc = Math.max(0, Number(params.discount) || 0);
  const taxableAmount = Math.max(0, Math.round((parts + labour + other - disc) * 100) / 100);

  if (params.billType !== 'GST') {
    return {
      taxableAmount,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalGst: 0,
      billAmount: Math.round(taxableAmount),
    };
  }

  const rate = Math.max(0, Math.min(100, Number(params.gstRate) || 0));
  const totalGst = Math.round(((taxableAmount * rate) / 100) * 100) / 100;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (params.gstMode === 'IGST') {
    igst = totalGst;
  } else {
    cgst = Math.round((totalGst / 2) * 100) / 100;
    sgst = Math.round((totalGst - cgst) * 100) / 100;
  }
  const billAmount = Math.round(taxableAmount + totalGst);
  return { taxableAmount, cgst, sgst, igst, totalGst, billAmount };
}

export function genId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function genTxnId(): string {
  const d = new Date();
  const y = String(d.getFullYear()).slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `TXN${y}${m}${day}-${rand}`;
}

export async function ensureGarageProfile(
  uid: string,
  email: string,
  defaults?: { garageName?: string; ownerName?: string }
): Promise<GarageProfile> {
  const ref = doc(db, 'users', uid);
  let stepOp = OperationType.GET;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as GarageProfile;
    }
    const now = new Date().toISOString();
    const profile: GarageProfile = {
      ownerUid: uid,
      garageName: cleanStr(defaults?.garageName, 120) || 'GK Auto Ledger',
      ownerName: cleanStr(defaults?.ownerName || email.split('@')[0] || 'Garage Owner', 120),
      email: cleanStr(email, 180),
      phone: '',
      address: '',
      gstNumber: '',
      nextBillNumber: 1,
      autoBackupEnabled: true,
      lastDriveBackupAt: '',
      driveFolderId: '',
      drivePhotosFolderId: '',
      language: 'hi',
      theme: 'light',
      createdAt: now,
      updatedAt: now,
    };
    stepOp = OperationType.CREATE;
    await setDoc(ref, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, stepOp, `users/${uid}`);
  }
}

export async function updateGarageProfile(uid: string, patch: Partial<GarageProfile>): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    const safePatch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    const allowed: (keyof GarageProfile)[] = [
      'garageName',
      'ownerName',
      'email',
      'phone',
      'address',
      'gstNumber',
      'nextBillNumber',
      'defaultGstRate',
      'invoicePrefix',
      'autoBackupEnabled',
      'syncOnNewEntry',
      'adminPinHash',
      'adminPinSalt',
      'lastDriveBackupAt',
      'driveFolderId',
      'drivePhotosFolderId',
      'language',
      'theme',
    ];
    for (const k of allowed) {
      if (patch[k] !== undefined) safePatch[k] = patch[k];
    }
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await ensureGarageProfile(uid, typeof patch.email === 'string' ? patch.email : '');
    }
    await updateDoc(ref, safePatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export type GarageSubcollection =
  | 'entries'
  | 'payments'
  | 'carBazars'
  | 'editHistory'
  | 'partsCatalog'
  | 'backups'
  | 'staff'
  | 'serviceReminders';

export function getSubcollectionOrderField(subcol: GarageSubcollection): string {
  if (subcol === 'entries') return 'entryDate';
  if (subcol === 'payments') return 'paymentDate';
  return 'createdAt';
}

function isMissingIndexError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = String((err as { message?: string })?.message || '').toLowerCase();
  return code === 'failed-precondition' || msg.includes('requires an index');
}

function sortByOrderFieldDesc<T>(list: T[], field: string): T[] {
  return [...list].sort((a, b) => {
    const av = String((a as Record<string, unknown>)[field] ?? '');
    const bv = String((b as Record<string, unknown>)[field] ?? '');
    const cmp = bv.localeCompare(av);
    if (cmp !== 0) return cmp;
    const aid = String((a as Record<string, unknown>).id ?? '');
    const bid = String((b as Record<string, unknown>).id ?? '');
    return bid.localeCompare(aid);
  });
}

export function subscribeCollection<T>(
  uid: string,
  subcol: GarageSubcollection,
  onData: (items: T[]) => void,
  maxItems = 200
): Unsubscribe {
  const path = `users/${uid}/${subcol}`;
  const orderField = getSubcollectionOrderField(subcol);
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
          collection(db, path),
          where('ownerUid', '==', uid),
          orderBy(orderField, 'desc'),
          orderBy(documentId(), 'desc'),
          limit(maxItems)
        )
      : query(collection(db, path), where('ownerUid', '==', uid), limit(maxItems));

    innerUnsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as T));
        onData(useOrdered ? list : sortByOrderFieldDesc(list, orderField));
      },
      (err) => {
        if (useOrdered && isMissingIndexError(err)) {
          attach(false);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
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
 * Role-gated entries listener aligned with Firestore security rules.
 * When canViewDelivered is false, explicitly filters to Pending / In Repair / Ready at the query level.
 * Uses deterministic orderBy(entryDate desc, documentId desc) with automatic fallback if an index is pending.
 */
export function subscribeEntriesForRole(
  uid: string,
  canViewDelivered: boolean,
  onData: (items: VehicleEntry[]) => void,
  maxItems = 800
): Unsubscribe {
  const path = `users/${uid}/entries`;
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useOrdered: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const constraints: QueryConstraint[] = [where('ownerUid', '==', uid)];
    if (!canViewDelivered) {
      constraints.push(where('status', 'in', ['Pending', 'In Repair', 'Ready']));
    }
    if (useOrdered) {
      constraints.push(orderBy('entryDate', 'desc'), orderBy(documentId(), 'desc'));
    }
    constraints.push(limit(maxItems));

    innerUnsub = onSnapshot(
      query(collection(db, path), ...constraints),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as VehicleEntry));
        onData(useOrdered ? list : sortByOrderFieldDesc(list, 'entryDate'));
      },
      (err) => {
        if (useOrdered && isMissingIndexError(err)) {
          attach(false);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  };

  attach(true);
  return () => {
    active = false;
    if (innerUnsub) innerUnsub();
  };
}

export interface PagedMeta {
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
  indexFallback?: boolean;
}

export interface PagedResult<T> extends PagedMeta {
  items: T[];
}

export function mergeEntriesById(lists: VehicleEntry[][]): VehicleEntry[] {
  const map = new Map<string, VehicleEntry>();
  for (const list of lists) {
    for (const item of list) {
      if (item && item.id) {
        map.set(item.id, item);
      }
    }
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      (b.entryDate || '').localeCompare(a.entryDate || '') ||
      (b.billNumber || 0) - (a.billNumber || 0) ||
      (b.id || '').localeCompare(a.id || '')
  );
}

export function mergePaymentsById(lists: PaymentTransaction[][]): PaymentTransaction[] {
  const map = new Map<string, PaymentTransaction>();
  for (const list of lists) {
    for (const item of list) {
      if (item && item.id) {
        map.set(item.id, item);
      }
    }
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      (b.paymentDate || '').localeCompare(a.paymentDate || '') ||
      (b.createdAt || '').localeCompare(a.createdAt || '') ||
      (b.id || '').localeCompare(a.id || '')
  );
}

/**
 * Live listener for ALL active workshop entries (Pending / In Repair / Ready) across all years.
 */
export function subscribeActiveWorkshopEntries(
  uid: string,
  onData: (items: VehicleEntry[]) => void
): Unsubscribe {
  const path = `users/${uid}/entries`;
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useOrdered: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const constraints: QueryConstraint[] = [
      where('ownerUid', '==', uid),
      where('status', 'in', ['Pending', 'In Repair', 'Ready']),
    ];
    if (useOrdered) {
      constraints.push(orderBy('entryDate', 'desc'), orderBy(documentId(), 'desc'));
    }
    constraints.push(limit(500));

    innerUnsub = onSnapshot(
      query(collection(db, path), ...constraints),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as VehicleEntry));
        onData(useOrdered ? list : sortByOrderFieldDesc(list, 'entryDate'));
      },
      (err) => {
        if (useOrdered && isMissingIndexError(err)) {
          attach(false);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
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
 * Live listener for ALL unpaid/due entries (dueAmount > 0) across ALL years so Udhari & Due totals never miss old bills.
 */
export function subscribeUnpaidEntries(
  uid: string,
  allowDelivered: boolean,
  onData: (items: VehicleEntry[]) => void
): Unsubscribe {
  const path = `users/${uid}/entries`;
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useOrdered: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const constraints: QueryConstraint[] = [
      where('ownerUid', '==', uid),
      where('dueAmount', '>', 0),
    ];
    if (!allowDelivered) {
      constraints.push(where('status', 'in', ['Pending', 'In Repair', 'Ready']));
    }
    if (useOrdered) {
      constraints.push(orderBy('dueAmount', 'desc'), orderBy(documentId(), 'desc'));
    }
    constraints.push(limit(500));

    innerUnsub = onSnapshot(
      query(collection(db, path), ...constraints),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as VehicleEntry));
        onData(list);
      },
      (err) => {
        if (useOrdered && isMissingIndexError(err)) {
          attach(false);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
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
 * Live listener for CarBazar entries across ALL years so Dealer Ledger closing balances stay 100% accurate.
 */
export function subscribeCarBazarEntries(
  uid: string,
  allowDelivered: boolean,
  onData: (items: VehicleEntry[]) => void
): Unsubscribe {
  const path = `users/${uid}/entries`;
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useOrdered: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const constraints: QueryConstraint[] = [
      where('ownerUid', '==', uid),
      where('customerType', '==', 'CarBazar'),
    ];
    if (!allowDelivered) {
      constraints.push(where('status', 'in', ['Pending', 'In Repair', 'Ready']));
    }
    if (useOrdered) {
      constraints.push(orderBy('entryDate', 'desc'), orderBy(documentId(), 'desc'));
    }
    constraints.push(limit(600));

    innerUnsub = onSnapshot(
      query(collection(db, path), ...constraints),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as VehicleEntry));
        onData(useOrdered ? list : sortByOrderFieldDesc(list, 'entryDate'));
      },
      (err) => {
        if (useOrdered && isMissingIndexError(err)) {
          attach(false);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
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
 * Live newest-first first page of entries (optionally filtered by year). Supports cursor Load More forever.
 */
export function subscribeYearEntriesPaged(
  uid: string,
  year: number | 'all',
  allowDelivered: boolean,
  pageSize: number,
  onUpdate: (result: PagedResult<VehicleEntry>) => void
): Unsubscribe {
  const path = `users/${uid}/entries`;
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useOrdered: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const constraints: QueryConstraint[] = [where('ownerUid', '==', uid)];
    if (year !== 'all') {
      constraints.push(where('year', '==', year));
    }
    if (!allowDelivered) {
      constraints.push(where('status', 'in', ['Pending', 'In Repair', 'Ready']));
    }
    if (useOrdered) {
      constraints.push(orderBy('entryDate', 'desc'), orderBy(documentId(), 'desc'));
    }
    constraints.push(limit(pageSize));

    innerUnsub = onSnapshot(
      query(collection(db, path), ...constraints),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as VehicleEntry));
        const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
        onUpdate({
          items: useOrdered ? list : sortByOrderFieldDesc(list, 'entryDate'),
          lastDoc: useOrdered ? lastDoc : null,
          hasMore: useOrdered && snap.docs.length === pageSize,
          indexFallback: !useOrdered,
        });
      },
      (err) => {
        if (useOrdered && isMissingIndexError(err)) {
          attach(false);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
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
 * Fetches the next page of entries using a Firestore DocumentSnapshot cursor (no hard cap).
 */
export async function fetchMoreEntries(
  uid: string,
  year: number | 'all',
  allowDelivered: boolean,
  cursorDoc: QueryDocumentSnapshot<DocumentData>,
  pageSize = 100
): Promise<PagedResult<VehicleEntry>> {
  const path = `users/${uid}/entries`;
  const constraints: QueryConstraint[] = [where('ownerUid', '==', uid)];
  if (year !== 'all') {
    constraints.push(where('year', '==', year));
  }
  if (!allowDelivered) {
    constraints.push(where('status', 'in', ['Pending', 'In Repair', 'Ready']));
  }
  constraints.push(
    orderBy('entryDate', 'desc'),
    orderBy(documentId(), 'desc'),
    startAfter(cursorDoc),
    limit(pageSize)
  );
  try {
    const snap = await getDocs(query(collection(db, path), ...constraints));
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as VehicleEntry));
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : cursorDoc,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (err) {
    if (isMissingIndexError(err)) {
      return { items: [], lastDoc: null, hasMore: false, indexFallback: true };
    }
    handleFirestoreError(err, OperationType.LIST, path);
    return { items: [], lastDoc: cursorDoc, hasMore: false };
  }
}

/**
 * Live newest-first first page of payments (optionally filtered by year). Supports cursor Load More forever.
 */
export function subscribeYearPaymentsPaged(
  uid: string,
  year: number | 'all',
  pageSize: number,
  onUpdate: (result: PagedResult<PaymentTransaction>) => void
): Unsubscribe {
  const path = `users/${uid}/payments`;
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useOrdered: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const constraints: QueryConstraint[] = [where('ownerUid', '==', uid)];
    if (year !== 'all') {
      constraints.push(where('year', '==', year));
    }
    if (useOrdered) {
      constraints.push(orderBy('paymentDate', 'desc'), orderBy(documentId(), 'desc'));
    }
    constraints.push(limit(pageSize));

    innerUnsub = onSnapshot(
      query(collection(db, path), ...constraints),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as PaymentTransaction));
        const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
        onUpdate({
          items: useOrdered ? list : sortByOrderFieldDesc(list, 'paymentDate'),
          lastDoc: useOrdered ? lastDoc : null,
          hasMore: useOrdered && snap.docs.length === pageSize,
          indexFallback: !useOrdered,
        });
      },
      (err) => {
        if (useOrdered && isMissingIndexError(err)) {
          attach(false);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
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
 * Live listener for CarBazar payments across ALL years so Dealer Ledger closing balances stay 100% accurate.
 */
export function subscribeCarBazarPayments(
  uid: string,
  onData: (items: PaymentTransaction[]) => void
): Unsubscribe {
  const path = `users/${uid}/payments`;
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  const attach = (useOrdered: boolean) => {
    if (!active) return;
    if (innerUnsub) {
      innerUnsub();
      innerUnsub = null;
    }
    const constraints: QueryConstraint[] = [
      where('ownerUid', '==', uid),
      where('customerType', '==', 'CarBazar'),
    ];
    if (useOrdered) {
      constraints.push(orderBy('paymentDate', 'desc'), orderBy(documentId(), 'desc'));
    }
    constraints.push(limit(800));

    innerUnsub = onSnapshot(
      query(collection(db, path), ...constraints),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as PaymentTransaction));
        onData(useOrdered ? list : sortByOrderFieldDesc(list, 'paymentDate'));
      },
      (err) => {
        if (useOrdered && isMissingIndexError(err)) {
          attach(false);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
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
 * Fetches the next page of payments using a Firestore DocumentSnapshot cursor.
 */
export async function fetchMorePayments(
  uid: string,
  year: number | 'all',
  cursorDoc: QueryDocumentSnapshot<DocumentData>,
  pageSize = 120
): Promise<PagedResult<PaymentTransaction>> {
  const path = `users/${uid}/payments`;
  const constraints: QueryConstraint[] = [where('ownerUid', '==', uid)];
  if (year !== 'all') {
    constraints.push(where('year', '==', year));
  }
  constraints.push(
    orderBy('paymentDate', 'desc'),
    orderBy(documentId(), 'desc'),
    startAfter(cursorDoc),
    limit(pageSize)
  );
  try {
    const snap = await getDocs(query(collection(db, path), ...constraints));
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as PaymentTransaction));
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : cursorDoc,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (err) {
    if (isMissingIndexError(err)) {
      return { items: [], lastDoc: null, hasMore: false, indexFallback: true };
    }
    handleFirestoreError(err, OperationType.LIST, path);
    return { items: [], lastDoc: cursorDoc, hasMore: false };
  }
}

/**
 * One-time paginated fetch for low-churn subcollections (editHistory, backups, etc.) to save real-time quota.
 */
export async function fetchCollectionPage<T>(
  uid: string,
  subcol: GarageSubcollection,
  pageSize = 100,
  cursorDoc?: QueryDocumentSnapshot<DocumentData> | null
): Promise<PagedResult<T>> {
  const path = `users/${uid}/${subcol}`;
  const orderField = getSubcollectionOrderField(subcol);
  try {
    const constraints: QueryConstraint[] = [
      where('ownerUid', '==', uid),
      orderBy(orderField, 'desc'),
      orderBy(documentId(), 'desc'),
    ];
    if (cursorDoc) constraints.push(startAfter(cursorDoc));
    constraints.push(limit(pageSize));
    const snap = await getDocs(query(collection(db, path), ...constraints));
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as T));
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : cursorDoc || null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (err) {
    if (isMissingIndexError(err) && !cursorDoc) {
      try {
        const snap = await getDocs(query(collection(db, path), where('ownerUid', '==', uid), limit(pageSize)));
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as T));
        return {
          items: sortByOrderFieldDesc(items, orderField),
          lastDoc: null,
          hasMore: false,
          indexFallback: true,
        };
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, path);
      }
    } else if (!isMissingIndexError(err)) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
    return { items: [], lastDoc: cursorDoc || null, hasMore: false };
  }
}

/**
 * Targeted read for a single vehicle entry's edit history (by entityId + optional billNumber)
 * instead of reading 150+ garage-wide logs on every modal open.
 */
export async function fetchEntryEditHistory(
  uid: string,
  entryId: string,
  billNumber = 0,
  maxItems = 30
): Promise<EditHistory[]> {
  const path = `users/${uid}/editHistory`;
  const byId = new Map<string, EditHistory>();

  const runQuery = async (field: 'entityId' | 'billNumber', value: string | number) => {
    try {
      const snap = await getDocs(
        query(
          collection(db, path),
          where('ownerUid', '==', uid),
          where(field, '==', value),
          orderBy('createdAt', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(maxItems)
        )
      );
      snap.forEach((d) => byId.set(d.id, { id: d.id, ...d.data() } as EditHistory));
    } catch (err) {
      if (isMissingIndexError(err)) {
        try {
          const snap = await getDocs(
            query(
              collection(db, path),
              where('ownerUid', '==', uid),
              where(field, '==', value),
              limit(maxItems)
            )
          );
          snap.forEach((d) => byId.set(d.id, { id: d.id, ...d.data() } as EditHistory));
        } catch (fallbackErr) {
          handleFirestoreError(fallbackErr, OperationType.LIST, path);
        }
      } else {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    }
  };

  const tasks: Promise<void>[] = [runQuery('entityId', entryId)];
  if (billNumber > 0) {
    tasks.push(runQuery('billNumber', billNumber));
  }
  await Promise.all(tasks);

  return sortByOrderFieldDesc(Array.from(byId.values()), 'createdAt').slice(0, maxItems);
}

/**
 * Direct Firestore server search for older vehicles/bills beyond currently loaded page.
 * Supports Registration Number prefix, exact Bill Number, and 10-digit mobile number.
 */
export async function searchEntriesOnServer(
  uid: string,
  rawQuery: string,
  allowDelivered: boolean
): Promise<VehicleEntry[]> {
  const qClean = rawQuery.trim();
  if (qClean.length < 2) return [];
  const path = `users/${uid}/entries`;
  const colRef = collection(db, path);
  const statusGuard: QueryConstraint[] = allowDelivered
    ? []
    : [where('status', 'in', ['Pending', 'In Repair', 'Ready'])];

  const tasks: Promise<VehicleEntry[]>[] = [];

  // 1. Registration number prefix (uppercase)
  const regUpper = qClean.toUpperCase().replace(/\s+/g, '');
  if (/^[A-Z0-9-]+$/.test(regUpper) && regUpper.length >= 2) {
    tasks.push(
      getDocs(
        query(
          colRef,
          where('ownerUid', '==', uid),
          ...statusGuard,
          where('registrationNumber', '>=', regUpper),
          where('registrationNumber', '<=', `${regUpper}\uf8ff`),
          limit(40)
        )
      )
        .then((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() } as VehicleEntry)))
        .catch(() => [])
    );
  }

  // 2. Exact Bill Number if purely numeric
  const digitsOnly = qClean.replace(/\D/g, '');
  if (digitsOnly && /^\d+$/.test(qClean.replace(/^#/, ''))) {
    const billNum = Number(digitsOnly);
    if (Number.isFinite(billNum) && billNum > 0 && billNum < 10_000_000) {
      tasks.push(
        getDocs(
          query(
            colRef,
            where('ownerUid', '==', uid),
            ...statusGuard,
            where('billNumber', '==', billNum),
            limit(20)
          )
        )
          .then((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() } as VehicleEntry)))
          .catch(() => [])
      );
    }
  }

  // 3. Contact Number exact match when >= 10 digits
  if (digitsOnly.length === 10) {
    tasks.push(
      getDocs(
        query(
          colRef,
          where('ownerUid', '==', uid),
          ...statusGuard,
          where('contactNumber', '==', digitsOnly),
          limit(30)
        )
      )
        .then((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() } as VehicleEntry)))
        .catch(() => [])
    );
  }

  if (tasks.length === 0) return [];
  const results = await Promise.all(tasks);
  return mergeEntriesById(results).filter((e) => !e.isDeleted);
}

export interface DashboardServerAggregates {
  totalVehicles?: number;
  inWorkshop?: number;
  deliveredCurrentMonth?: number;
  todayCount?: number;
  todayBilling?: number;
  todayDue?: number;
  todayCollected?: number;
  totalDueSum?: number;
  statusCounts?: {
    Pending: number;
    'In Repair': number;
    Ready: number;
    Delivered: number;
  };
}

/**
 * Computes exact server-side counts & sums via getAggregateFromServer / getCountFromServer
 * so Dashboard KPIs remain 100% accurate even when a garage has 10,000+ entries.
 */
export async function fetchDashboardAggregates(
  uid: string,
  selectedYear: number | 'all',
  today: string,
  currentMonth: string,
  allowDelivered: boolean,
  allowPaid: boolean
): Promise<DashboardServerAggregates> {
  const entriesCol = collection(db, `users/${uid}/entries`);
  const paymentsCol = collection(db, `users/${uid}/payments`);
  const out: DashboardServerAggregates = {};

  const yearGuards: QueryConstraint[] =
    selectedYear === 'all' ? [] : [where('year', '==', selectedYear)];
  const roleGuards: QueryConstraint[] = allowDelivered
    ? []
    : [where('status', 'in', ['Pending', 'In Repair', 'Ready'])];

  const tasks: Promise<void>[] = [
    // Total active vehicles for selected year
    getCountFromServer(
      query(entriesCol, where('ownerUid', '==', uid), where('isDeleted', '==', false), ...yearGuards, ...roleGuards)
    )
      .then((snap) => {
        out.totalVehicles = snap.data().count;
      })
      .catch(() => undefined),

    // Active workshop vehicles across all years
    getCountFromServer(
      query(
        entriesCol,
        where('ownerUid', '==', uid),
        where('isDeleted', '==', false),
        where('status', 'in', ['Pending', 'In Repair', 'Ready'])
      )
    )
      .then((snap) => {
        out.inWorkshop = snap.data().count;
      })
      .catch(() => undefined),

    // Today's entries count + billing + due sums
    getAggregateFromServer(
      query(
        entriesCol,
        where('ownerUid', '==', uid),
        where('isDeleted', '==', false),
        where('entryDate', '==', today),
        ...roleGuards
      ),
      {
        cnt: count(),
        billingSum: sum('billAmount'),
        dueSum: sum('dueAmount'),
      }
    )
      .then((snap) => {
        const d = snap.data();
        out.todayCount = d.cnt;
        if (allowPaid) {
          out.todayBilling = Number(d.billingSum) || 0;
          out.todayDue = Number(d.dueSum) || 0;
        }
      })
      .catch(() => undefined),
  ];

  if (allowDelivered) {
    tasks.push(
      getCountFromServer(
        query(
          entriesCol,
          where('ownerUid', '==', uid),
          where('isDeleted', '==', false),
          where('status', '==', 'Delivered'),
          where('deliveryDate', '>=', `${currentMonth}-01`),
          where('deliveryDate', '<=', `${currentMonth}-31`)
        )
      )
        .then((snap) => {
          out.deliveredCurrentMonth = snap.data().count;
        })
        .catch(() => undefined)
    );
  }

  if (allowPaid) {
    tasks.push(
      getAggregateFromServer(
        query(
          paymentsCol,
          where('ownerUid', '==', uid),
          where('isReversed', '==', false),
          where('paymentDate', '==', today)
        ),
        { collectedSum: sum('amount') }
      )
        .then((snap) => {
          out.todayCollected = Number(snap.data().collectedSum) || 0;
        })
        .catch(() => undefined),
      getAggregateFromServer(
        query(
          entriesCol,
          where('ownerUid', '==', uid),
          where('isDeleted', '==', false),
          where('dueAmount', '>', 0),
          ...roleGuards
        ),
        { dueSum: sum('dueAmount') }
      )
        .then((snap) => {
          out.totalDueSum = Number(snap.data().dueSum) || 0;
        })
        .catch(() => undefined)
    );
  }

  // Exact status counts for the selected year
  const statusList: Array<'Pending' | 'In Repair' | 'Ready' | 'Delivered'> = allowDelivered
    ? ['Pending', 'In Repair', 'Ready', 'Delivered']
    : ['Pending', 'In Repair', 'Ready'];
  const statusCounts = { Pending: 0, 'In Repair': 0, Ready: 0, Delivered: 0 };
  let statusOk = true;
  for (const st of statusList) {
    tasks.push(
      getCountFromServer(
        query(
          entriesCol,
          where('ownerUid', '==', uid),
          where('isDeleted', '==', false),
          where('status', '==', st),
          ...yearGuards
        )
      )
        .then((snap) => {
          statusCounts[st] = snap.data().count;
        })
        .catch(() => {
          statusOk = false;
        })
    );
  }

  await Promise.all(tasks);
  if (statusOk) {
    out.statusCounts = statusCounts;
  }
  return out;
}

/**
 * Atomically appends new parts/labour line items using a Firestore transaction so staff with
 * masked financial visibility can still add parts without overwriting hidden existing totals.
 */
export async function appendPartsToEntry(
  uid: string,
  entryId: string,
  newItems: LineItem[],
  userEmail: string
): Promise<void> {
  const entryRef = doc(db, 'users', uid, 'entries', entryId);
  const histRef = doc(db, 'users', uid, 'editHistory', genId('hist'));
  const now = new Date().toISOString();
  const cleanEmail = cleanStr(userEmail, 180);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(entryRef);
      if (!snap.exists()) {
        throw new Error('ENTRY_NOT_FOUND');
      }
      const prev = snap.data() as VehicleEntry;
      if (prev.isDeleted) {
        throw new Error('ENTRY_DELETED');
      }
      const existingItems = Array.isArray(prev.lineItems) ? prev.lineItems : [];
      if (existingItems.length + newItems.length > 30) {
        throw new Error('MAX_LINE_ITEMS_EXCEEDED');
      }

      const cleanedNew = newItems.map((it) => stripUndefinedFromObject({ ...it }));
      const mergedItems = [...existingItems, ...cleanedNew];

      const newPartsSum = newItems.reduce((s, it) => s + (it.category !== 'Labour' ? Math.max(0, Number(it.amount) || 0) : 0), 0);
      const newLabourSum = newItems.reduce((s, it) => s + (it.category === 'Labour' ? Math.max(0, Number(it.amount) || 0) : 0), 0);
      const existingPartsSum = existingItems.reduce(
        (s, it) => s + (it.category !== 'Labour' ? Math.max(0, Number(it.amount) || 0) : 0),
        0
      );
      const existingLabourSum = existingItems.reduce(
        (s, it) => s + (it.category === 'Labour' ? Math.max(0, Number(it.amount) || 0) : 0),
        0
      );

      const nextPartsTotal =
        existingItems.length > 0
          ? Math.round((existingPartsSum + newPartsSum) * 100) / 100
          : Math.round(((Number(prev.partsTotal) || 0) + newPartsSum) * 100) / 100;
      const nextLabourTotal =
        existingItems.length > 0
          ? Math.round((existingLabourSum + newLabourSum) * 100) / 100
          : Math.round(((Number(prev.labourTotal) || 0) + newLabourSum) * 100) / 100;

      const totals = calculateBillTotals({
        partsTotal: nextPartsTotal,
        labourTotal: nextLabourTotal,
        otherCharges: Number(prev.otherCharges) || 0,
        discount: Number(prev.discount) || 0,
        billType: prev.billType || 'Normal',
        gstMode: prev.gstMode || 'CGST_SGST',
        gstRate: Number(prev.gstRate) || 0,
      });

      const prevAdvances = Array.isArray(prev.advancePayments) ? prev.advancePayments : [];
      const advanceTotal = sumAdvancePayments(prevAdvances) || safeNonNegNum(prev.advanceTotal);
      const finalPaid =
        prev.finalPaidAmount !== undefined
          ? safeNonNegNum(prev.finalPaidAmount)
          : Math.max(0, safeNonNegNum(prev.totalPaid) - advanceTotal);
      const totalReceived = Math.round((advanceTotal + finalPaid) * 100) / 100;
      const totalPaid = Math.round(Math.min(totals.billAmount, totalReceived) * 100) / 100;
      const dueAmount = Math.round(Math.max(0, totals.billAmount - totalReceived) * 100) / 100;

      tx.update(entryRef, {
        lineItems: mergedItems,
        partsTotal: nextPartsTotal,
        labourTotal: nextLabourTotal,
        taxableAmount: totals.taxableAmount,
        cgst: totals.cgst,
        sgst: totals.sgst,
        igst: totals.igst,
        totalGst: totals.totalGst,
        billAmount: totals.billAmount,
        totalPaid,
        dueAmount,
        updatedByEmail: cleanEmail,
        updatedAt: now,
      });

      tx.set(histRef, {
        ownerUid: uid,
        entityType: 'entry',
        entityId: entryId,
        billNumber: Math.max(0, Number(prev.billNumber) || 0),
        registrationNumber: cleanStr(prev.registrationNumber, 32),
        action: 'update',
        summary: `Added ${newItems.length} part(s): ${newItems.map((i) => i.description).join(', ')}`.slice(0, 480),
        editedByEmail: cleanEmail,
        changes: [
          {
            field: 'lineItems',
            from: String(existingItems.length),
            to: String(mergedItems.length),
          },
        ],
        createdAt: now,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/entries/${entryId}`);
  }
}

export function subscribeProfile(uid: string, onData: (p: GarageProfile | null) => void): Unsubscribe {
  const ref = doc(db, 'users', uid);
  return onSnapshot(
    ref,
    (snap) => {
      onData(snap.exists() ? (snap.data() as GarageProfile) : null);
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }
  );
}

function cleanStr(val: string | undefined, max: number): string {
  return String(val || '').trim().slice(0, max);
}

export async function logEditHistory(
  uid: string,
  payload: Omit<EditHistory, 'id' | 'ownerUid' | 'createdAt'>
): Promise<void> {
  const id = genId('hist');
  const path = `users/${uid}/editHistory/${id}`;
  const record: Omit<EditHistory, 'id'> = {
    ownerUid: uid,
    entityType: payload.entityType,
    entityId: payload.entityId,
    billNumber: Number(payload.billNumber) || 0,
    registrationNumber: cleanStr(payload.registrationNumber, 32),
    action: payload.action,
    summary: cleanStr(payload.summary, 500) || 'Updated',
    editedByEmail: cleanStr(payload.editedByEmail, 180),
    changes: (payload.changes || []).slice(0, 40),
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, path), record);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

const VALID_STATUSES = ['Pending', 'In Repair', 'Ready', 'Delivered'] as const;
const VALID_PAYMENT_MODES = ['Cash', 'UPI', 'Bank', 'Card', 'Other'] as const;

export function sumAdvancePayments(list?: AdvancePayment[]): number {
  if (!Array.isArray(list)) return 0;
  const total = list.reduce((s, a) => s + (Number.isFinite(Number(a.amount)) && Number(a.amount) > 0 ? Number(a.amount) : 0), 0);
  return Math.round(total * 100) / 100;
}

function sanitizeAdvancePayments(list: AdvancePayment[] | undefined, fallbackDate: string): AdvancePayment[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((a) => a && Number.isFinite(Number(a.amount)) && Number(a.amount) > 0)
    .slice(0, 30)
    .map((a) => {
      const mode: PaymentMode = (VALID_PAYMENT_MODES as readonly string[]).includes(a.paymentMode)
        ? a.paymentMode
        : 'Cash';
      const date = a.date && /^\d{4}-\d{2}-\d{2}$/.test(a.date) ? a.date : fallbackDate;
      return {
        id: cleanStr(a.id, 64) || genId('adv'),
        date,
        amount: Math.round(safeNonNegNum(a.amount) * 100) / 100,
        paymentMode: mode,
        referenceNumber: cleanStr(a.referenceNumber, 80),
        notes: cleanStr(a.notes, 200),
        ledgerPaymentId: cleanStr(a.ledgerPaymentId, 80),
      };
    });
}

function safeNonNegNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function safeIntRange(val: unknown, fallback: number, min: number, max: number): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function stripUndefinedFromObject<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

const ENTRY_HAS_ALL_KEYS = [
  'ownerUid', 'entryDate', 'year', 'registrationNumber', 'vehicleName',
  'customerType', 'ownerName', 'billNumber', 'billAmount', 'totalPaid',
  'dueAmount', 'status', 'isDeleted', 'createdAt', 'updatedAt',
] as const;

const ENTRY_HAS_ONLY_KEYS = [
  'ownerUid', 'entryDate', 'year', 'registrationNumber', 'vehicleName',
  'vehicleCompany', 'workDetails', 'customerType', 'carBazarId', 'carBazarName',
  'ownerName', 'contactNumber', 'alternateContactNumber', 'address', 'billNumber',
  'billType', 'customerGstin', 'hsnSac', 'gstMode', 'gstRate', 'taxableAmount',
  'cgst', 'sgst', 'igst', 'totalGst', 'meterReading', 'partsTotal', 'labourTotal',
  'otherCharges', 'discount', 'billAmount', 'totalPaid', 'dueAmount',
  'paymentMode', 'advancePayments', 'advanceTotal', 'finalPaidAmount',
  'mechanicName', 'status', 'deliveryDate', 'remarks',
  'lineItems', 'photos', 'createdByEmail', 'updatedByEmail',
  'isDeleted', 'deletedAt', 'createdAt', 'updatedAt',
] as const;

const ENTRY_UPDATE_ALLOWED_KEYS = [
  'entryDate', 'year', 'registrationNumber', 'vehicleName', 'vehicleCompany',
  'workDetails', 'customerType', 'carBazarId', 'carBazarName', 'ownerName',
  'contactNumber', 'alternateContactNumber', 'address', 'billNumber',
  'billType', 'customerGstin', 'hsnSac', 'gstMode', 'gstRate', 'taxableAmount',
  'cgst', 'sgst', 'igst', 'totalGst', 'meterReading', 'partsTotal',
  'labourTotal', 'otherCharges', 'discount', 'billAmount', 'totalPaid', 'dueAmount',
  'paymentMode', 'advancePayments', 'advanceTotal', 'finalPaidAmount',
  'mechanicName', 'status', 'deliveryDate', 'remarks',
  'lineItems', 'photos', 'updatedByEmail', 'isDeleted', 'deletedAt', 'updatedAt',
] as const;

function validateEntryForRules(entryId: string, uid: string, d: Record<string, unknown>): string[] {
  const issues: string[] = [];
  const keys = Object.keys(d);
  const missingAll = ENTRY_HAS_ALL_KEYS.filter((k) => !(k in d));
  if (missingAll.length) issues.push(`missAll(${missingAll.join('|')})`);
  const extraOnly = keys.filter((k) => !(ENTRY_HAS_ONLY_KEYS as readonly string[]).includes(k));
  if (extraOnly.length) issues.push(`extraOnly(${extraOnly.join('|')})`);
  const checkStr = (k: string, v: unknown, min: number, max: number) => {
    if (typeof v !== 'string' || v.length < min || v.length > max) {
      issues.push(`${k}(${typeof v}:${typeof v === 'string' ? v.length : String(v)})`);
    }
  };
  const checkOptStr = (k: string, max: number) => {
    if (k in d) checkStr(k, d[k], 0, max);
  };
  const checkNum = (k: string, v: unknown, min: number) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min) {
      issues.push(`${k}(${typeof v}:${String(v)})`);
    }
  };
  const checkOptNum = (k: string, min: number) => {
    if (k in d) checkNum(k, d[k], min);
  };
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) issues.push(`uid_fmt(${uid.length})`);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(entryId)) issues.push(`id_fmt(${entryId})`);
  if (d.ownerUid !== uid) issues.push(`ownerUid(${String(d.ownerUid)})`);
  if (typeof d.entryDate !== 'string' || d.entryDate.length !== 10 || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(d.entryDate)) {
    issues.push(`entryDate(${String(d.entryDate)})`);
  }
  if (typeof d.year !== 'number' || !Number.isFinite(d.year) || d.year < 2000 || d.year > 2100) issues.push(`year(${String(d.year)})`);
  if (typeof d.billNumber !== 'number' || !Number.isFinite(d.billNumber) || d.billNumber < 1) issues.push(`billNumber(${String(d.billNumber)})`);
  checkStr('reg', d.registrationNumber, 1, 32);
  checkStr('veh', d.vehicleName, 1, 100);
  checkOptStr('vehicleCompany', 80);
  checkOptStr('workDetails', 1000);
  if (!['General', 'CarBazar'].includes(String(d.customerType))) issues.push(`customerType(${String(d.customerType)})`);
  checkOptStr('carBazarId', 128);
  checkOptStr('carBazarName', 120);
  checkStr('owner', d.ownerName, 1, 120);
  checkOptStr('contactNumber', 24);
  checkOptStr('alternateContactNumber', 24);
  checkOptStr('address', 240);
  if ('billType' in d && !['Normal', 'GST'].includes(String(d.billType))) issues.push(`billType(${String(d.billType)})`);
  checkOptStr('customerGstin', 24);
  checkOptStr('hsnSac', 24);
  if ('gstMode' in d && !['CGST_SGST', 'IGST'].includes(String(d.gstMode))) issues.push(`gstMode(${String(d.gstMode)})`);
  checkOptNum('gstRate', 0);
  checkOptNum('taxableAmount', 0);
  checkOptNum('cgst', 0);
  checkOptNum('sgst', 0);
  checkOptNum('igst', 0);
  checkOptNum('totalGst', 0);
  checkOptNum('meterReading', 0);
  checkOptNum('partsTotal', 0);
  checkOptNum('labourTotal', 0);
  checkOptNum('otherCharges', 0);
  checkOptNum('discount', 0);
  checkNum('billAmount', d.billAmount, 0);
  checkNum('totalPaid', d.totalPaid, 0);
  checkNum('dueAmount', d.dueAmount, 0);
  if (typeof d.totalPaid === 'number' && typeof d.billAmount === 'number' && d.totalPaid > d.billAmount + 0.01) {
    issues.push(`paid>bill(${d.totalPaid}>${d.billAmount})`);
  }
  if (typeof d.dueAmount === 'number' && typeof d.billAmount === 'number' && d.dueAmount > d.billAmount + 0.01) {
    issues.push(`due>bill(${d.dueAmount}>${d.billAmount})`);
  }
  if ('paymentMode' in d && !['Cash', 'UPI', 'Bank', 'Card', 'Other'].includes(String(d.paymentMode))) {
    issues.push(`paymentMode(${String(d.paymentMode)})`);
  }
  if ('advancePayments' in d && (!Array.isArray(d.advancePayments) || d.advancePayments.length > 30)) {
    issues.push(`advancePayments(${Array.isArray(d.advancePayments) ? d.advancePayments.length : typeof d.advancePayments})`);
  }
  checkOptNum('advanceTotal', 0);
  checkOptNum('finalPaidAmount', 0);
  checkOptStr('mechanicName', 100);
  if (!['Pending', 'In Repair', 'Ready', 'Delivered'].includes(String(d.status))) issues.push(`status(${String(d.status)})`);
  checkOptStr('deliveryDate', 20);
  checkOptStr('remarks', 1000);
  if ('lineItems' in d && (!Array.isArray(d.lineItems) || d.lineItems.length > 30)) {
    issues.push(`lineItems(${Array.isArray(d.lineItems) ? d.lineItems.length : typeof d.lineItems})`);
  }
  if ('photos' in d && (!Array.isArray(d.photos) || d.photos.length > 12)) {
    issues.push(`photos(${Array.isArray(d.photos) ? d.photos.length : typeof d.photos})`);
  }
  checkOptStr('createdByEmail', 180);
  checkOptStr('updatedByEmail', 180);
  if (typeof d.isDeleted !== 'boolean') issues.push(`isDeleted(${typeof d.isDeleted})`);
  checkOptStr('deletedAt', 64);
  checkStr('cAt', d.createdAt, 0, 64);
  checkStr('uAt', d.updatedAt, 0, 64);
  return issues;
}

async function buildRuleDiag(params: {
  uid: string;
  err: unknown;
  entryId?: string;
  patch?: Record<string, unknown>;
  preflightIssues?: string[];
  bytes?: number;
}): Promise<string> {
  const { uid, err, entryId, patch, preflightIssues = [], bytes } = params;
  const errCode = (err as { code?: string })?.code || 'unknown';
  let tokProbe = 'skip';
  try {
    const tok = await auth.currentUser?.getIdTokenResult();
    if (tok) {
      const em = String(tok.claims?.email || '');
      const ev = String(tok.claims?.email_verified);
      const emOk = isSuperAdminEmailOnly(em) ? 1 : 0;
      tokProbe = `em:${em ? 'ok' : 'none'}(${emOk})/ver:${ev}/p:${String(tok.signInProvider || '?')}`;
    } else {
      tokProbe = 'none';
    }
  } catch {
    tokProbe = 'err';
  }
  let profileProbe = 'skip';
  let profUpdatedAt = '';
  try {
    const ps = await getDocFromServer(doc(db, 'users', uid));
    if (ps.exists()) {
      profileProbe = 'exists';
      const pd = ps.data() as Record<string, unknown>;
      if (typeof pd.updatedAt === 'string') profUpdatedAt = pd.updatedAt;
    } else {
      profileProbe = 'missing';
    }
  } catch (pe) {
    profileProbe = `err:${(pe as { code?: string })?.code || 'fail'}`;
  }
  let profWriteProbe = 'skip';
  if (profUpdatedAt) {
    try {
      await updateDoc(doc(db, 'users', uid), { updatedAt: profUpdatedAt });
      profWriteProbe = 'ok';
    } catch (pwe) {
      profWriteProbe = `err:${(pwe as { code?: string })?.code || 'fail'}`;
    }
  }
  let accountProbe = 'skip';
  try {
    const as = await getDocFromServer(doc(db, 'appAccounts', auth.currentUser?.uid || uid));
    if (as.exists()) {
      const ad = as.data() as Record<string, unknown>;
      accountProbe = `${String(ad.status || '?')}/${String(ad.role || '?')}/g:${ad.garageId === uid ? 'ok' : 'no'}`;
    } else {
      accountProbe = 'missing';
    }
  } catch (ae) {
    accountProbe = `err:${(ae as { code?: string })?.code || 'fail'}`;
  }
  let srvProbe = '';
  if (entryId && patch) {
    try {
      const es = await getDocFromServer(doc(db, 'users', uid, 'entries', entryId));
      if (!es.exists()) {
        srvProbe = ' srv=missing';
      } else {
        const srvData = es.data() as Record<string, unknown>;
        const srvExtra = Object.keys(srvData).filter((k) => !(ENTRY_HAS_ONLY_KEYS as readonly string[]).includes(k));
        const srvMiss = ENTRY_HAS_ALL_KEYS.filter((k) => !(k in srvData));
        const merged = { ...srvData, ...patch };
        const srvIssues = validateEntryForRules(entryId, uid, merged);
        const updBad = Object.keys(patch).filter((k) => !(ENTRY_UPDATE_ALLOWED_KEYS as readonly string[]).includes(k));
        const updNull = Object.keys(patch).filter((k) => patch[k] === null || patch[k] === undefined || (typeof patch[k] === 'number' && !Number.isFinite(patch[k] as number)));
        const diffKeys = Object.keys(patch).filter((k) => {
          try {
            return JSON.stringify(patch[k]) !== JSON.stringify(srvData[k]);
          } catch {
            return true;
          }
        });
        const ownerEq = merged.ownerUid === srvData.ownerUid;
        const cAtEq = merged.createdAt === srvData.createdAt;
        let entNoop = 'skip';
        if (typeof srvData.updatedAt === 'string') {
          try {
            await updateDoc(doc(db, 'users', uid, 'entries', entryId), { updatedAt: srvData.updatedAt });
            entNoop = 'ok';
          } catch (ene) {
            entNoop = `err:${(ene as { code?: string })?.code || 'fail'}`;
          }
        }
        srvProbe = ` entNoop=${entNoop} srv=ok srvExtra=[${srvExtra.join(',')}] srvMiss=[${srvMiss.join(',')}] updBad=[${updBad.join(',')}] updNull=[${updNull.join(',')}] diff=[${diffKeys.join(',')}] ownEq=${ownerEq} cAtEq=${cAtEq} srvIssues=[${srvIssues.join(',')}]`;
      }
    } catch (ee) {
      srvProbe = ` srv=err:${(ee as { code?: string })?.code || 'fail'}`;
    }
  }
  const dbName = (db as unknown as { _databaseId?: { database?: string } })?._databaseId?.database || '?';
  const uidMatch = auth.currentUser?.uid === uid;
  const bytesPart = typeof bytes === 'number' ? ` bytes=${bytes}` : '';
  return `code=${errCode} db=${dbName} uidMatch=${uidMatch} tok=${tokProbe} acc=${accountProbe} profile=${profileProbe} profW=${profWriteProbe}${bytesPart} issues=[${preflightIssues.join(',')}]${srvProbe}`;
}

export async function createVehicleEntry(
  uid: string,
  data: Omit<VehicleEntry, 'id' | 'ownerUid' | 'totalPaid' | 'dueAmount' | 'isDeleted' | 'deletedAt' | 'createdAt' | 'updatedAt'>,
  initialPayment: { amount: number; date: string; mode: PaymentMode; notes?: string; referenceNumber?: string; idempotencyKey?: string },
  currentNextBillNumber: number,
  userEmail: string
): Promise<string> {
  const entryId = genId('ent');
  const now = new Date().toISOString();
  const safeIsoDate = (d: string | undefined, fallback: string) =>
    d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : fallback;
  const fallbackDate = now.slice(0, 10);
  const entryDate = safeIsoDate(data.entryDate, fallbackDate);
  const billAmount = Math.round(safeNonNegNum(data.billAmount) * 100) / 100;
  const rawAdvances = sanitizeAdvancePayments(data.advancePayments, entryDate);
  const advanceWrites: { adv: AdvancePayment; payId: string }[] = rawAdvances.map((adv) => {
    const payId = adv.ledgerPaymentId || `pay_adv_${entryId}_${adv.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)}`;
    return { adv: { ...adv, ledgerPaymentId: payId }, payId };
  });
  const advancePayments = advanceWrites.map((w) => w.adv);
  const advanceTotal = sumAdvancePayments(advancePayments);
  const finalPaidAmt = Math.round(safeNonNegNum(initialPayment.amount) * 100) / 100;
  const totalReceived = Math.round((advanceTotal + finalPaidAmt) * 100) / 100;
  const paidAmt = Math.min(billAmount, totalReceived);
  const dueAmt = Math.max(0, Math.round((billAmount - totalReceived) * 100) / 100);
  const currentYear = new Date().getFullYear();
  const year = safeIntRange(entryDate.slice(0, 4), currentYear, 2000, 2100);
  const payDate = safeIsoDate(initialPayment.date, entryDate);
  const payYear = safeIntRange(payDate.slice(0, 4), year, 2000, 2100);
  const paymentMode: PaymentMode = (VALID_PAYMENT_MODES as readonly string[]).includes(initialPayment.mode)
    ? initialPayment.mode
    : (VALID_PAYMENT_MODES as readonly string[]).includes(data.paymentMode)
    ? data.paymentMode
    : 'Cash';
  const status = (VALID_STATUSES as readonly string[]).includes(data.status)
    ? data.status
    : 'In Repair';
  const billNumber = Math.max(1, safeIntRange(data.billNumber, 1, 1, 1000000000));

  const cleanLineItems = (Array.isArray(data.lineItems) ? data.lineItems : [])
    .slice(0, 30)
    .map((item) => stripUndefinedFromObject({ ...item }));
  const cleanPhotos = (Array.isArray(data.photos) ? data.photos : [])
    .slice(0, 12)
    .map((ph) => stripUndefinedFromObject({ ...ph }));

  const entryDoc: Omit<VehicleEntry, 'id'> = {
    ownerUid: uid,
    entryDate,
    year,
    registrationNumber: cleanStr(data.registrationNumber.toUpperCase(), 32) || 'NA',
    vehicleName: cleanStr(data.vehicleName, 100) || 'Vehicle',
    vehicleCompany: cleanStr(data.vehicleCompany, 80),
    workDetails: cleanStr(data.workDetails, 1000),
    customerType: data.customerType === 'CarBazar' ? 'CarBazar' : 'General',
    carBazarId: data.customerType === 'CarBazar' ? cleanStr(data.carBazarId, 128) : '',
    carBazarName: data.customerType === 'CarBazar' ? cleanStr(data.carBazarName, 120) : '',
    ownerName: cleanStr(data.ownerName, 120) || 'Customer',
    contactNumber: cleanStr(data.contactNumber, 24),
    alternateContactNumber: cleanStr(data.alternateContactNumber, 24),
    address: cleanStr(data.address, 240),
    billNumber,
    billType: data.billType === 'GST' ? 'GST' : 'Normal',
    customerGstin: cleanStr(data.customerGstin?.toUpperCase(), 24),
    hsnSac: cleanStr(data.hsnSac, 24),
    gstMode: data.gstMode === 'IGST' ? 'IGST' : 'CGST_SGST',
    gstRate: Math.min(100, safeNonNegNum(data.gstRate)),
    taxableAmount: safeNonNegNum(data.taxableAmount),
    cgst: safeNonNegNum(data.cgst),
    sgst: safeNonNegNum(data.sgst),
    igst: safeNonNegNum(data.igst),
    totalGst: safeNonNegNum(data.totalGst),
    meterReading: safeNonNegNum(data.meterReading),
    partsTotal: safeNonNegNum(data.partsTotal),
    labourTotal: safeNonNegNum(data.labourTotal),
    otherCharges: safeNonNegNum(data.otherCharges),
    discount: safeNonNegNum(data.discount),
    billAmount,
    totalPaid: paidAmt,
    dueAmount: dueAmt,
    paymentMode,
    advancePayments,
    advanceTotal,
    finalPaidAmount: finalPaidAmt,
    mechanicName: cleanStr(data.mechanicName, 100),
    status,
    deliveryDate: cleanStr(data.deliveryDate, 20),
    remarks: cleanStr(data.remarks, 1000),
    lineItems: cleanLineItems,
    photos: cleanPhotos,
    createdByEmail: cleanStr(userEmail, 180),
    updatedByEmail: cleanStr(userEmail, 180),
    isDeleted: false,
    deletedAt: '',
    createdAt: now,
    updatedAt: now,
  };

  let payId = '';
  const preflightIssues = validateEntryForRules(entryId, uid, entryDoc);
  try {
    if (finalPaidAmt > 0 || advanceWrites.length > 0) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', uid, 'entries', entryId), entryDoc);

      for (const { adv, payId: advPayId } of advanceWrites) {
        const advPayDoc: Omit<PaymentTransaction, 'id'> = {
          ownerUid: uid,
          transactionId: genTxnId(),
          entryId,
          billNumber: entryDoc.billNumber,
          registrationNumber: entryDoc.registrationNumber,
          vehicleName: entryDoc.vehicleName,
          customerType: entryDoc.customerType,
          carBazarId: entryDoc.carBazarId,
          carBazarName: entryDoc.carBazarName,
          ownerName: entryDoc.ownerName,
          contactNumber: entryDoc.contactNumber,
          amount: adv.amount,
          paymentDate: adv.date,
          year: safeIntRange(adv.date.slice(0, 4), year, 2000, 2100),
          paymentMode: adv.paymentMode,
          referenceNumber: cleanStr(adv.referenceNumber, 80),
          receivedByEmail: cleanStr(userEmail, 180),
          idempotencyKey: cleanStr(`adv_${entryId}_${adv.id}`, 80),
          notes: cleanStr(adv.notes ? `[Advance] ${adv.notes}` : `[Advance] Advance payment — Bill #${entryDoc.billNumber}`, 400),
          isReversed: false,
          reversedReason: '',
          createdAt: now,
          updatedAt: now,
        };
        batch.set(doc(db, 'users', uid, 'payments', advPayId), advPayDoc);
      }

      if (finalPaidAmt > 0) {
        payId = genId('pay');
        const paymentDoc: Omit<PaymentTransaction, 'id'> = {
          ownerUid: uid,
          transactionId: genTxnId(),
          entryId,
          billNumber: entryDoc.billNumber,
          registrationNumber: entryDoc.registrationNumber,
          vehicleName: entryDoc.vehicleName,
          customerType: entryDoc.customerType,
          carBazarId: entryDoc.carBazarId,
          carBazarName: entryDoc.carBazarName,
          ownerName: entryDoc.ownerName,
          contactNumber: entryDoc.contactNumber,
          amount: finalPaidAmt,
          paymentDate: payDate,
          year: payYear,
          paymentMode,
          referenceNumber: cleanStr(initialPayment.referenceNumber, 80),
          receivedByEmail: cleanStr(userEmail, 180),
          idempotencyKey: cleanStr(initialPayment.idempotencyKey || `${entryId}_init`, 80),
          notes: cleanStr(initialPayment.notes || 'Final / entry payment', 400),
          isReversed: false,
          reversedReason: '',
          createdAt: now,
          updatedAt: now,
        };
        batch.set(doc(db, 'users', uid, 'payments', payId), paymentDoc);
      }

      await batch.commit();
    } else {
      await setDoc(doc(db, 'users', uid, 'entries', entryId), entryDoc);
    }

    // Log audit history and bump nextBillNumber independently so non-critical side effects never block saving an entry
    logEditHistory(uid, {
      entityType: 'entry',
      entityId: entryId,
      billNumber: entryDoc.billNumber,
      registrationNumber: entryDoc.registrationNumber,
      action: 'create',
      summary: `Created Bill #${entryDoc.billNumber} for ${entryDoc.registrationNumber} (${entryDoc.vehicleName}) — ₹${billAmount}, Paid ₹${paidAmt}`,
      editedByEmail: cleanStr(userEmail, 180),
      changes: [],
    }).catch(() => undefined);

    if (entryDoc.billNumber >= currentNextBillNumber) {
      updateGarageProfile(uid, {
        nextBillNumber: entryDoc.billNumber + 1,
      }).catch(() => undefined);
    }

    return entryId;
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    let bytes = -1;
    try {
      bytes = JSON.stringify(entryDoc).length;
    } catch {
      bytes = -2;
    }
    const diag = await buildRuleDiag({ uid, err, preflightIssues, bytes });
    const targetPath = payId
      ? `users/${uid}/entries/${entryId} (with payment ${payId})`
      : `users/${uid}/entries/${entryId}`;
    handleFirestoreError(new Error(`${baseMsg} | ${diag}`), OperationType.WRITE, targetPath);
  }
}

export async function updateVehicleEntry(
  uid: string,
  prev: VehicleEntry,
  next: Partial<VehicleEntry>,
  userEmail: string,
  paymentMeta?: { paymentDate?: string; referenceNumber?: string }
): Promise<void> {
  const now = new Date().toISOString();
  const safeIsoDate = (d: string | undefined, fallback: string) =>
    d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : fallback;
  const entryDate = safeIsoDate(next.entryDate, safeIsoDate(prev.entryDate, now.slice(0, 10)));
  const year = safeIntRange(entryDate.slice(0, 4), prev.year || new Date().getFullYear(), 2000, 2100);
  const billAmount = Math.round(safeNonNegNum(next.billAmount ?? prev.billAmount) * 100) / 100;
  const prevAdvances = sanitizeAdvancePayments(prev.advancePayments, entryDate);
  const prevAdvanceTotal = sumAdvancePayments(prevAdvances);
  const prevFinalPaid =
    prev.finalPaidAmount !== undefined
      ? Math.round(safeNonNegNum(prev.finalPaidAmount) * 100) / 100
      : Math.round(Math.max(0, safeNonNegNum(prev.totalPaid) - prevAdvanceTotal) * 100) / 100;

  const hasAdvanceUpdate = next.advancePayments !== undefined;
  const incomingAdvances = hasAdvanceUpdate
    ? sanitizeAdvancePayments(next.advancePayments, entryDate)
    : prevAdvances;

  const prevAdvById = new Map<string, AdvancePayment>();
  prevAdvances.forEach((a) => prevAdvById.set(a.id, a));
  const nextAdvIds = new Set(incomingAdvances.map((a) => a.id));

  const advToReverseIds: { payId: string; reason: string }[] = [];
  const advToCreate: { adv: AdvancePayment; payId: string }[] = [];
  const finalAdvances: AdvancePayment[] = [];

  for (const adv of incomingAdvances) {
    const oldAdv = prevAdvById.get(adv.id);
    if (!oldAdv) {
      const newPayId = adv.ledgerPaymentId || `pay_adv_${prev.id}_${adv.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36)}`;
      const withId: AdvancePayment = { ...adv, ledgerPaymentId: newPayId };
      advToCreate.push({ adv: withId, payId: newPayId });
      finalAdvances.push(withId);
    } else {
      const coreChanged =
        Math.round(oldAdv.amount * 100) !== Math.round(adv.amount * 100) ||
        oldAdv.date !== adv.date ||
        oldAdv.paymentMode !== adv.paymentMode;
      if (coreChanged) {
        if (oldAdv.ledgerPaymentId) {
          advToReverseIds.push({ payId: oldAdv.ledgerPaymentId, reason: 'Advance edited on entry update' });
        }
        const revPayId = `pay_adv_${adv.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 28)}_${genId('r')}`;
        const withId: AdvancePayment = { ...adv, ledgerPaymentId: revPayId };
        advToCreate.push({ adv: withId, payId: revPayId });
        finalAdvances.push(withId);
      } else {
        finalAdvances.push({
          ...adv,
          ledgerPaymentId: oldAdv.ledgerPaymentId || adv.ledgerPaymentId || '',
        });
      }
    }
  }

  for (const oldAdv of prevAdvances) {
    if (!nextAdvIds.has(oldAdv.id) && oldAdv.ledgerPaymentId) {
      advToReverseIds.push({ payId: oldAdv.ledgerPaymentId, reason: 'Advance deleted on entry update' });
    }
  }

  const nextAdvanceTotal = sumAdvancePayments(finalAdvances);
  const requestedFinalPaid =
    next.finalPaidAmount !== undefined
      ? Math.round(safeNonNegNum(next.finalPaidAmount) * 100) / 100
      : next.totalPaid !== undefined
      ? Math.round(Math.max(0, Number(next.totalPaid) - nextAdvanceTotal) * 100) / 100
      : prevFinalPaid;
  const totalReceived = Math.round((nextAdvanceTotal + requestedFinalPaid) * 100) / 100;
  const totalPaid = Math.round(Math.min(billAmount, totalReceived) * 100) / 100;
  const dueAmount = Math.round(Math.max(0, billAmount - totalReceived) * 100) / 100;
  const finalPaidDelta = Math.round((requestedFinalPaid - prevFinalPaid) * 100) / 100;
  const customerType = (next.customerType ?? prev.customerType) === 'CarBazar' ? 'CarBazar' : 'General';
  const rawMode = next.paymentMode ?? prev.paymentMode;
  const paymentMode: PaymentMode = (VALID_PAYMENT_MODES as readonly string[]).includes(rawMode)
    ? (rawMode as PaymentMode)
    : 'Cash';
  const rawStatus = next.status ?? prev.status;
  const status = (VALID_STATUSES as readonly string[]).includes(rawStatus)
    ? rawStatus
    : 'In Repair';
  const cleanLineItems = (Array.isArray(next.lineItems ?? prev.lineItems) ? (next.lineItems ?? prev.lineItems) : [])
    .slice(0, 30)
    .map((item) => stripUndefinedFromObject({ ...item }));
  const cleanPhotos = (Array.isArray(next.photos ?? prev.photos) ? (next.photos ?? prev.photos) : [])
    .slice(0, 12)
    .map((ph) => stripUndefinedFromObject({ ...ph }));

  const updated: Record<string, unknown> = {
    entryDate,
    year,
    registrationNumber: cleanStr((next.registrationNumber ?? prev.registrationNumber).toUpperCase(), 32) || 'NA',
    vehicleName: cleanStr(next.vehicleName ?? prev.vehicleName, 100) || 'Vehicle',
    vehicleCompany: cleanStr(next.vehicleCompany ?? prev.vehicleCompany, 80),
    workDetails: cleanStr(next.workDetails ?? prev.workDetails, 1000),
    customerType,
    carBazarId: customerType === 'CarBazar' ? cleanStr(next.carBazarId ?? prev.carBazarId, 128) : '',
    carBazarName: customerType === 'CarBazar' ? cleanStr(next.carBazarName ?? prev.carBazarName, 120) : '',
    ownerName: cleanStr(next.ownerName ?? prev.ownerName, 120) || 'Customer',
    contactNumber: cleanStr(next.contactNumber ?? prev.contactNumber, 24),
    alternateContactNumber: cleanStr(next.alternateContactNumber ?? prev.alternateContactNumber, 24),
    address: cleanStr(next.address ?? prev.address, 240),
    billNumber: Math.max(1, safeIntRange(next.billNumber ?? prev.billNumber, 1, 1, 1000000000)),
    billType: (next.billType ?? prev.billType) === 'GST' ? 'GST' : 'Normal',
    customerGstin: cleanStr((next.customerGstin ?? prev.customerGstin)?.toUpperCase(), 24),
    hsnSac: cleanStr(next.hsnSac ?? prev.hsnSac, 24),
    gstMode: (next.gstMode ?? prev.gstMode) === 'IGST' ? 'IGST' : 'CGST_SGST',
    gstRate: Math.min(100, safeNonNegNum(next.gstRate ?? prev.gstRate)),
    taxableAmount: safeNonNegNum(next.taxableAmount ?? prev.taxableAmount),
    cgst: safeNonNegNum(next.cgst ?? prev.cgst),
    sgst: safeNonNegNum(next.sgst ?? prev.sgst),
    igst: safeNonNegNum(next.igst ?? prev.igst),
    totalGst: safeNonNegNum(next.totalGst ?? prev.totalGst),
    meterReading: safeNonNegNum(next.meterReading ?? prev.meterReading),
    partsTotal: safeNonNegNum(next.partsTotal ?? prev.partsTotal),
    labourTotal: safeNonNegNum(next.labourTotal ?? prev.labourTotal),
    otherCharges: safeNonNegNum(next.otherCharges ?? prev.otherCharges),
    discount: safeNonNegNum(next.discount ?? prev.discount),
    billAmount,
    totalPaid,
    dueAmount,
    paymentMode,
    advancePayments: finalAdvances,
    advanceTotal: nextAdvanceTotal,
    finalPaidAmount: requestedFinalPaid,
    mechanicName: cleanStr(next.mechanicName ?? prev.mechanicName, 100),
    status,
    deliveryDate: cleanStr(next.deliveryDate ?? prev.deliveryDate, 20),
    remarks: cleanStr(next.remarks ?? prev.remarks, 1000),
    lineItems: cleanLineItems,
    photos: cleanPhotos,
    updatedByEmail: cleanStr(userEmail, 180),
    updatedAt: now,
  };

  const { id: _ignoreId, ...prevNoId } = prev as VehicleEntry & Record<string, unknown>;
  const mergedForCheck: Omit<VehicleEntry, 'id'> = {
    ...(prevNoId as Omit<VehicleEntry, 'id'>),
    ...(updated as Partial<Omit<VehicleEntry, 'id'>>),
    ownerUid: prev.ownerUid || uid,
    isDeleted: Boolean(prev.isDeleted),
    createdAt: prev.createdAt || now,
  };
  const preflightIssues = validateEntryForRules(prev.id, uid, mergedForCheck);

  const trackFields: (keyof VehicleEntry)[] = [
    'entryDate',
    'billNumber',
    'billType',
    'registrationNumber',
    'vehicleName',
    'ownerName',
    'contactNumber',
    'otherCharges',
    'totalGst',
    'billAmount',
    'advanceTotal',
    'finalPaidAmount',
    'totalPaid',
    'dueAmount',
    'status',
    'deliveryDate',
    'workDetails',
    'customerType',
  ];
  const changes: EditChangeItem[] = [];
  for (const f of trackFields) {
    const oldVal = String(prev[f] ?? '');
    const newVal = String(updated[f] ?? '');
    if (oldVal !== newVal) {
      changes.push({ field: f, from: oldVal.slice(0, 80), to: newVal.slice(0, 80) });
    }
  }

  let payId = '';
  try {
    const validReversals: { payId: string; reason: string }[] = [];
    for (const item of advToReverseIds) {
      try {
        const snap = await getDoc(doc(db, 'users', uid, 'payments', item.payId));
        if (snap.exists() && snap.data()?.isReversed !== true) {
          validReversals.push(item);
        }
      } catch {
        // Ignore missing or unreadable old ledger doc
      }
    }

    const needsBatch = finalPaidDelta > 0 || advToCreate.length > 0 || validReversals.length > 0;
    if (needsBatch) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid, 'entries', prev.id), updated);

      for (const rev of validReversals) {
        batch.update(doc(db, 'users', uid, 'payments', rev.payId), {
          isReversed: true,
          reversedReason: cleanStr(rev.reason, 300),
          updatedAt: now,
        });
      }

      for (const { adv, payId: advPayId } of advToCreate) {
        batch.set(doc(db, 'users', uid, 'payments', advPayId), {
          ownerUid: uid,
          transactionId: genTxnId(),
          entryId: prev.id,
          billNumber: Number(updated.billNumber),
          registrationNumber: String(updated.registrationNumber),
          vehicleName: String(updated.vehicleName),
          customerType,
          carBazarId: String(updated.carBazarId),
          carBazarName: String(updated.carBazarName),
          ownerName: String(updated.ownerName),
          contactNumber: String(updated.contactNumber),
          amount: adv.amount,
          paymentDate: adv.date,
          year: safeIntRange(adv.date.slice(0, 4), year, 2000, 2100),
          paymentMode: adv.paymentMode,
          referenceNumber: cleanStr(adv.referenceNumber, 80),
          receivedByEmail: cleanStr(userEmail, 180),
          idempotencyKey: cleanStr(`adv_${prev.id}_${adv.id}`, 80),
          notes: cleanStr(adv.notes ? `[Advance] ${adv.notes}` : `[Advance] Advance payment — Bill #${updated.billNumber}`, 400),
          isReversed: false,
          reversedReason: '',
          createdAt: now,
          updatedAt: now,
        });
      }

      if (finalPaidDelta > 0) {
        const rawPayDate = cleanStr(paymentMeta?.paymentDate, 10);
        const payDate = /^\d{4}-\d{2}-\d{2}$/.test(rawPayDate) ? rawPayDate : todayISO();
        const payYear = safeIntRange(payDate.slice(0, 4), year, 2000, 2100);
        payId = genId('pay');
        batch.set(doc(db, 'users', uid, 'payments', payId), {
          ownerUid: uid,
          transactionId: genTxnId(),
          entryId: prev.id,
          billNumber: Number(updated.billNumber),
          registrationNumber: String(updated.registrationNumber),
          vehicleName: String(updated.vehicleName),
          customerType,
          carBazarId: String(updated.carBazarId),
          carBazarName: String(updated.carBazarName),
          ownerName: String(updated.ownerName),
          contactNumber: String(updated.contactNumber),
          amount: finalPaidDelta,
          paymentDate: payDate,
          year: payYear,
          paymentMode,
          referenceNumber: cleanStr(paymentMeta?.referenceNumber, 80),
          receivedByEmail: cleanStr(userEmail, 180),
          idempotencyKey: '',
          notes: cleanStr(`Final payment received on edit/delivery — Bill #${updated.billNumber}`, 400),
          isReversed: false,
          reversedReason: '',
          createdAt: now,
          updatedAt: now,
        });
      }

      await batch.commit();
    } else {
      await updateDoc(doc(db, 'users', uid, 'entries', prev.id), updated);
    }

    // Log audit history independently so non-critical audit writes never block saving edits
    logEditHistory(uid, {
      entityType: 'entry',
      entityId: prev.id,
      billNumber: Number(updated.billNumber),
      registrationNumber: String(updated.registrationNumber),
      action: 'update',
      summary: changes.length
        ? `Updated ${changes.map((c) => c.field).join(', ')} on Bill #${updated.billNumber}`
        : `Updated Bill #${updated.billNumber}`,
      editedByEmail: cleanStr(userEmail, 180),
      changes: changes.slice(0, 40),
    }).catch(() => undefined);
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    let bytes = -1;
    try {
      bytes = JSON.stringify(updated).length;
    } catch {
      bytes = -2;
    }
    const diag = await buildRuleDiag({
      uid,
      err,
      entryId: prev.id,
      patch: updated,
      preflightIssues,
      bytes,
    });
    const targetPath = payId
      ? `users/${uid}/entries/${prev.id} (with payment ${payId})`
      : `users/${uid}/entries/${prev.id}`;
    handleFirestoreError(new Error(`${baseMsg} | ${diag}`), OperationType.UPDATE, targetPath);
  }
}

export async function recordEntryPayment(
  uid: string,
  entry: VehicleEntry,
  payment: { amount: number; paymentDate: string; paymentMode: PaymentMode; notes?: string; referenceNumber?: string; idempotencyKey?: string },
  userEmail: string
): Promise<PaymentTransaction> {
  const amt = Math.round(safeNonNegNum(payment.amount) * 100) / 100;
  if (amt <= 0) throw new Error('Payment amount must be greater than zero.');
  const now = new Date().toISOString();
  const payDate = /^\d{4}-\d{2}-\d{2}$/.test(cleanStr(payment.paymentDate, 10))
    ? cleanStr(payment.paymentDate, 10)
    : todayISO();
  const payYear = safeIntRange(payDate.slice(0, 4), new Date().getFullYear(), 2000, 2100);
  const paymentMode: PaymentMode = (VALID_PAYMENT_MODES as readonly string[]).includes(payment.paymentMode)
    ? payment.paymentMode
    : 'Cash';
  const safeKey = cleanStr(payment.idempotencyKey, 80);
  const payId = safeKey ? `pay_${safeKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60)}` : genId('pay');
  const billAmt = Math.round(safeNonNegNum(entry.billAmount) * 100) / 100;
  const prevAdvTotal = sumAdvancePayments(entry.advancePayments);
  const prevFinalPaid =
    entry.finalPaidAmount !== undefined
      ? safeNonNegNum(entry.finalPaidAmount)
      : Math.max(0, safeNonNegNum(entry.totalPaid) - prevAdvTotal);
  const nextFinalPaid = Math.round((prevFinalPaid + amt) * 100) / 100;
  const totalReceivedAfter = Math.round((prevAdvTotal + nextFinalPaid) * 100) / 100;
  const newTotalPaid = Math.min(billAmt, totalReceivedAfter);
  const newDue = Math.max(0, Math.round((billAmt - totalReceivedAfter) * 100) / 100);

  if (safeKey) {
    try {
      const existingSnap = await getDoc(doc(db, 'users', uid, 'payments', payId));
      if (existingSnap.exists()) {
        return { id: existingSnap.id, ...(existingSnap.data() as Omit<PaymentTransaction, 'id'>) };
      }
    } catch {
      // Proceed to write
    }
  }

  const payDoc: Omit<PaymentTransaction, 'id'> = {
    ownerUid: uid,
    transactionId: genTxnId(),
    entryId: entry.id,
    billNumber: Math.max(0, safeIntRange(entry.billNumber, 0, 0, 1000000000)),
    registrationNumber: cleanStr(entry.registrationNumber, 32),
    vehicleName: cleanStr(entry.vehicleName, 100),
    customerType: entry.customerType === 'CarBazar' ? 'CarBazar' : 'General',
    carBazarId: entry.customerType === 'CarBazar' ? cleanStr(entry.carBazarId, 128) : '',
    carBazarName: entry.customerType === 'CarBazar' ? cleanStr(entry.carBazarName, 120) : '',
    ownerName: cleanStr(entry.ownerName, 120) || 'Customer',
    contactNumber: cleanStr(entry.contactNumber, 24),
    amount: amt,
    paymentDate: payDate,
    year: payYear,
    paymentMode,
    referenceNumber: cleanStr(payment.referenceNumber, 80),
    receivedByEmail: cleanStr(userEmail, 180),
    idempotencyKey: safeKey,
    notes: cleanStr(payment.notes, 400),
    isReversed: false,
    reversedReason: '',
    createdAt: now,
    updatedAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'payments', payId), payDoc);
    batch.update(doc(db, 'users', uid, 'entries', entry.id), {
      totalPaid: newTotalPaid,
      dueAmount: newDue,
      finalPaidAmount: nextFinalPaid,
      updatedByEmail: cleanStr(userEmail, 180),
      updatedAt: now,
    });
    await batch.commit();

    // Log audit history independently so non-critical audit writes never block recording a payment
    logEditHistory(uid, {
      entityType: 'payment',
      entityId: payId,
      billNumber: payDoc.billNumber,
      registrationNumber: payDoc.registrationNumber,
      action: 'payment',
      summary: `Payment ${payDoc.transactionId}: ₹${amt} via ${paymentMode} for Bill #${payDoc.billNumber} (Due left: ₹${newDue})`,
      editedByEmail: cleanStr(userEmail, 180),
      changes: [],
    }).catch(() => undefined);

    return { id: payId, ...payDoc };
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    const entryPatch: Record<string, unknown> = {
      totalPaid: newTotalPaid,
      dueAmount: newDue,
      updatedByEmail: cleanStr(userEmail, 180),
      updatedAt: now,
    };
    const diag = await buildRuleDiag({
      uid,
      err,
      entryId: entry.id,
      patch: entryPatch,
    });
    handleFirestoreError(new Error(`${baseMsg} | ${diag}`), OperationType.WRITE, `users/${uid}/payments/${payId}`);
  }
}

export async function recordCarBazarBulkPayment(
  uid: string,
  account: CarBazarAccount,
  payment: { amount: number; paymentDate: string; paymentMode: PaymentMode; notes?: string; referenceNumber?: string; idempotencyKey?: string },
  userEmail: string
): Promise<PaymentTransaction> {
  const amt = Number(payment.amount) || 0;
  if (amt <= 0) throw new Error('Payment amount must be greater than zero.');
  const now = new Date().toISOString();
  const safeKey = cleanStr(payment.idempotencyKey, 80);
  const payId = safeKey ? `pay_${safeKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60)}` : genId('pay');

  if (safeKey) {
    const existingSnap = await getDoc(doc(db, 'users', uid, 'payments', payId));
    if (existingSnap.exists()) {
      return { id: existingSnap.id, ...(existingSnap.data() as Omit<PaymentTransaction, 'id'>) };
    }
  }

  const payDoc: Omit<PaymentTransaction, 'id'> = {
    ownerUid: uid,
    transactionId: genTxnId(),
    entryId: '',
    billNumber: 0,
    registrationNumber: '',
    vehicleName: '',
    customerType: 'CarBazar',
    carBazarId: account.id,
    carBazarName: account.name,
    ownerName: account.ownerName || account.name,
    contactNumber: account.contactNumber,
    amount: amt,
    paymentDate: payment.paymentDate,
    year: Number(payment.paymentDate.slice(0, 4)) || new Date().getFullYear(),
    paymentMode: payment.paymentMode,
    referenceNumber: cleanStr(payment.referenceNumber, 80),
    receivedByEmail: cleanStr(userEmail, 180),
    idempotencyKey: safeKey,
    notes: cleanStr(payment.notes || `Bulk payment — ${account.name}`, 400),
    isReversed: false,
    reversedReason: '',
    createdAt: now,
    updatedAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'payments', payId), payDoc);
    batch.set(doc(db, 'users', uid, 'editHistory', genId('hist')), {
      ownerUid: uid,
      entityType: 'payment',
      entityId: payId,
      billNumber: 0,
      registrationNumber: '',
      action: 'payment',
      summary: `Dealer Account Payment ${payDoc.transactionId}: ₹${amt} received from ${account.name} (${payment.paymentMode})`,
      editedByEmail: cleanStr(userEmail, 180),
      changes: [],
      createdAt: now,
    });
    await batch.commit();
    return { id: payId, ...payDoc };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/payments/${payId}`);
  }
}

export async function reversePayment(
  uid: string,
  payment: PaymentTransaction,
  reason: string,
  linkedEntry: VehicleEntry | undefined,
  userEmail: string
): Promise<void> {
  if (payment.isReversed) return;
  const now = new Date().toISOString();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'payments', payment.id), {
      isReversed: true,
      reversedReason: cleanStr(reason || 'Reversed by owner', 300),
      updatedAt: now,
    });
    if (linkedEntry) {
      const existingAdvances = sanitizeAdvancePayments(linkedEntry.advancePayments, linkedEntry.entryDate);
      const matchedAdv = existingAdvances.find((a) => a.ledgerPaymentId === payment.id);
      const prevAdvTotal = sumAdvancePayments(existingAdvances);
      const prevFinalPaid =
        linkedEntry.finalPaidAmount !== undefined
          ? Math.round(safeNonNegNum(linkedEntry.finalPaidAmount) * 100) / 100
          : Math.round(Math.max(0, safeNonNegNum(linkedEntry.totalPaid) - prevAdvTotal) * 100) / 100;

      if (matchedAdv) {
        const nextAdvances = existingAdvances.filter((a) => a.ledgerPaymentId !== payment.id);
        const nextAdvTotal = sumAdvancePayments(nextAdvances);
        const nextReceived = Math.round((nextAdvTotal + prevFinalPaid) * 100) / 100;
        const nextPaid = Math.min(linkedEntry.billAmount, nextReceived);
        const nextDue = Math.max(0, Math.round((linkedEntry.billAmount - nextReceived) * 100) / 100);
        batch.update(doc(db, 'users', uid, 'entries', linkedEntry.id), {
          advancePayments: nextAdvances,
          advanceTotal: nextAdvTotal,
          finalPaidAmount: prevFinalPaid,
          totalPaid: nextPaid,
          dueAmount: nextDue,
          updatedByEmail: cleanStr(userEmail, 180),
          updatedAt: now,
        });
      } else {
        const nextFinalPaid = Math.max(0, Math.round((prevFinalPaid - payment.amount) * 100) / 100);
        const nextReceived = Math.round((prevAdvTotal + nextFinalPaid) * 100) / 100;
        const nextPaid = Math.min(linkedEntry.billAmount, nextReceived);
        const nextDue = Math.max(0, Math.round((linkedEntry.billAmount - nextReceived) * 100) / 100);
        batch.update(doc(db, 'users', uid, 'entries', linkedEntry.id), {
          finalPaidAmount: nextFinalPaid,
          totalPaid: nextPaid,
          dueAmount: nextDue,
          updatedByEmail: cleanStr(userEmail, 180),
          updatedAt: now,
        });
      }
    }
    batch.set(doc(db, 'users', uid, 'editHistory', genId('hist')), {
      ownerUid: uid,
      entityType: 'payment',
      entityId: payment.id,
      billNumber: payment.billNumber || 0,
      registrationNumber: payment.registrationNumber || '',
      action: 'reverse',
      summary: `Reversed ${payment.transactionId} (₹${payment.amount}) — ${reason || 'Correction'}`,
      editedByEmail: cleanStr(userEmail, 180),
      changes: [],
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/payments/${payment.id}`);
  }
}

export async function softDeleteEntry(uid: string, entry: VehicleEntry, userEmail: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'entries', entry.id), {
      isDeleted: true,
      deletedAt: now,
      updatedAt: now,
    });
    batch.set(doc(db, 'users', uid, 'editHistory', genId('hist')), {
      ownerUid: uid,
      entityType: 'entry',
      entityId: entry.id,
      billNumber: entry.billNumber,
      registrationNumber: entry.registrationNumber,
      action: 'delete',
      summary: `Moved Bill #${entry.billNumber} (${entry.registrationNumber}) to Recycle Bin`,
      editedByEmail: cleanStr(userEmail, 180),
      changes: [],
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/entries/${entry.id}`);
  }
}

export async function restoreEntry(uid: string, entry: VehicleEntry, userEmail: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'entries', entry.id), {
      isDeleted: false,
      deletedAt: '',
      updatedAt: now,
    });
    batch.set(doc(db, 'users', uid, 'editHistory', genId('hist')), {
      ownerUid: uid,
      entityType: 'entry',
      entityId: entry.id,
      billNumber: entry.billNumber,
      registrationNumber: entry.registrationNumber,
      action: 'restore',
      summary: `Restored Bill #${entry.billNumber} (${entry.registrationNumber}) from Recycle Bin`,
      editedByEmail: cleanStr(userEmail, 180),
      changes: [],
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/entries/${entry.id}`);
  }
}

export async function permanentDeleteEntry(uid: string, entryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'entries', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/entries/${entryId}`);
  }
}

export async function saveCarBazarAccount(
  uid: string,
  data: Omit<CarBazarAccount, 'id' | 'ownerUid' | 'isDeleted' | 'createdAt' | 'updatedAt'>,
  existing?: CarBazarAccount,
  userEmail = ''
): Promise<string> {
  const id = existing?.id || genId('cb');
  const now = new Date().toISOString();
  try {
    if (existing) {
      await updateDoc(doc(db, 'users', uid, 'carBazars', id), {
        name: cleanStr(data.name, 120),
        ownerName: cleanStr(data.ownerName, 120),
        contactNumber: cleanStr(data.contactNumber, 24),
        address: cleanStr(data.address, 240),
        openingBalance: Number(data.openingBalance) || 0,
        openingBalanceDate: cleanStr(data.openingBalanceDate, 10),
        notes: cleanStr(data.notes, 500),
        updatedAt: now,
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'carBazars', id), {
        ownerUid: uid,
        name: cleanStr(data.name, 120),
        ownerName: cleanStr(data.ownerName, 120),
        contactNumber: cleanStr(data.contactNumber, 24),
        address: cleanStr(data.address, 240),
        openingBalance: Number(data.openingBalance) || 0,
        openingBalanceDate: cleanStr(data.openingBalanceDate, 10),
        notes: cleanStr(data.notes, 500),
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      });
      await logEditHistory(uid, {
        entityType: 'carBazar',
        entityId: id,
        billNumber: 0,
        registrationNumber: '',
        action: 'create',
        summary: `Created Dealer Account: ${data.name}`,
        editedByEmail: userEmail,
        changes: [],
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/carBazars/${id}`);
  }
}

export async function toggleCarBazarDelete(uid: string, acc: CarBazarAccount, isDeleted: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'carBazars', acc.id), {
      isDeleted,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/carBazars/${acc.id}`);
  }
}

export async function permanentDeleteCarBazar(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'carBazars', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/carBazars/${id}`);
  }
}

export async function saveSparePart(
  uid: string,
  data: Omit<SparePartItem, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>,
  existing?: SparePartItem
): Promise<string> {
  const id = existing?.id || genId('part');
  const now = new Date().toISOString();
  try {
    if (existing) {
      await updateDoc(doc(db, 'users', uid, 'partsCatalog', id), {
        barcode: cleanStr(data.barcode, 64),
        name: cleanStr(data.name, 140),
        category: data.category,
        rate: Math.max(0, Number(data.rate) || 0),
        stockQty: Math.max(0, Number(data.stockQty) || 0),
        company: cleanStr(data.company, 80),
        updatedAt: now,
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'partsCatalog', id), {
        ownerUid: uid,
        barcode: cleanStr(data.barcode, 64),
        name: cleanStr(data.name, 140),
        category: data.category,
        rate: Math.max(0, Number(data.rate) || 0),
        stockQty: Math.max(0, Number(data.stockQty) || 0),
        company: cleanStr(data.company, 80),
        createdAt: now,
        updatedAt: now,
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/partsCatalog/${id}`);
  }
}

export async function deleteSparePart(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'partsCatalog', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/partsCatalog/${id}`);
  }
}

export async function saveStaffMember(
  uid: string,
  data: Omit<StaffMember, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>,
  existing?: StaffMember,
  actorEmail = ''
): Promise<string> {
  const id = existing?.id || genId('stf');
  const now = new Date().toISOString();
  try {
    if (existing) {
      await updateDoc(doc(db, 'users', uid, 'staff', id), {
        name: cleanStr(data.name, 120),
        email: cleanStr(data.email, 180),
        phone: cleanStr(data.phone, 24),
        role: data.role,
        isActive: Boolean(data.isActive),
        updatedAt: now,
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'staff', id), {
        ownerUid: uid,
        name: cleanStr(data.name, 120),
        email: cleanStr(data.email, 180),
        phone: cleanStr(data.phone, 24),
        role: data.role,
        isActive: Boolean(data.isActive),
        createdAt: now,
        updatedAt: now,
      });
      await logEditHistory(uid, {
        entityType: 'staff',
        entityId: id,
        billNumber: 0,
        registrationNumber: '',
        action: 'create',
        summary: `Added staff member ${data.name} (${data.role})`,
        editedByEmail: actorEmail,
        changes: [],
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/staff/${id}`);
  }
}

export async function deleteStaffMember(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'staff', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/staff/${id}`);
  }
}

export async function saveBackupMetadata(
  uid: string,
  data: Omit<BackupRecord, 'id' | 'ownerUid' | 'createdAt'>
): Promise<string> {
  const id = genId('bkp');
  const now = new Date().toISOString();
  try {
    await setDoc(doc(db, 'users', uid, 'backups', id), {
      ownerUid: uid,
      ...data,
      createdAt: now,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/backups/${id}`);
  }
}

/** Merge-safe restore: adds missing documents without deleting existing newer records */
export async function restoreFromSnapshot(
  uid: string,
  snapshot: {
    entries?: VehicleEntry[];
    payments?: PaymentTransaction[];
    carBazars?: CarBazarAccount[];
    partsCatalog?: SparePartItem[];
  },
  existingIds: {
    entries: Set<string>;
    payments: Set<string>;
    carBazars: Set<string>;
    parts: Set<string>;
  }
): Promise<{ restoredEntries: number; restoredPayments: number; restoredCarBazars: number; restoredParts: number }> {
  let restoredEntries = 0;
  let restoredPayments = 0;
  let restoredCarBazars = 0;
  let restoredParts = 0;
  const now = new Date().toISOString();

  const ops: Array<{ path: string; data: Record<string, unknown> }> = [];

  (snapshot.carBazars || []).forEach((cb) => {
    if (cb?.id && !existingIds.carBazars.has(cb.id)) {
      const { id: _id, ...rest } = cb;
      ops.push({ path: `users/${uid}/carBazars/${cb.id}`, data: { ...rest, ownerUid: uid, updatedAt: rest.updatedAt || now } });
      restoredCarBazars++;
    }
  });
  (snapshot.entries || []).forEach((ent) => {
    if (ent?.id && !existingIds.entries.has(ent.id)) {
      const { id: _id, ...rest } = ent;
      ops.push({ path: `users/${uid}/entries/${ent.id}`, data: { ...rest, ownerUid: uid, updatedAt: rest.updatedAt || now } });
      restoredEntries++;
    }
  });
  (snapshot.payments || []).forEach((pay) => {
    if (pay?.id && !existingIds.payments.has(pay.id)) {
      const { id: _id, ...rest } = pay;
      ops.push({ path: `users/${uid}/payments/${pay.id}`, data: { ...rest, ownerUid: uid, updatedAt: rest.updatedAt || now } });
      restoredPayments++;
    }
  });
  (snapshot.partsCatalog || []).forEach((pt) => {
    if (pt?.id && !existingIds.parts.has(pt.id)) {
      const { id: _id, ...rest } = pt;
      ops.push({ path: `users/${uid}/partsCatalog/${pt.id}`, data: { ...rest, ownerUid: uid, updatedAt: rest.updatedAt || now } });
      restoredParts++;
    }
  });

  // Chunk batches at 400 writes (Firestore limit is 500)
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + 400)) {
      batch.set(doc(db, op.path), op.data);
    }
    await batch.commit();
  }

  return { restoredEntries, restoredPayments, restoredCarBazars, restoredParts };
}

/** Compress photo using canvas for crisp mobile uploads & small Firestore offline previews */
export async function compressImage(
  file: File,
  maxWidth = 1000,
  quality = 0.72
): Promise<{ fullBlob: Blob; thumbDataUrl: string; originalSizeKB: number; compressedSizeKB: number }> {
  const originalSizeKB = Math.max(1, Math.round(file.size / 1024));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const thumbScale = Math.min(1, 220 / img.width);
        const tCanvas = document.createElement('canvas');
        tCanvas.width = Math.max(1, Math.round(img.width * thumbScale));
        tCanvas.height = Math.max(1, Math.round(img.height * thumbScale));
        const tCtx = tCanvas.getContext('2d');
        tCtx?.drawImage(img, 0, 0, tCanvas.width, tCanvas.height);
        const thumbDataUrl = tCanvas.toDataURL('image/jpeg', 0.6);

        canvas.toBlob(
          (blob) => {
            if (!blob) return reject(new Error('Compression failed'));
            const compressedSizeKB = Math.max(1, Math.round(blob.size / 1024));
            resolve({ fullBlob: blob, thumbDataUrl, originalSizeKB, compressedSizeKB });
          },
          'image/jpeg',
          quality
        );
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/** Compute Car Bazar closing balance strictly from Opening + Total Bills - Total Payments */
export function computeCarBazarLedger(
  account: CarBazarAccount,
  entries: VehicleEntry[],
  payments: PaymentTransaction[]
) {
  const bazarEntries = entries.filter((e) => !e.isDeleted && e.customerType === 'CarBazar' && e.carBazarId === account.id);
  const bazarPayments = payments.filter((p) => !p.isReversed && p.customerType === 'CarBazar' && p.carBazarId === account.id);
  const totalBills = bazarEntries.reduce((s, e) => s + (Number(e.billAmount) || 0), 0);
  const totalPayments = bazarPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const opening = Number(account.openingBalance) || 0;
  const closingBalance = opening + totalBills - totalPayments;
  return {
    entries: bazarEntries,
    payments: bazarPayments,
    openingBalance: opening,
    totalBills,
    totalPayments,
    closingBalance,
  };
}

/** Group General Customers across all their vehicles (e.g., 5 cars under one name/phone!) */
export function aggregateGeneralCustomers(entries: VehicleEntry[]): CustomerSummary[] {
  const map = new Map<string, CustomerSummary>();
  entries
    .filter((e) => !e.isDeleted && e.customerType === 'General')
    .forEach((e) => {
      const phoneKey = (e.contactNumber || '').replace(/\D/g, '');
      const key = phoneKey || e.ownerName.trim().toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.entries.push(e);
        existing.totalBilled += e.billAmount;
        existing.totalPaid += e.totalPaid;
        existing.totalDue += e.dueAmount;
        if (!existing.address && e.address) existing.address = e.address;
      } else {
        map.set(key, {
          key,
          ownerName: e.ownerName,
          contactNumber: e.contactNumber,
          address: e.address,
          entries: [e],
          totalBilled: e.billAmount,
          totalPaid: e.totalPaid,
          totalDue: e.dueAmount,
        });
      }
    });
  return Array.from(map.values()).sort((a, b) => b.totalDue - a.totalDue || b.totalBilled - a.totalBilled);
}

function sanitizeServiceReminder(uid: string, input: ServiceReminder): ServiceReminder {
  const norm = normalizeRegNo(input.normalizedRegNo || input.id || input.registrationNumber);
  if (!norm) {
    throw new Error('Valid vehicle registration number is required for a service reminder.');
  }
  const now = new Date().toISOString();
  const today = todayISO();
  const safeDate = (d: string | undefined, fallback: string) =>
    d && ISO_DATE_REGEX.test(d) ? d : fallback;
  const safeOptDate = (d: string | undefined) => (d && ISO_DATE_REGEX.test(d) ? d : '');

  const lastServiceDate = safeDate(input.lastServiceDate, today);
  const latestOdometerDate = safeDate(input.latestOdometerDate, lastServiceDate);
  const lastServiceKm = Math.max(0, Math.round(Number(input.lastServiceKm) || 0));
  const latestOdometerKm = Math.max(0, Math.round(Number(input.latestOdometerKm) || 0));
  const intervalKm = Math.max(100, Math.min(500000, Math.round(Number(input.intervalKm) || DEFAULT_INTERVAL_KM)));
  const intervalMonths = Math.max(1, Math.min(120, Math.round(Number(input.intervalMonths) || DEFAULT_INTERVAL_MONTHS)));
  const alertDaysBefore = Math.max(1, Math.min(90, Math.round(Number(input.alertDaysBefore) || DEFAULT_ALERT_DAYS_BEFORE)));
  const avgInputUnit = input.avgInputUnit === 'month' ? 'month' : 'day';
  const avgInputValue = Math.max(0, Number(input.avgInputValue) || 0);
  const avgKmPerDayManual = clampKmPerDay(input.avgKmPerDayManual);
  const avgKmPerDayEffective = clampKmPerDay(input.avgKmPerDayEffective);
  const avgSource = input.avgSource === 'blended' || input.avgSource === 'observed' ? input.avgSource : 'manual';
  const status =
    input.status === 'snoozed' || input.status === 'paused' || input.status === 'off' ? input.status : 'active';
  const snoozedUntilDate = status === 'snoozed' ? safeOptDate(input.snoozedUntilDate) : '';
  const inactiveReason =
    status === 'paused' || status === 'off'
      ? cleanStr(input.inactiveReason, 300) || 'Paused by user'
      : '';
  const inactiveAt = status === 'paused' || status === 'off' ? cleanStr(input.inactiveAt || now, 64) : '';

  const schedule = computeReminderSchedule({
    lastServiceDate,
    lastServiceKm,
    latestOdometerKm,
    latestOdometerDate,
    intervalKm,
    intervalMonths,
    alertDaysBefore,
    avgKmPerDayEffective,
    status,
    snoozedUntilDate,
  });

  return {
    id: norm,
    ownerUid: uid,
    registrationNumber: cleanStr((input.registrationNumber || norm).toUpperCase(), 32) || norm,
    normalizedRegNo: norm,
    vehicleName: cleanStr(input.vehicleName, 100) || 'Vehicle',
    vehicleCompany: cleanStr(input.vehicleCompany, 80),
    ownerName: cleanStr(input.ownerName, 120) || 'Customer',
    contactNumber: cleanStr(input.contactNumber, 24),
    alternateContactNumber: cleanStr(input.alternateContactNumber, 24),
    address: cleanStr(input.address, 240),
    customerType: input.customerType === 'CarBazar' ? 'CarBazar' : 'General',
    carBazarId: input.customerType === 'CarBazar' ? cleanStr(input.carBazarId, 128) : '',
    carBazarName: input.customerType === 'CarBazar' ? cleanStr(input.carBazarName, 120) : '',
    lastServiceDate,
    lastServiceKm,
    lastServiceEntryId: cleanStr(input.lastServiceEntryId, 128),
    latestOdometerKm,
    latestOdometerDate,
    latestEntryId: cleanStr(input.latestEntryId, 128),
    intervalKm,
    intervalMonths,
    alertDaysBefore,
    avgInputUnit,
    avgInputValue,
    avgKmPerDayManual,
    avgKmPerDayEffective,
    avgSource,
    nextDueKm: schedule.nextDueKm,
    nextDueByKmDate: schedule.nextDueByKmDate,
    nextDueByTimeDate: schedule.nextDueByTimeDate,
    nextDueDate: schedule.nextDueDate,
    dueReason: schedule.dueReason,
    alertStartDate: schedule.alertStartDate,
    status,
    snoozedUntilDate,
    snoozeNote: status === 'snoozed' ? cleanStr(input.snoozeNote, 300) : '',
    inactiveReason,
    inactiveAt,
    lastReminderSentAt: cleanStr(input.lastReminderSentAt, 64),
    lastReminderCount: Math.max(0, Math.floor(Number(input.lastReminderCount) || 0)),
    serviceCycleCount: Math.max(1, Math.floor(Number(input.serviceCycleCount) || 1)),
    serviceNotes: cleanStr(input.serviceNotes, 600),
    createdAt: cleanStr(input.createdAt || now, 64),
    updatedAt: now,
  };
}

export async function upsertServiceReminder(uid: string, reminder: ServiceReminder): Promise<ServiceReminder> {
  const sanitized = sanitizeServiceReminder(uid, reminder);
  const path = `users/${uid}/serviceReminders/${sanitized.id}`;
  try {
    await setDoc(doc(db, path), sanitized);
    return sanitized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function recordReminderSent(uid: string, reminder: ServiceReminder): Promise<ServiceReminder> {
  const now = new Date().toISOString();
  const next: ServiceReminder = {
    ...reminder,
    lastReminderSentAt: now,
    lastReminderCount: Math.max(0, Math.floor(Number(reminder.lastReminderCount) || 0)) + 1,
    updatedAt: now,
  };
  return upsertServiceReminder(uid, next);
}

export async function snoozeServiceReminder(
  uid: string,
  reminder: ServiceReminder,
  snoozedUntilDate: string,
  note: string
): Promise<ServiceReminder> {
  const next: ServiceReminder = {
    ...reminder,
    status: 'snoozed',
    snoozedUntilDate,
    snoozeNote: note,
    inactiveReason: '',
    inactiveAt: '',
    updatedAt: new Date().toISOString(),
  };
  return upsertServiceReminder(uid, next);
}

export async function pauseOrOffServiceReminder(
  uid: string,
  reminder: ServiceReminder,
  targetStatus: 'paused' | 'off',
  reason: string
): Promise<ServiceReminder> {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new Error('Reason is mandatory when pausing or turning off a reminder.');
  }
  const now = new Date().toISOString();
  const next: ServiceReminder = {
    ...reminder,
    status: targetStatus,
    snoozedUntilDate: '',
    snoozeNote: '',
    inactiveReason: cleanReason,
    inactiveAt: now,
    updatedAt: now,
  };
  return upsertServiceReminder(uid, next);
}

export async function resumeServiceReminder(uid: string, reminder: ServiceReminder): Promise<ServiceReminder> {
  const next: ServiceReminder = {
    ...reminder,
    status: 'active',
    snoozedUntilDate: '',
    snoozeNote: '',
    inactiveReason: '',
    inactiveAt: '',
    updatedAt: new Date().toISOString(),
  };
  return upsertServiceReminder(uid, next);
}

export async function resetServiceReminderCycle(
  uid: string,
  reminder: ServiceReminder,
  params: {
    serviceDate: string;
    serviceKm: number;
    serviceNotes?: string;
    serviceEntryId?: string;
  }
): Promise<ServiceReminder> {
  const km = Math.max(0, Math.round(Number(params.serviceKm) || 0));
  const next: ServiceReminder = {
    ...reminder,
    lastServiceDate: params.serviceDate,
    lastServiceKm: km,
    lastServiceEntryId: params.serviceEntryId ?? '',
    latestOdometerKm: km,
    latestOdometerDate: params.serviceDate,
    latestEntryId: params.serviceEntryId ?? reminder.latestEntryId,
    avgKmPerDayEffective: reminder.avgKmPerDayManual > 0 ? reminder.avgKmPerDayManual : reminder.avgKmPerDayEffective,
    avgSource: reminder.avgKmPerDayManual > 0 ? 'manual' : reminder.avgSource,
    status: 'active',
    snoozedUntilDate: '',
    snoozeNote: '',
    inactiveReason: '',
    inactiveAt: '',
    serviceCycleCount: Math.max(1, Math.floor(Number(reminder.serviceCycleCount) || 1)) + 1,
    serviceNotes: params.serviceNotes !== undefined ? params.serviceNotes : reminder.serviceNotes,
    updatedAt: new Date().toISOString(),
  };
  return upsertServiceReminder(uid, next);
}

export async function deleteServiceReminder(uid: string, reminderId: string): Promise<void> {
  const norm = normalizeRegNo(reminderId);
  const path = `users/${uid}/serviceReminders/${norm}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
