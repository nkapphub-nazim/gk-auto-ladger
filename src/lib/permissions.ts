import type {
  AccessFlags,
  AppAccount,
  MemberPermissionsDoc,
  NavTab,
  PermissionPreset,
  UserPermissions,
  VehicleEntry,
  WorkspaceRole,
} from '../types/garage';
import { todayISO } from './i18n';

export const SUPER_ADMIN_EMAIL = 'gkcargarage@gmail.com';
export const SUPER_ADMIN_EMAILS = ['gkcargarage@gmail.com', 'nkapphub@gmail.com'] as const;

// Network/server clock offset (ms) to resist client date manipulation for "Today's Entries Only"
let serverTimeOffsetMs = 0;
let serverTimeSynced = false;

export async function syncServerClock(): Promise<string> {
  if (serverTimeSynced) return getServerTodayISO();
  try {
    const res = await fetch(window.location.origin + '/', {
      method: 'HEAD',
      cache: 'no-store',
    });
    const dateHeader = res.headers.get('Date');
    if (dateHeader) {
      const serverMs = Date.parse(dateHeader);
      if (Number.isFinite(serverMs)) {
        serverTimeOffsetMs = serverMs - Date.now();
        serverTimeSynced = true;
      }
    }
  } catch {
    // Offline fallback uses device clock
  }
  return getServerTodayISO();
}

export function getServerTodayISO(): string {
  const now = new Date(Date.now() + serverTimeOffsetMs);
  if (Number.isNaN(now.getTime())) return todayISO();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isSuperAdminUser(
  user: { email?: string | null; emailVerified?: boolean } | null | undefined
): boolean {
  if (!user?.email) return false;
  return isSuperAdminEmailOnly(user.email) && user.emailVerified === true;
}

export function isSuperAdminEmailOnly(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (SUPER_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export const FULL_ACCESS_FLAGS: AccessFlags = {
  canAddParts: true,
  canViewDeliveredVehicles: true,
  canViewBillAmount: true,
  canViewPaidAmount: true,
  canViewDueAmount: true,
  financialDateScope: 'all',
  canPrintShareBill: true,
  canViewPhoneBook: true,
  canViewAuditLogs: true,
  canUnlockLocker: true,
};

export const MANAGER_ACCESS_FLAGS: AccessFlags = {
  canAddParts: true,
  canViewDeliveredVehicles: true,
  canViewBillAmount: true,
  canViewPaidAmount: true,
  canViewDueAmount: true,
  financialDateScope: 'all',
  canPrintShareBill: true,
  canViewPhoneBook: true,
  canViewAuditLogs: true,
  canUnlockLocker: false,
};

export const DATA_ENTRY_ACCESS_FLAGS: AccessFlags = {
  canAddParts: true,
  canViewDeliveredVehicles: false,
  canViewBillAmount: false,
  canViewPaidAmount: false,
  canViewDueAmount: false,
  financialDateScope: 'today',
  canPrintShareBill: false,
  canViewPhoneBook: false,
  canViewAuditLogs: false,
  canUnlockLocker: false,
};

export const VIEW_ONLY_ACCESS_FLAGS: AccessFlags = {
  canAddParts: false,
  canViewDeliveredVehicles: false,
  canViewBillAmount: false,
  canViewPaidAmount: false,
  canViewDueAmount: false,
  financialDateScope: 'today',
  canPrintShareBill: false,
  canViewPhoneBook: false,
  canViewAuditLogs: false,
  canUnlockLocker: false,
};

export const FULL_PERMISSIONS: UserPermissions = {
  pages: {
    dashboard: true,
    entry: true,
    udhari: true,
    carBazar: true,
    search: true,
    reports: true,
    parts: true,
    backup: true,
    recycleBin: true,
    settings: true,
  },
  actions: {
    entries: { view: true, create: true, edit: true, delete: true },
    payments: { receivePayment: true, reversePayment: true },
    carBazar: { view: true, create: true, edit: true, delete: true },
    parts: { view: true, create: true, edit: true, delete: true },
    reports: { viewReports: true, exportPdfExcel: true },
    backup: { backupDrive: true, restoreDrive: true, deleteDriveFile: true },
    recycleBin: { restore: true, permanentDelete: true },
    settings: { manageGarageSettings: true },
  },
  access: { ...FULL_ACCESS_FLAGS },
};

export const VIEW_ONLY_PERMISSIONS: UserPermissions = {
  pages: {
    dashboard: true,
    entry: false,
    udhari: false,
    carBazar: false,
    search: true,
    reports: false,
    parts: false,
    backup: false,
    recycleBin: false,
    settings: false,
  },
  actions: {
    entries: { view: true, create: false, edit: false, delete: false },
    payments: { receivePayment: false, reversePayment: false },
    carBazar: { view: false, create: false, edit: false, delete: false },
    parts: { view: false, create: false, edit: false, delete: false },
    reports: { viewReports: false, exportPdfExcel: false },
    backup: { backupDrive: false, restoreDrive: false, deleteDriveFile: false },
    recycleBin: { restore: false, permanentDelete: false },
    settings: { manageGarageSettings: false },
  },
  access: { ...VIEW_ONLY_ACCESS_FLAGS },
};

export const DATA_ENTRY_PERMISSIONS: UserPermissions = {
  pages: {
    dashboard: true,
    entry: true,
    udhari: false,
    carBazar: false,
    search: true,
    reports: false,
    parts: false,
    backup: false,
    recycleBin: false,
    settings: false,
  },
  actions: {
    entries: { view: true, create: true, edit: false, delete: false },
    payments: { receivePayment: false, reversePayment: false },
    carBazar: { view: false, create: false, edit: false, delete: false },
    parts: { view: false, create: false, edit: false, delete: false },
    reports: { viewReports: false, exportPdfExcel: false },
    backup: { backupDrive: false, restoreDrive: false, deleteDriveFile: false },
    recycleBin: { restore: false, permanentDelete: false },
    settings: { manageGarageSettings: false },
  },
  access: { ...DATA_ENTRY_ACCESS_FLAGS },
};

export const MANAGER_PERMISSIONS: UserPermissions = {
  pages: {
    dashboard: true,
    entry: true,
    udhari: true,
    carBazar: true,
    search: true,
    reports: true,
    parts: true,
    backup: false,
    recycleBin: true,
    settings: false,
  },
  actions: {
    entries: { view: true, create: true, edit: true, delete: false },
    payments: { receivePayment: true, reversePayment: true },
    carBazar: { view: true, create: true, edit: true, delete: false },
    parts: { view: true, create: true, edit: true, delete: false },
    reports: { viewReports: true, exportPdfExcel: true },
    backup: { backupDrive: false, restoreDrive: false, deleteDriveFile: false },
    recycleBin: { restore: true, permanentDelete: false },
    settings: { manageGarageSettings: false },
  },
  access: { ...MANAGER_ACCESS_FLAGS },
};

export function getAccessFlags(perms?: UserPermissions | null): AccessFlags {
  return normalizeAccessFlags(perms?.access, perms);
}

export function normalizeAccessFlags(
  raw?: Partial<AccessFlags> | null,
  perms?: Partial<UserPermissions> | null
): AccessFlags {
  const isLegacyManager =
    Boolean(perms?.pages?.reports && perms?.actions?.entries?.edit);
  const defaults = isLegacyManager ? MANAGER_ACCESS_FLAGS : VIEW_ONLY_ACCESS_FLAGS;
  return {
    canAddParts:
      raw?.canAddParts !== undefined
        ? Boolean(raw.canAddParts)
        : Boolean(perms?.actions?.entries?.edit || defaults.canAddParts),
    canViewDeliveredVehicles:
      raw?.canViewDeliveredVehicles !== undefined
        ? Boolean(raw.canViewDeliveredVehicles)
        : defaults.canViewDeliveredVehicles,
    canViewBillAmount:
      raw?.canViewBillAmount !== undefined
        ? Boolean(raw.canViewBillAmount)
        : defaults.canViewBillAmount,
    canViewPaidAmount:
      raw?.canViewPaidAmount !== undefined
        ? Boolean(raw.canViewPaidAmount)
        : defaults.canViewPaidAmount,
    canViewDueAmount:
      raw?.canViewDueAmount !== undefined
        ? Boolean(raw.canViewDueAmount)
        : defaults.canViewDueAmount,
    financialDateScope:
      raw?.financialDateScope === 'all' || raw?.financialDateScope === 'today'
        ? raw.financialDateScope
        : defaults.financialDateScope,
    canPrintShareBill:
      raw?.canPrintShareBill !== undefined
        ? Boolean(raw.canPrintShareBill)
        : Boolean(perms?.actions?.reports?.exportPdfExcel ?? defaults.canPrintShareBill),
    canViewPhoneBook:
      raw?.canViewPhoneBook !== undefined
        ? Boolean(raw.canViewPhoneBook)
        : defaults.canViewPhoneBook,
    canViewAuditLogs:
      raw?.canViewAuditLogs !== undefined
        ? Boolean(raw.canViewAuditLogs)
        : defaults.canViewAuditLogs,
    canUnlockLocker:
      raw?.canUnlockLocker !== undefined ? Boolean(raw.canUnlockLocker) : false,
  };
}

export function clonePermissions(perms: UserPermissions): UserPermissions {
  return {
    pages: { ...perms.pages },
    actions: {
      entries: { ...perms.actions.entries },
      payments: { ...perms.actions.payments },
      carBazar: { ...perms.actions.carBazar },
      parts: { ...perms.actions.parts },
      reports: { ...perms.actions.reports },
      backup: { ...perms.actions.backup },
      recycleBin: { ...perms.actions.recycleBin },
      settings: { ...perms.actions.settings },
    },
    access: { ...getAccessFlags(perms) },
  };
}

export function getPresetPermissions(preset: PermissionPreset): UserPermissions {
  switch (preset) {
    case 'view_only':
      return clonePermissions(VIEW_ONLY_PERMISSIONS);
    case 'data_entry':
      return clonePermissions(DATA_ENTRY_PERMISSIONS);
    case 'manager':
      return clonePermissions(MANAGER_PERMISSIONS);
    case 'custom':
    default:
      return clonePermissions(DATA_ENTRY_PERMISSIONS);
  }
}

export function normalizePermissions(raw?: Partial<UserPermissions> | null): UserPermissions {
  const base = clonePermissions(VIEW_ONLY_PERMISSIONS);
  if (!raw) return base;
  if (raw.pages) {
    base.pages = {
      dashboard: Boolean(raw.pages.dashboard),
      entry: Boolean(raw.pages.entry),
      udhari: Boolean(raw.pages.udhari),
      carBazar: Boolean(raw.pages.carBazar),
      search: Boolean(raw.pages.search),
      reports: Boolean(raw.pages.reports),
      parts: Boolean(raw.pages.parts),
      backup: Boolean(raw.pages.backup),
      recycleBin: Boolean(raw.pages.recycleBin),
      settings: Boolean(raw.pages.settings),
    };
  }
  if (raw.actions) {
    if (raw.actions.entries) {
      base.actions.entries = {
        view: Boolean(raw.actions.entries.view),
        create: Boolean(raw.actions.entries.create),
        edit: Boolean(raw.actions.entries.edit),
        delete: Boolean(raw.actions.entries.delete),
      };
    }
    if (raw.actions.payments) {
      base.actions.payments = {
        receivePayment: Boolean(raw.actions.payments.receivePayment),
        reversePayment: Boolean(raw.actions.payments.reversePayment),
      };
    }
    if (raw.actions.carBazar) {
      base.actions.carBazar = {
        view: Boolean(raw.actions.carBazar.view),
        create: Boolean(raw.actions.carBazar.create),
        edit: Boolean(raw.actions.carBazar.edit),
        delete: Boolean(raw.actions.carBazar.delete),
      };
    }
    if (raw.actions.parts) {
      base.actions.parts = {
        view: Boolean(raw.actions.parts.view),
        create: Boolean(raw.actions.parts.create),
        edit: Boolean(raw.actions.parts.edit),
        delete: Boolean(raw.actions.parts.delete),
      };
    }
    if (raw.actions.reports) {
      base.actions.reports = {
        viewReports: Boolean(raw.actions.reports.viewReports),
        exportPdfExcel: Boolean(raw.actions.reports.exportPdfExcel),
      };
    }
    if (raw.actions.backup) {
      base.actions.backup = {
        backupDrive: Boolean(raw.actions.backup.backupDrive),
        restoreDrive: Boolean(raw.actions.backup.restoreDrive),
        deleteDriveFile: Boolean(raw.actions.backup.deleteDriveFile),
      };
    }
    if (raw.actions.recycleBin) {
      base.actions.recycleBin = {
        restore: Boolean(raw.actions.recycleBin.restore),
        permanentDelete: Boolean(raw.actions.recycleBin.permanentDelete),
      };
    }
    if (raw.actions.settings) {
      base.actions.settings = {
        manageGarageSettings: Boolean(raw.actions.settings.manageGarageSettings),
      };
    }
  }
  base.access = normalizeAccessFlags(raw.access, base);
  return base;
}

/**
 * Resolves the gate-level workspace role ('admin' | 'manager' | 'staff').
 * Drives top-level routing (Full App vs StaffWorkspace).
 */
export function resolveWorkspaceRole(params: {
  account: AppAccount | null;
  memberPermDoc: MemberPermissionsDoc | null;
  isSuperAdmin: boolean;
  quickRoleLock?: 'Admin' | 'Manager' | 'Employee';
}): WorkspaceRole {
  const { account, memberPermDoc, isSuperAdmin, quickRoleLock = 'Admin' } = params;
  if (isSuperAdmin && quickRoleLock === 'Admin') return 'admin';
  if (account?.role === 'admin') {
    if (quickRoleLock === 'Employee') return 'staff';
    if (quickRoleLock === 'Manager') return 'manager';
    return 'admin';
  }
  if (memberPermDoc?.memberRole === 'manager' || (!memberPermDoc?.memberRole && memberPermDoc?.preset === 'manager')) {
    return 'manager';
  }
  return 'staff';
}

/**
 * Resolves effective runtime permissions for a signed-in user.
 * Note: Firestore security rules independently enforce all permissions server-side.
 */
export function resolveEffectivePermissions(params: {
  account: AppAccount | null;
  memberPermDoc: MemberPermissionsDoc | null;
  isSuperAdmin: boolean;
  quickRoleLock?: 'Admin' | 'Manager' | 'Employee';
}): UserPermissions {
  const { account, memberPermDoc, isSuperAdmin, quickRoleLock = 'Admin' } = params;

  if (isSuperAdmin && quickRoleLock === 'Admin') {
    return clonePermissions(FULL_PERMISSIONS);
  }
  if (!account) {
    return clonePermissions(VIEW_ONLY_PERMISSIONS);
  }
  if (account.role === 'admin') {
    if (quickRoleLock === 'Employee') {
      return clonePermissions(DATA_ENTRY_PERMISSIONS);
    }
    if (quickRoleLock === 'Manager') {
      return clonePermissions(MANAGER_PERMISSIONS);
    }
    return clonePermissions(FULL_PERMISSIONS);
  }
  // Linked user / staff / manager — strictly driven by Garage Admin's saved permission document
  if (memberPermDoc?.permissions) {
    return normalizePermissions(memberPermDoc.permissions);
  }
  return clonePermissions(VIEW_ONLY_PERMISSIONS);
}

/**
 * Checks whether a vehicle entry's status is allowed for this role/permission profile.
 * Default for Staff: ONLY Pending, In Repair, Ready (Delivered requires explicit opt-in).
 */
export function isEntryVisibleToRole(
  entry: VehicleEntry,
  perms: UserPermissions,
  isAdmin: boolean
): boolean {
  if (entry.isDeleted) return false;
  if (isAdmin) return true;
  const flags = getAccessFlags(perms);
  if (entry.status === 'Delivered' && !flags.canViewDeliveredVehicles) {
    return false;
  }
  return true;
}

export interface MaskedEntryResult {
  entry: VehicleEntry;
  showBill: boolean;
  showPaid: boolean;
  showDue: boolean;
  isDateRestricted: boolean;
}

/**
 * Single-gate financial masking helper applied across all lists, "Vehicles in Workshop" cards,
 * search results, and entry details so hidden amounts are omitted (not just dimmed) and excluded
 * from visible totals.
 */
export function maskEntryForRole(
  entry: VehicleEntry,
  perms: UserPermissions,
  options: { isAdmin?: boolean; serverToday?: string } = {}
): MaskedEntryResult {
  const isAdmin = Boolean(options.isAdmin);
  if (isAdmin) {
    return {
      entry,
      showBill: true,
      showPaid: true,
      showDue: true,
      isDateRestricted: false,
    };
  }
  const flags = getAccessFlags(perms);
  const today = options.serverToday || getServerTodayISO();
  const isDateRestricted = flags.financialDateScope === 'today' && entry.entryDate !== today;
  const showBill = !isDateRestricted && flags.canViewBillAmount;
  const showPaid = !isDateRestricted && flags.canViewPaidAmount;
  const showDue = !isDateRestricted && flags.canViewDueAmount;

  if (showBill && showPaid && showDue) {
    return { entry, showBill: true, showPaid: true, showDue: true, isDateRestricted: false };
  }

  // Strip hidden monetary values cleanly so components never leak or sum them
  const sanitized: VehicleEntry = {
    ...entry,
    ...(showBill
      ? {}
      : {
          billAmount: 0,
          partsTotal: 0,
          labourTotal: 0,
          otherCharges: 0,
          discount: 0,
          taxableAmount: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalGst: 0,
          lineItems: Array.isArray(entry.lineItems)
            ? entry.lineItems.map((it) => ({
                ...it,
                rate: 0,
                amount: 0,
              }))
            : [],
        }),
    ...(showPaid
      ? {}
      : {
          totalPaid: 0,
          advanceTotal: 0,
          finalPaidAmount: 0,
          advancePayments: [],
        }),
    ...(showDue
      ? {}
      : {
          dueAmount: 0,
        }),
  };

  return {
    entry: sanitized,
    showBill,
    showPaid,
    showDue,
    isDateRestricted,
  };
}

export function canAccessTab(
  tab: NavTab,
  perms: UserPermissions,
  isSuperAdmin: boolean,
  isRealGarageAdmin = false
): boolean {
  if (tab === 'superAdmin') return isSuperAdmin;
  if (tab === 'about' || tab === 'contact' || tab === 'userGuide' || tab === 'legal') return true;
  if (isSuperAdmin) return true;
  const flags = getAccessFlags(perms);
  switch (tab) {
    case 'dashboard':
      return perms.pages.dashboard;
    case 'entry':
      return perms.pages.entry && (perms.actions.entries.view || perms.actions.entries.create);
    case 'udhari':
      return perms.pages.udhari;
    case 'generalCustomers':
      return perms.pages.dashboard || perms.pages.udhari || perms.pages.search;
    case 'carBazar':
      return perms.pages.carBazar && perms.actions.carBazar.view;
    case 'search':
      return perms.pages.search;
    case 'reports':
      return perms.pages.reports && perms.actions.reports.viewReports;
    case 'parts':
      return perms.pages.parts && perms.actions.parts.view;
    case 'serviceReminders':
      return isRealGarageAdmin || perms.pages.dashboard || perms.pages.search;
    case 'phoneBook':
      return isRealGarageAdmin || flags.canViewPhoneBook;
    case 'backup':
      return isRealGarageAdmin || perms.pages.backup;
    case 'recycleBin':
      return isRealGarageAdmin || perms.pages.recycleBin;
    case 'settings':
      return isRealGarageAdmin || perms.pages.settings;
    default:
      return false;
  }
}

export function firstAllowedTab(
  perms: UserPermissions,
  isSuperAdmin: boolean,
  isRealGarageAdmin = false
): NavTab {
  const order: NavTab[] = [
    'dashboard',
    'entry',
    'search',
    'serviceReminders',
    'udhari',
    'generalCustomers',
    'carBazar',
    'parts',
    'phoneBook',
    'reports',
    'backup',
    'recycleBin',
    'settings',
    'about',
  ];
  return order.find((t) => canAccessTab(t, perms, isSuperAdmin, isRealGarageAdmin)) || 'about';
}

export function normalizeJoinCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .trim()
    .slice(0, 16);
}

/** Detects generated staff Join Code pattern (e.g. APN-YWQ2CG) to guard Admin Garage Name input. */
export function looksLikeJoinCode(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  return /^[A-Z0-9]{1,3}-[A-Z0-9]{6}$/i.test(trimmed);
}

export function generateJoinCode(garageName = 'GK'): string {
  const prefix = garageName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3) || 'GK';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const arr = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    for (let i = 0; i < 6; i++) {
      suffix += chars[arr[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `${prefix}-${suffix}`;
}
