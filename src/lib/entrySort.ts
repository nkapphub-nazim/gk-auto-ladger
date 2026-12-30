import type { Language, VehicleEntry, VehicleStatus } from '../types/garage';

export type EntrySortField =
  | 'date'
  | 'bill'
  | 'delivery'
  | 'amount'
  | 'due'
  | 'name'
  | 'status';

export type EntrySortKey =
  | 'date_desc'
  | 'date_asc'
  | 'bill_desc'
  | 'bill_asc'
  | 'delivery_desc'
  | 'delivery_asc'
  | 'amount_desc'
  | 'amount_asc'
  | 'due_desc'
  | 'due_asc'
  | 'name_asc'
  | 'name_desc'
  | 'status'
  | 'status_desc';

export interface EntrySortOption {
  key: EntrySortKey;
  label: string;
  shortLabel: string;
}

export interface EntrySortFieldOption {
  field: EntrySortField;
  label: string;
}

const STATUS_RANK: Record<VehicleStatus, number> = {
  Pending: 0,
  'In Repair': 1,
  Ready: 2,
  Delivered: 3,
};

const STORAGE_PREFIX = 'gk_entry_sort_';

const VALID_KEYS = new Set<EntrySortKey>([
  'date_desc',
  'date_asc',
  'bill_desc',
  'bill_asc',
  'delivery_desc',
  'delivery_asc',
  'amount_desc',
  'amount_asc',
  'due_desc',
  'due_asc',
  'name_asc',
  'name_desc',
  'status',
  'status_desc',
]);

export function loadSavedSortKey(scope: string, fallback: EntrySortKey = 'date_desc'): EntrySortKey {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${scope}`) as EntrySortKey | null;
    if (raw && VALID_KEYS.has(raw)) return raw;
  } catch {
    // Ignore storage errors
  }
  return fallback;
}

export function saveSortKey(scope: string, key: EntrySortKey): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${scope}`, key);
  } catch {
    // Ignore storage errors
  }
}

export function getSortField(key: EntrySortKey): EntrySortField {
  if (key.startsWith('date')) return 'date';
  if (key.startsWith('bill')) return 'bill';
  if (key.startsWith('delivery')) return 'delivery';
  if (key.startsWith('amount')) return 'amount';
  if (key.startsWith('due')) return 'due';
  if (key.startsWith('name')) return 'name';
  return 'status';
}

export function getDefaultKeyForField(field: EntrySortField): EntrySortKey {
  switch (field) {
    case 'date':
      return 'date_desc';
    case 'bill':
      return 'bill_desc';
    case 'delivery':
      return 'delivery_desc';
    case 'amount':
      return 'amount_desc';
    case 'due':
      return 'due_desc';
    case 'name':
      return 'name_asc';
    case 'status':
      return 'status';
  }
}

export function getFlippedSortKey(key: EntrySortKey): EntrySortKey {
  switch (key) {
    case 'date_desc':
      return 'date_asc';
    case 'date_asc':
      return 'date_desc';
    case 'bill_desc':
      return 'bill_asc';
    case 'bill_asc':
      return 'bill_desc';
    case 'delivery_desc':
      return 'delivery_asc';
    case 'delivery_asc':
      return 'delivery_desc';
    case 'amount_desc':
      return 'amount_asc';
    case 'amount_asc':
      return 'amount_desc';
    case 'due_desc':
      return 'due_asc';
    case 'due_asc':
      return 'due_desc';
    case 'name_asc':
      return 'name_desc';
    case 'name_desc':
      return 'name_asc';
    case 'status':
      return 'status_desc';
    case 'status_desc':
      return 'status';
  }
}

export function isSortDescending(key: EntrySortKey): boolean {
  return (
    key === 'date_desc' ||
    key === 'bill_desc' ||
    key === 'delivery_desc' ||
    key === 'amount_desc' ||
    key === 'due_desc' ||
    key === 'name_desc' ||
    key === 'status_desc'
  );
}

export function getEntrySortFieldOptions(
  lang: Language,
  opts?: {
    includeDelivery?: boolean;
    allowAmount?: boolean;
    allowDue?: boolean;
  }
): EntrySortFieldOption[] {
  const hi = lang === 'hi';
  const includeDelivery = Boolean(opts?.includeDelivery);
  const allowAmount = opts?.allowAmount !== false;
  const allowDue = opts?.allowDue !== false;

  const list: EntrySortFieldOption[] = [
    { field: 'date', label: hi ? 'तारीख' : 'Date' },
    { field: 'bill', label: hi ? 'बिल नं.' : 'Bill No.' },
  ];

  if (includeDelivery) {
    list.push({ field: 'delivery', label: hi ? 'डिलीवरी' : 'Delivery' });
  }

  if (allowAmount) {
    list.push({ field: 'amount', label: hi ? 'राशि' : 'Amount' });
  }

  if (allowDue) {
    list.push({ field: 'due', label: hi ? 'बकाया' : 'Due' });
  }

  list.push(
    { field: 'name', label: hi ? 'नाम' : 'Name' },
    { field: 'status', label: hi ? 'स्थिति' : 'Status' }
  );

  return list;
}

export function getSortDirectionLabel(key: EntrySortKey, lang: Language): string {
  const hi = lang === 'hi';
  switch (key) {
    case 'date_desc':
    case 'delivery_desc':
      return hi ? 'नई → पुरानी' : 'New → Old';
    case 'date_asc':
    case 'delivery_asc':
      return hi ? 'पुरानी → नई' : 'Old → New';
    case 'bill_desc':
    case 'amount_desc':
    case 'due_desc':
      return hi ? 'ज़्यादा → कम' : 'High → Low';
    case 'bill_asc':
    case 'amount_asc':
    case 'due_asc':
      return hi ? 'कम → ज़्यादा' : 'Low → High';
    case 'name_asc':
      return 'A → Z';
    case 'name_desc':
      return 'Z → A';
    case 'status':
      return 'Pending → Delivered';
    case 'status_desc':
      return 'Delivered → Pending';
  }
}

export function getEntrySortOptions(
  lang: Language,
  opts?: {
    includeDelivery?: boolean;
    allowAmount?: boolean;
    allowDue?: boolean;
  }
): EntrySortOption[] {
  const hi = lang === 'hi';
  const includeDelivery = Boolean(opts?.includeDelivery);
  const allowAmount = opts?.allowAmount !== false;
  const allowDue = opts?.allowDue !== false;

  const list: EntrySortOption[] = [
    {
      key: 'date_desc',
      label: hi ? 'तारीख: नई से पुरानी' : 'Date: New to Old',
      shortLabel: hi ? 'नई→पुरानी' : 'New→Old',
    },
    {
      key: 'date_asc',
      label: hi ? 'तारीख: पुरानी से नई' : 'Date: Old to New',
      shortLabel: hi ? 'पुरानी→नई' : 'Old→New',
    },
    {
      key: 'bill_desc',
      label: hi ? 'बिल नं.: बड़ा से छोटा (Desc)' : 'Bill No.: High to Low (Desc)',
      shortLabel: hi ? 'बिल ↓' : 'Bill ↓',
    },
    {
      key: 'bill_asc',
      label: hi ? 'बिल नं.: छोटा से बड़ा (Asc)' : 'Bill No.: Low to High (Asc)',
      shortLabel: hi ? 'बिल ↑' : 'Bill ↑',
    },
  ];

  if (includeDelivery) {
    list.push(
      {
        key: 'delivery_desc',
        label: hi ? 'डिलीवरी तारीख: नई से पुरानी' : 'Delivery Date: New to Old',
        shortLabel: hi ? 'डिलीवरी ↓' : 'Del ↓',
      },
      {
        key: 'delivery_asc',
        label: hi ? 'डिलीवरी तारीख: पुरानी से नई' : 'Delivery Date: Old to New',
        shortLabel: hi ? 'डिलीवरी ↑' : 'Del ↑',
      }
    );
  }

  if (allowAmount) {
    list.push(
      {
        key: 'amount_desc',
        label: hi ? 'बिल राशि: ज़्यादा से कम' : 'Bill Amount: High to Low',
        shortLabel: hi ? 'राशि ↓' : 'Amt ↓',
      },
      {
        key: 'amount_asc',
        label: hi ? 'बिल राशि: कम से ज़्यादा' : 'Bill Amount: Low to High',
        shortLabel: hi ? 'राशि ↑' : 'Amt ↑',
      }
    );
  }

  if (allowDue) {
    list.push({
      key: 'due_desc',
      label: hi ? 'बकाया राशि: ज़्यादा से कम' : 'Due Amount: High to Low',
      shortLabel: hi ? 'बकाया ↓' : 'Due ↓',
    });
  }

  list.push(
    {
      key: 'name_asc',
      label: hi ? 'ग्राहक नाम: A → Z' : 'Customer Name: A → Z',
      shortLabel: 'A→Z',
    },
    {
      key: 'name_desc',
      label: hi ? 'ग्राहक नाम: Z → A' : 'Customer Name: Z → A',
      shortLabel: 'Z→A',
    },
    {
      key: 'status',
      label: hi ? 'स्थिति (Pending → Delivered)' : 'Status (Pending → Delivered)',
      shortLabel: hi ? 'स्थिति' : 'Status',
    }
  );

  return list;
}

export function sortEntries(entries: VehicleEntry[], key: EntrySortKey): VehicleEntry[] {
  const arr = [...entries];
  arr.sort((a, b) => {
    switch (key) {
      case 'date_desc':
        return (
          (b.entryDate || '').localeCompare(a.entryDate || '') ||
          (b.billNumber || 0) - (a.billNumber || 0) ||
          (b.createdAt || '').localeCompare(a.createdAt || '')
        );
      case 'date_asc':
        return (
          (a.entryDate || '').localeCompare(b.entryDate || '') ||
          (a.billNumber || 0) - (b.billNumber || 0) ||
          (a.createdAt || '').localeCompare(b.createdAt || '')
        );
      case 'bill_desc':
        return (
          (b.billNumber || 0) - (a.billNumber || 0) ||
          (b.entryDate || '').localeCompare(a.entryDate || '')
        );
      case 'bill_asc':
        return (
          (a.billNumber || 0) - (b.billNumber || 0) ||
          (a.entryDate || '').localeCompare(b.entryDate || '')
        );
      case 'delivery_desc':
        return (
          (b.deliveryDate || '').localeCompare(a.deliveryDate || '') ||
          (b.entryDate || '').localeCompare(a.entryDate || '') ||
          (b.billNumber || 0) - (a.billNumber || 0)
        );
      case 'delivery_asc':
        return (
          (a.deliveryDate || '9999-99-99').localeCompare(b.deliveryDate || '9999-99-99') ||
          (a.entryDate || '').localeCompare(b.entryDate || '') ||
          (a.billNumber || 0) - (b.billNumber || 0)
        );
      case 'amount_desc':
        return (
          (Number(b.billAmount) || 0) - (Number(a.billAmount) || 0) ||
          (b.entryDate || '').localeCompare(a.entryDate || '')
        );
      case 'amount_asc':
        return (
          (Number(a.billAmount) || 0) - (Number(b.billAmount) || 0) ||
          (a.entryDate || '').localeCompare(b.entryDate || '')
        );
      case 'due_desc':
        return (
          (Number(b.dueAmount) || 0) - (Number(a.dueAmount) || 0) ||
          (b.entryDate || '').localeCompare(a.entryDate || '')
        );
      case 'due_asc':
        return (
          (Number(a.dueAmount) || 0) - (Number(b.dueAmount) || 0) ||
          (a.entryDate || '').localeCompare(b.entryDate || '')
        );
      case 'name_asc':
        return (
          (a.ownerName || '').localeCompare(b.ownerName || '', undefined, { sensitivity: 'base' }) ||
          (a.registrationNumber || '').localeCompare(b.registrationNumber || '')
        );
      case 'name_desc':
        return (
          (b.ownerName || '').localeCompare(a.ownerName || '', undefined, { sensitivity: 'base' }) ||
          (a.registrationNumber || '').localeCompare(b.registrationNumber || '')
        );
      case 'status':
        return (
          (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) ||
          (b.entryDate || '').localeCompare(a.entryDate || '') ||
          (b.billNumber || 0) - (a.billNumber || 0)
        );
      case 'status_desc':
        return (
          (STATUS_RANK[b.status] ?? 9) - (STATUS_RANK[a.status] ?? 9) ||
          (b.entryDate || '').localeCompare(a.entryDate || '') ||
          (b.billNumber || 0) - (a.billNumber || 0)
        );
      default:
        return (b.entryDate || '').localeCompare(a.entryDate || '') || (b.billNumber || 0) - (a.billNumber || 0);
    }
  });
  return arr;
}
