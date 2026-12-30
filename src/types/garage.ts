export type Language = 'hi' | 'en';
export type ThemeMode = 'light' | 'dark';
export type CustomerType = 'General' | 'CarBazar';
export type PaymentMode = 'Cash' | 'UPI' | 'Bank' | 'Card' | 'Other';
export type VehicleStatus = 'Pending' | 'In Repair' | 'Ready' | 'Delivered';
export type PartCategory = 'Part' | 'Oil' | 'Labour' | 'Other';
export type BillType = 'Normal' | 'GST';
export type GstMode = 'CGST_SGST' | 'IGST';
export type UserRole = 'Admin' | 'Manager' | 'Employee';

export type NavTab =
  | 'dashboard'
  | 'entry'
  | 'udhari'
  | 'generalCustomers'
  | 'carBazar'
  | 'search'
  | 'reports'
  | 'parts'
  | 'serviceReminders'
  | 'phoneBook'
  | 'backup'
  | 'recycleBin'
  | 'settings'
  | 'userGuide'
  | 'legal'
  | 'about'
  | 'contact'
  | 'superAdmin';

export type LegalSectionTab = 'privacy' | 'terms' | 'dataSafety' | 'deleteAccount';
export type DeletionRequestScope = 'garage_and_account' | 'user_account_only';
export type DeletionRequestStatus = 'pending' | 'scheduled' | 'in_review' | 'completed' | 'rejected' | 'cancelled';

export interface AccountDeletionRequest {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  garageId: string;
  garageName: string;
  role: AccountRole;
  scope: DeletionRequestScope;
  reason: string;
  notes: string;
  status: DeletionRequestStatus;
  adminNote: string;
  reviewedByEmail: string;
  emailVerified: boolean;
  reauthVerified: boolean;
  phoneOtpVerified: boolean;
  verifiedPhone: string;
  confirmedAtMs: number;
  scheduledDeleteAtMs: number;
  cancelRequested: boolean;
  cancelRequestNote: string;
  dataPurged: boolean;
  dataPurgedAtMs: number;
  authDeletedBySelf: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export type AccountRole = 'admin' | 'user';
export type WorkspaceRole = 'admin' | 'manager' | 'staff';
export type FinancialDateScope = 'all' | 'today';
export type AccountStatus = 'pending' | 'active' | 'blocked' | 'rejected';
export type PermissionPreset = 'view_only' | 'data_entry' | 'manager' | 'custom';

export interface AccessFlags {
  canAddParts: boolean;
  canViewDeliveredVehicles: boolean;
  canViewBillAmount: boolean;
  canViewPaidAmount: boolean;
  canViewDueAmount: boolean;
  financialDateScope: FinancialDateScope;
  canPrintShareBill: boolean;
  canViewPhoneBook: boolean;
  canViewAuditLogs: boolean;
  canUnlockLocker?: boolean;
}

export interface PagePermissions {
  dashboard: boolean;
  entry: boolean;
  udhari: boolean;
  carBazar: boolean;
  search: boolean;
  reports: boolean;
  parts: boolean;
  backup: boolean;
  recycleBin: boolean;
  settings: boolean;
}

export interface ActionPermissions {
  entries: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
  };
  payments: {
    receivePayment: boolean;
    reversePayment: boolean;
  };
  carBazar: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
  };
  parts: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
  };
  reports: {
    viewReports: boolean;
    exportPdfExcel: boolean;
  };
  backup: {
    backupDrive: boolean;
    restoreDrive: boolean;
    deleteDriveFile: boolean;
  };
  recycleBin: {
    restore: boolean;
    permanentDelete: boolean;
  };
  settings: {
    manageGarageSettings: boolean;
  };
}

export interface UserPermissions {
  pages: PagePermissions;
  actions: ActionPermissions;
  access?: AccessFlags;
}

export interface AppAccount {
  uid: string;
  email: string;
  phone: string;
  displayName: string;
  garageId: string;
  garageName: string;
  joinCodeUsed?: string;
  role: AccountRole;
  status: AccountStatus;
  garageApproved?: boolean;
  createdAt: string;
  updatedAt: string;
  approvedBy: string;
  approvedAt: string;
  statusNote: string;
  photoDataUrl?: string;
  notifyServiceReminders?: boolean;
  notifyDuesAlerts?: boolean;
}

export interface GarageRecord {
  garageId: string;
  garageName: string;
  adminUid: string;
  adminEmail: string;
  joinCode: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GarageJoinCode {
  code: string;
  garageId: string;
  garageName: string;
  adminUid: string;
  isActive: boolean;
  usedByUid?: string;
  usedByEmail?: string;
  usedByName?: string;
  usedAt?: string;
  createdAt: string;
}

export type MemberAccessMode = 'follow_schedule' | 'force_on' | 'force_off';

export interface MemberScheduleOverride {
  mode: MemberAccessMode;
  /** Optional trusted epoch ms when Overtime (force_on) automatically ends; null/undefined = until Admin switches off */
  overtimeUntilMs?: number | null;
  note?: string;
}

export interface GarageAccessSchedule {
  masterEnabled: boolean;
  scheduleEnabled: boolean;
  startTime: string; // HH:mm (24h, e.g. '10:00')
  endTime: string; // HH:mm (24h, e.g. '20:00')
  weeklyOffDays: number[]; // 0 = Sun ... 6 = Sat
  holidays: string[]; // YYYY-MM-DD[]
  offMessage: string;
  timezone: string; // e.g. 'Asia/Kolkata'
  updatedByUid: string;
  updatedByEmail: string;
  updatedAt: string;
}

export type LockerLockType = 'pin' | 'fingerprint' | 'pin_and_fingerprint';
export type LockerAutoLockMode = 'manual' | 'on_leave' | 'timer';

export interface PaymentLockerConfig {
  enabled: boolean;
  lockType: LockerLockType;
  autoLockMode: LockerAutoLockMode;
  autoLockMinutes: number; // 1..120
  pinHash: string;
  pinSalt: string;
  pinLength: number; // 4..6
  pinResetAt: string;
  updatedByUid: string;
  updatedByEmail: string;
  updatedAt: string;
}

export interface MemberPermissionsDoc {
  memberUid: string;
  garageId: string;
  memberRole?: 'staff' | 'manager';
  preset: PermissionPreset;
  permissions: UserPermissions;
  scheduleOverride?: MemberScheduleOverride;
  updatedByUid: string;
  updatedByEmail: string;
  updatedAt: string;
}

export interface SuperAdminAuditLog {
  id: string;
  action: 'approve' | 'reject' | 'block' | 'reactivate' | 'note_update' | 'bootstrap';
  targetUid: string;
  targetEmail: string;
  targetName: string;
  targetGarageId: string;
  targetGarageName: string;
  actorUid: string;
  actorEmail: string;
  note: string;
  createdAt: string;
}

export interface GarageProfile {
  ownerUid: string;
  garageName: string;
  ownerName: string;
  email: string;
  phone: string;
  address: string;
  gstNumber: string;
  nextBillNumber: number;
  defaultGstRate?: number;
  invoicePrefix?: string;
  autoBackupEnabled: boolean;
  syncOnNewEntry?: boolean;
  adminPinHash?: string;
  adminPinSalt?: string;
  lastDriveBackupAt: string;
  driveFolderId: string;
  drivePhotosFolderId: string;
  language: Language;
  theme: ThemeMode;
  createdAt: string;
  updatedAt: string;
}

export interface StaffMember {
  id: string;
  ownerUid: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LineItem {
  id: string;
  barcode?: string;
  hsnSac?: string;
  description: string;
  category: PartCategory;
  qty: number;
  rate: number;
  amount: number;
  /** Internal staff attribution metadata (view-only, hidden from customer bills/exports) */
  addedByUid?: string;
  addedByName?: string;
  addedByRole?: string;
  addedAt?: string;
}

export interface PhotoAttachment {
  id: string;
  label: string;
  kind: 'vehicle' | 'bill';
  driveFileId?: string;
  driveViewUrl?: string;
  /** Compact base64 thumbnail strictly resized (~240px max) for offline preview */
  thumbDataUrl: string;
  originalSizeKB?: number;
  compressedSizeKB?: number;
  uploadedAt: string;
}

export interface AdvancePayment {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  paymentMode: PaymentMode;
  referenceNumber?: string;
  notes?: string;
  ledgerPaymentId?: string;
}

export interface VehicleEntry {
  id: string;
  ownerUid: string;
  entryDate: string; // YYYY-MM-DD
  year: number;
  registrationNumber: string;
  vehicleName: string;
  vehicleCompany: string;
  workDetails: string;
  customerType: CustomerType;
  carBazarId: string;
  carBazarName: string;
  ownerName: string;
  contactNumber: string;
  alternateContactNumber?: string;
  address: string;
  billNumber: number;
  billType?: BillType;
  customerGstin?: string;
  hsnSac?: string;
  gstMode?: GstMode;
  gstRate?: number;
  taxableAmount?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  totalGst?: number;
  meterReading: number;
  partsTotal: number;
  labourTotal: number;
  otherCharges?: number;
  discount: number;
  billAmount: number;
  totalPaid: number;
  dueAmount: number;
  paymentMode: PaymentMode;
  advancePayments?: AdvancePayment[];
  advanceTotal?: number;
  finalPaidAmount?: number;
  mechanicName: string;
  status: VehicleStatus;
  deliveryDate: string;
  remarks: string;
  lineItems: LineItem[];
  photos: PhotoAttachment[];
  createdByEmail?: string;
  updatedByEmail?: string;
  isDeleted: boolean;
  deletedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentTransaction {
  id: string;
  ownerUid: string;
  transactionId: string;
  entryId: string;
  billNumber: number;
  registrationNumber: string;
  vehicleName: string;
  customerType: CustomerType;
  carBazarId: string;
  carBazarName: string;
  ownerName: string;
  contactNumber: string;
  amount: number;
  paymentDate: string; // YYYY-MM-DD
  year: number;
  paymentMode: PaymentMode;
  referenceNumber?: string;
  receivedByEmail?: string;
  idempotencyKey?: string;
  notes: string;
  isReversed: boolean;
  reversedReason: string;
  createdAt: string;
  updatedAt: string;
}

export interface CarBazarAccount {
  id: string;
  ownerUid: string;
  name: string;
  ownerName: string;
  contactNumber: string;
  address: string;
  openingBalance: number;
  openingBalanceDate: string;
  notes: string;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EditChangeItem {
  field: string;
  from: string;
  to: string;
}

export interface EditHistory {
  id: string;
  ownerUid: string;
  entityType: 'entry' | 'payment' | 'carBazar' | 'part' | 'backup' | 'staff';
  entityId: string;
  billNumber: number;
  registrationNumber: string;
  action: 'create' | 'update' | 'delete' | 'restore' | 'reverse' | 'payment' | 'backup';
  summary: string;
  editedByEmail: string;
  changes: EditChangeItem[];
  createdAt: string;
}

export interface SparePartItem {
  id: string;
  ownerUid: string;
  barcode: string;
  name: string;
  category: PartCategory;
  rate: number;
  stockQty: number;
  company: string;
  createdAt: string;
  updatedAt: string;
}

export interface BackupRecord {
  id: string;
  ownerUid: string;
  fileName: string;
  driveFileId: string;
  backupType: 'manual' | 'auto' | 'export';
  yearScope: string;
  entryCount: number;
  paymentCount: number;
  carBazarCount: number;
  sizeBytes: number;
  backupDate: string;
  createdAt: string;
}

export interface CustomerSummary {
  key: string;
  ownerName: string;
  contactNumber: string;
  address: string;
  entries: VehicleEntry[];
  totalBilled: number;
  totalPaid: number;
  totalDue: number;
}

export type AvgInputUnit = 'day' | 'month';
export type AvgSource = 'manual' | 'blended' | 'observed';
export type ReminderDueReason = 'km' | 'time' | 'both' | 'snoozed';
export type ReminderStatus = 'active' | 'snoozed' | 'paused' | 'off';
export type ReminderLiveState = 'overdue' | 'due_soon' | 'upcoming' | 'paused' | 'off';
export type ReminderVisitPurpose = 'full_service' | 'other_work';

export interface ServiceReminder {
  id: string; // same as normalizedRegNo
  ownerUid: string;
  registrationNumber: string;
  normalizedRegNo: string;
  vehicleName: string;
  vehicleCompany: string;
  ownerName: string;
  contactNumber: string;
  alternateContactNumber: string;
  address: string;
  customerType: CustomerType;
  carBazarId: string;
  carBazarName: string;
  lastServiceDate: string; // YYYY-MM-DD
  lastServiceKm: number;
  lastServiceEntryId: string;
  latestOdometerKm: number;
  latestOdometerDate: string; // YYYY-MM-DD
  latestEntryId: string;
  intervalKm: number;
  intervalMonths: number;
  alertDaysBefore: number;
  avgInputUnit: AvgInputUnit;
  avgInputValue: number;
  avgKmPerDayManual: number;
  avgKmPerDayEffective: number;
  avgSource: AvgSource;
  nextDueKm: number;
  nextDueByKmDate: string; // YYYY-MM-DD or ''
  nextDueByTimeDate: string; // YYYY-MM-DD
  nextDueDate: string; // YYYY-MM-DD
  dueReason: ReminderDueReason;
  alertStartDate: string; // YYYY-MM-DD
  status: ReminderStatus;
  snoozedUntilDate: string; // YYYY-MM-DD or ''
  snoozeNote: string;
  inactiveReason: string;
  inactiveAt: string; // ISO timestamp or ''
  lastReminderSentAt: string; // ISO timestamp or ''
  lastReminderCount: number;
  serviceCycleCount: number;
  serviceNotes: string;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

export interface EntryVehiclePrefill {
  customerType: CustomerType;
  carBazarId?: string;
  ownerName?: string;
  contactNumber?: string;
  alternateContactNumber?: string;
  address?: string;
  registrationNumber?: string;
  vehicleName?: string;
  vehicleCompany?: string;
  meterReading?: number;
}

// ---------------------------------------------------------------------------
// Trial, Subscription, Gated Manual QR Payment & Immutable Audit Log Types
// ---------------------------------------------------------------------------

export type SubscriptionStatus =
  | 'TRIAL_ACTIVE'
  | 'ACTIVE_PAID'
  | 'EXPIRED'
  | 'SUSPENDED';

export type ReceiptStatus =
  | 'none'
  | 'under_verification'
  | 'approved'
  | 'rejected';

export interface SubscriptionPlan {
  id: string;
  name: string;
  nameHi: string;
  durationDays: number;
  priceInr: number;
  description?: string;
}

export interface PlatformConfig {
  defaultTrialDays: number;
  defaultQrWindowMinutes: number;
  plans: SubscriptionPlan[];
  supportName?: string;
  supportEmail: string;
  supportPhone: string;
  supportWhatsapp?: string;
  allowExpiredExport: boolean;
  updatedAt?: unknown;
  updatedByUid?: string;
}

export interface QrAccessState {
  enabled: boolean;
  requestId: string;
  requestedPlan: string;
  requestedAmount: number;
  expiresAtMs: number | null;
  expiresAt?: unknown;
  sessionCode: string;
  updatedAt?: unknown;
}

export interface BillingAccount {
  adminUid: string;
  adminId: string; // e.g. GK-ADM-000142 (immutable)
  garageName: string;
  ownerName: string;
  email: string;
  phone: string;
  subscriptionStatus: SubscriptionStatus;
  planName: string;
  trialDaysGranted: number;
  trialStartAt?: unknown;
  trialEndsAt?: unknown;
  trialStartMs?: number;
  trialEndsMs?: number;
  paidEndsAt?: unknown;
  paidEndsMs?: number | null;
  onboardingChoice: '' | 'trial' | 'pay_now';
  lastTrustedServerTime?: unknown;
  maxSeenServerTime?: unknown;
  maxSeenServerMs?: number;
  clockSkewDetected: boolean;
  clockSkewMs: number;
  latestReceiptStatus: ReceiptStatus;
  latestReceiptId: string;
  latestReceiptNote: string;
  qrAccess: QrAccessState;
  updatedAt?: unknown;
}

export interface PaymentQrVaultDoc {
  qrImageDataUrl: string;
  payeeLabel: string;
  updatedAt?: unknown;
  updatedByUid?: string;
}

export interface PaymentRequestDoc {
  id: string;
  adminUid: string;
  adminId: string;
  garageName: string;
  ownerName: string;
  phone: string;
  email: string;
  planId: string;
  planName: string;
  amount: number;
  durationDays: number;
  status: 'pending' | 'qr_unlocked' | 'receipt_submitted' | 'approved' | 'rejected' | 'cancelled';
  createdAt?: unknown;
  createdAtMs: number;
}

export interface PaymentReceiptDoc {
  id: string;
  adminUid: string;
  adminId: string;
  garageName: string;
  ownerName: string;
  requestId: string;
  planName: string;
  durationDays: number;
  amountPaid: number;
  utrRef: string;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
  fileDataUrl: string;
  status: 'under_verification' | 'approved' | 'rejected';
  reviewerNote: string;
  reviewedByUid?: string;
  reviewedAt?: unknown;
  deviceMeta: {
    userAgent: string;
    platform: string;
    ipHashOrSessionId: string;
  };
  createdAt?: unknown;
  createdAtMs: number;
}

export type AuditActionType =
  | 'TRIAL_STARTED'
  | 'DEFAULT_TRIAL_UPDATED'
  | 'TRIAL_EXTENDED_OR_REDUCED'
  | 'CLOCK_TAMPER_DETECTED'
  | 'QR_REQUESTED'
  | 'QR_UNLOCKED'
  | 'QR_EXPIRED_OR_REVOKED'
  | 'RECEIPT_SUBMITTED'
  | 'PAYMENT_APPROVED_ACTIVATED'
  | 'PAYMENT_REJECTED'
  | 'ACCOUNT_SUSPENDED_OR_REACTIVATED';

export type AuditActorRole = 'SUPER_ADMIN' | 'ADMIN' | 'SYSTEM';

export interface AuditLogEntry {
  logId: string;
  timestamp?: unknown;
  timestampMs?: number;
  actorUid: string;
  actorRole: AuditActorRole;
  targetAdminUid: string;
  targetAdminId: string;
  garageName: string;
  actionType: AuditActionType;
  details: Record<string, unknown>;
  deviceMeta: {
    userAgent: string;
    platform: string;
    ipHashOrSessionId: string;
  };
}

