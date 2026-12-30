import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BellRing,
  BookOpen,
  Building2,
  CloudUpload,
  Contact,
  FilePlus2,
  FileText,
  Globe,
  Info,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  PhoneCall,
  Save,
  ScanBarcode,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  getDriveAccessToken,
  reloadCurrentUser,
  subscribeToAuth,
  signOutUser,
  testConnection,
  resendVerificationEmail,
  saveLastEmailHint,
} from './lib/firebase';
import {
  ensureGarageProfile,
  fetchCollectionPage,
  fetchDashboardAggregates,
  fetchEntryEditHistory,
  fetchMoreEntries,
  fetchMorePayments,
  generatePinSalt,
  hashPin,
  mergeEntriesById,
  mergePaymentsById,
  saveBackupMetadata,
  subscribeActiveWorkshopEntries,
  subscribeCarBazarEntries,
  subscribeCarBazarPayments,
  subscribeCollection,
  subscribeProfile,
  subscribeUnpaidEntries,
  subscribeYearEntriesPaged,
  subscribeYearPaymentsPaged,
  updateGarageProfile,
  verifyAdminPin,
  type DashboardServerAggregates,
} from './lib/garageStore';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { getGarageDriveFolders, uploadBlobToDrive } from './lib/driveService';
import { getStrings, todayISO } from './lib/i18n';
import {
  ensureRootHistoryGuard,
  getHistoryDepth,
  pushRealHistoryGuard,
  runTopBackHandler,
  syncHistoryDepthFromState,
} from './lib/backStack';
import {
  getOverlayClass,
  loadSavedThemeOverlay,
  loadSavedThemeWallpaper,
  saveThemeWallpaper,
  type ThemeOverlayLevel,
} from './lib/themeWallpaper';
import {
  ensureGarageRecordAndJoinCode,
  ensureSuperAdminBootstrap,
  fetchAdminAccountCounts,
  fetchMoreAccounts,
  registerAdminAccount,
  registerStaffAccountByJoinCode,
  resubmitRejectedAdminAccount,
  rotateGarageJoinCode,
  subscribeAllAccounts,
  subscribeAllGarageMemberPermissions,
  subscribeGarageMembers,
  subscribeGarageRecord,
  subscribeJoinCodeDoc,
  subscribeMemberPermissions,
  subscribeMyAccount,
  subscribeSuperAdminAuditLogs,
} from './lib/accountStore';
import {
  canAccessTab,
  firstAllowedTab,
  getAccessFlags,
  getServerTodayISO,
  isEntryVisibleToRole,
  isSuperAdminUser,
  resolveEffectivePermissions,
  resolveWorkspaceRole,
  syncServerClock,
} from './lib/permissions';
import type {
  AccountDeletionRequest,
  AccountRole,
  AppAccount,
  BackupRecord,
  CarBazarAccount,
  CustomerType,
  EditHistory,
  EntryVehiclePrefill,
  GarageAccessSchedule,
  GarageProfile,
  GarageRecord,
  Language,
  LegalSectionTab,
  MemberPermissionsDoc,
  NavTab,
  PaymentLockerConfig,
  PaymentTransaction,
  ServiceReminder,
  SparePartItem,
  AuditLogEntry,
  BillingAccount,
  PaymentReceiptDoc,
  PaymentRequestDoc,
  PlatformConfig,
  StaffMember,
  SuperAdminAuditLog,
  ThemeMode,
  UserRole,
  VehicleEntry,
} from './types/garage';
import {
  DEFAULT_PLATFORM_CONFIG,
  ensureBillingAccountForAdmin,
  fetchBillingAccountsForUids,
  fetchMorePaymentReceipts,
  fetchMorePaymentRequests,
  fetchSuperAdminBillingCounts,
  recordClockHealthCheck,
  recordOnboardingChoice,
  subscribeAllBillingAccounts,
  subscribeAllPaymentReceipts,
  subscribeAllPaymentRequests,
  subscribeBillingAccount,
  subscribeImmutableAuditLogs,
  subscribeMyPaymentReceipts,
  subscribeMyPaymentRequests,
  subscribePlatformConfig,
} from './lib/billingStore';
import { fetchTrustedServerTime, getCurrentTrustedMs } from './lib/serverClock';
import {
  DEFAULT_ACCESS_SCHEDULE,
  evaluateStaffAccess,
  subscribeAccessSchedule,
} from './lib/accessControl';
import {
  DEFAULT_PAYMENT_LOCKER,
  savePaymentLockerConfig,
  subscribePaymentLocker,
} from './lib/paymentLocker';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen, type AuthIntentPayload } from './components/AuthScreen';
import { AccountOnboardingScreen, AccountStatusGateScreen } from './components/AccountGateScreen';
import { SuperAdminPanel } from './components/SuperAdminPanel';
import { DashboardView } from './components/DashboardView';
import { EntryView } from './components/EntryView';
import { EntryDetailModal } from './components/EntryDetailModal';
import { UdhariView } from './components/UdhariView';
import { GeneralCustomersView } from './components/GeneralCustomersView';
import { CarBazarView } from './components/CarBazarView';
import { SearchView } from './components/SearchView';
import { ReportsView } from './components/ReportsView';
import { PartsView } from './components/PartsView';
import { ServiceReminderView } from './components/ServiceReminderView';
import { PhoneBookView } from './components/PhoneBookView';
import { BackupView } from './components/BackupView';
import { RecycleBinView } from './components/RecycleBinView';
import { SettingsView, type SettingsSubPage } from './components/SettingsView';
import { UserGuideView } from './components/UserGuideView';
import { LegalCenterView } from './components/LegalCenterView';
import { DeletionPendingGate } from './components/DeletionPendingGate';
import { getLegalTabParam, parseLegalTabParam } from './lib/legalData';
import {
  isDeletionLockActive,
  subscribeAllDeletionRequests,
  subscribeMyDeletionRequests,
} from './lib/deletionRequests';
import { AboutUsView } from './components/AboutUsView';
import { ContactUsView } from './components/ContactUsView';
import { OpenTrashIcon } from './components/OpenTrashIcon';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ScreenGuard } from './components/ScreenGuard';
import { StaffWorkspace } from './components/StaffWorkspace';
import { StaffAccessOffScreen } from './components/StaffAccessOffScreen';
import { AccessRestrictedView } from './components/AccessRestrictedView';
import { TrialOnboardingScreen } from './components/TrialOnboardingScreen';
import { PaymentQrModal } from './components/PaymentQrModal';
import { PaymentLockerModal } from './components/PaymentLockerModal';
import { TrialExpiredGate } from './components/TrialExpiredGate';
import { BillingStatusBanner } from './components/BillingStatusBanner';
import {
  NavDashboardIcon,
  NavEntryIcon,
  NavMenuIcon,
  NavReportsIcon,
  NavSearchIcon,
} from './components/MobileNavIcons';

const EMBLEM_IMG = '/pwa-192x192.png';
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 5 * 60 * 1000;

interface PinLockState {
  failedAttempts: number;
  lockedUntil: number;
}

const getPinLockKey = (scopeUid: string) => `gk_pin_lock_${scopeUid || 'default'}`;

function readPinLockState(scopeUid: string): PinLockState {
  try {
    const raw = localStorage.getItem(getPinLockKey(scopeUid));
    if (!raw) return { failedAttempts: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<PinLockState>;
    return {
      failedAttempts: Number(parsed.failedAttempts) || 0,
      lockedUntil: Number(parsed.lockedUntil) || 0,
    };
  } catch {
    return { failedAttempts: 0, lockedUntil: 0 };
  }
}

function writePinLockState(scopeUid: string, state: PinLockState): void {
  try {
    localStorage.setItem(getPinLockKey(scopeUid), JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

function clearPinLockState(scopeUid: string): void {
  try {
    localStorage.removeItem(getPinLockKey(scopeUid));
  } catch {
    // Ignore storage errors
  }
}

function formatLockCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function MainApp() {
  const [lang, setLang] = useState<Language>(() => (localStorage.getItem('gk_lang') === 'en' ? 'en' : 'hi'));
  const [theme, setTheme] = useState<ThemeMode>(() => (localStorage.getItem('gk_theme') === 'dark' ? 'dark' : 'light'));
  const [themeWallpaper, setThemeWallpaper] = useState<string>(() => loadSavedThemeWallpaper());
  const [themeOverlay, setThemeOverlay] = useState<ThemeOverlayLevel>(() => loadSavedThemeOverlay());
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authHoldRedirect, setAuthHoldRedirect] = useState(false);
  const [account, setAccount] = useState<AppAccount | null>(null);
  const [accountReady, setAccountReady] = useState(false);
  const [accountSynced, setAccountSynced] = useState(false);
  const accountSyncedUidRef = useRef<string | null>(null);
  const [accountError, setAccountError] = useState('');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [authRoleMismatchMsg, setAuthRoleMismatchMsg] = useState('');
  const [autoRegistering, setAutoRegistering] = useState(false);
  const [onboardingDefaults, setOnboardingDefaults] = useState<{
    role?: AccountRole;
    garageName?: string;
    joinCode?: string;
    displayName?: string;
  } | null>(null);
  const [onboardingError, setOnboardingError] = useState('');
  const [garageRecord, setGarageRecord] = useState<GarageRecord | null>(null);
  const [garageMembers, setGarageMembers] = useState<AppAccount[]>([]);
  const [memberPermDoc, setMemberPermDoc] = useState<MemberPermissionsDoc | null>(null);
  const [memberPermLoaded, setMemberPermLoaded] = useState(false);
  const [accessSchedule, setAccessSchedule] = useState<GarageAccessSchedule>(DEFAULT_ACCESS_SCHEDULE);
  const [scheduleLoaded, setScheduleLoaded] = useState(false);
  const [paymentLocker, setPaymentLocker] = useState<PaymentLockerConfig>(DEFAULT_PAYMENT_LOCKER);
  const [lockerUnlocked, setLockerUnlocked] = useState(false);
  const [lockerModalOpen, setLockerModalOpen] = useState(false);
  const prevLockerEnabledRef = useRef<boolean>(false);
  const prevLockerPinResetRef = useRef<string>('');
  const [serverToday, setServerToday] = useState<string>(() => todayISO());
  const [memberPermsMap, setMemberPermsMap] = useState<Record<string, MemberPermissionsDoc>>({});
  const [allAccounts, setAllAccounts] = useState<AppAccount[]>([]);
  const [superAdminLogs, setSuperAdminLogs] = useState<SuperAdminAuditLog[]>([]);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [billingAccount, setBillingAccount] = useState<BillingAccount | null>(null);
  const [billingLoaded, setBillingLoaded] = useState(false);
  const [myPaymentRequests, setMyPaymentRequests] = useState<PaymentRequestDoc[]>([]);
  const [myPaymentReceipts, setMyPaymentReceipts] = useState<PaymentReceiptDoc[]>([]);
  const [allBillingMap, setAllBillingMap] = useState<Record<string, BillingAccount>>({});
  const [allPaymentRequests, setAllPaymentRequests] = useState<PaymentRequestDoc[]>([]);
  const [allPaymentReceipts, setAllPaymentReceipts] = useState<PaymentReceiptDoc[]>([]);
  const [immutableAuditLogs, setImmutableAuditLogs] = useState<AuditLogEntry[]>([]);
  const [allDeletionRequests, setAllDeletionRequests] = useState<AccountDeletionRequest[]>([]);
  const [myDeletionRequests, setMyDeletionRequests] = useState<AccountDeletionRequest[]>([]);
  const [publicLegalTab, setPublicLegalTab] = useState<LegalSectionTab | null>(() => {
    try {
      return parseLegalTabParam(new URLSearchParams(window.location.search).get('legal'));
    } catch {
      return null;
    }
  });
  const [publicLegalOrigin, setPublicLegalOrigin] = useState<'login' | 'register' | 'reset' | null>(null);
  const [legalSectionTab, setLegalSectionTab] = useState<LegalSectionTab>('privacy');
  const [serverNowMs, setServerNowMs] = useState<number>(() => Date.now());
  const [clockSkewDetected, setClockSkewDetected] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  const [profile, setProfile] = useState<GarageProfile | null>(null);
  const [tab, setTab] = useState<NavTab>('dashboard');
  const [settingsSubPage, setSettingsSubPage] = useState<SettingsSubPage | null>(null);
  const [, setAuthRefreshTick] = useState(0);
  const [selectedYear, setSelectedYear] = useState<number | 'all'>(new Date().getFullYear());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [entries, setEntries] = useState<VehicleEntry[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [carBazars, setCarBazars] = useState<CarBazarAccount[]>([]);
  const [editHistory, setEditHistory] = useState<EditHistory[]>([]);
  const [parts, setParts] = useState<SparePartItem[]>([]);
  const [serviceReminders, setServiceReminders] = useState<ServiceReminder[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);

  // Pagination & server aggregate state (unlimited data access without missing totals)
  const [hasMoreEntries, setHasMoreEntries] = useState(false);
  const [loadingMoreEntries, setLoadingMoreEntries] = useState(false);
  const [hasMorePayments, setHasMorePayments] = useState(false);
  const [loadingMorePayments, setLoadingMorePayments] = useState(false);
  const [hasMoreBackups, setHasMoreBackups] = useState(false);
  const [loadingMoreBackups, setLoadingMoreBackups] = useState(false);
  const [dashboardAggregates, setDashboardAggregates] = useState<DashboardServerAggregates | null>(null);

  const [hasMoreAccounts, setHasMoreAccounts] = useState(false);
  const [loadingMoreAccounts, setLoadingMoreAccounts] = useState(false);
  const [hasMoreRequests, setHasMoreRequests] = useState(false);
  const [loadingMoreRequests, setLoadingMoreRequests] = useState(false);
  const [hasMoreReceipts, setHasMoreReceipts] = useState(false);
  const [loadingMoreReceipts, setLoadingMoreReceipts] = useState(false);
  const [superAdminServerCounts, setSuperAdminServerCounts] = useState<{
    totalAdmins?: number;
    pendingAdmins?: number;
    activeAdmins?: number;
    qrPendingCount?: number;
    receiptPendingCount?: number;
  } | null>(null);

  const entriesCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const olderEntriesRef = useRef<VehicleEntry[]>([]);
  const paymentsCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const olderPaymentsRef = useRef<PaymentTransaction[]>([]);
  const backupsCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const accountsCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const extraAccountsRef = useRef<AppAccount[]>([]);
  const requestsCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const extraRequestsRef = useRef<PaymentRequestDoc[]>([]);
  const receiptsCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const extraReceiptsRef = useRef<PaymentReceiptDoc[]>([]);

  const [activeRole, setActiveRole] = useState<UserRole>('Admin');
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [unlockPin, setUnlockPin] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [pinLockedUntil, setPinLockedUntil] = useState(0);
  const [pinNowTick, setPinNowTick] = useState(() => Date.now());

  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [openNewEntryForm, setOpenNewEntryForm] = useState(false);
  const [editTarget, setEditTarget] = useState<VehicleEntry | null>(null);
  const [entryPrefill, setEntryPrefill] = useState<EntryVehiclePrefill | null>(null);
  const [toast, setToast] = useState<string>('');
  const [entryDirty, setEntryDirty] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [unsavedConfirmOpen, setUnsavedConfirmOpen] = useState(false);
  const [unsavedSaving, setUnsavedSaving] = useState(false);

  const pendingDefaultsRef = useRef<AuthIntentPayload | undefined>(undefined);
  const intentHandledUidRef = useRef<string | null>(null);
  const bootstrapAttemptedRef = useRef<string | null>(null);
  const billingInitAttemptedRef = useRef<string | null>(null);
  const newSignupAdminUidRef = useRef<string | null>(null);
  const clockLogSentRef = useRef<string>('');
  const autoRotatedCodesRef = useRef<Set<string>>(new Set());
  const keepMismatchMsgRef = useRef<boolean>(false);
  const autoBackupAttemptedRef = useRef<string>('');
  const syncThrottleRef = useRef<number>(0);
  const navHistoryRef = useRef<
    { tab: NavTab; settingsSubPage: SettingsSubPage | null; reopenMenu?: boolean }[]
  >([]);
  const allowExitRef = useRef(false);
  const pendingNavActionRef = useRef<(() => void) | null>(null);
  const entrySaveRef = useRef<(() => Promise<boolean>) | null>(null);
  const legalHistoryPushedRef = useRef(false);
  const stateRef = useRef({
    tab: 'dashboard' as NavTab,
    settingsSubPage: null as SettingsSubPage | null,
    entryDirty: false,
    exitConfirmOpen: false,
    unsavedConfirmOpen: false,
    pinModalOpen: false,
    selectedEntryId: null as string | null,
    mobileMenuOpen: false,
    publicLegalTab: null as LegalSectionTab | null,
  });

  stateRef.current = {
    tab,
    settingsSubPage,
    entryDirty,
    exitConfirmOpen,
    unsavedConfirmOpen,
    pinModalOpen,
    selectedEntryId,
    mobileMenuOpen,
    publicLegalTab,
  };

  const t = getStrings(lang);

  useEffect(() => {
    if (!user?.uid) return;
    localStorage.setItem(`gk_operator_role_${user.uid}`, activeRole);
  }, [activeRole, user?.uid]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('gk_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('gk_lang', lang);
  }, [lang]);

  // Live countdown timer for Admin PIN brute-force lockout
  useEffect(() => {
    if (!pinModalOpen || pinLockedUntil <= Date.now()) return;
    setPinNowTick(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setPinNowTick(now);
      if (now >= pinLockedUntil) {
        setPinLockedUntil(0);
        setUnlockError('');
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [pinModalOpen, pinLockedUntil]);

  useEffect(() => {
    testConnection();
    syncServerClock()
      .then((d) => setServerToday(d))
      .catch(() => setServerToday(getServerTodayISO()));
    return subscribeToAuth((u) => {
      setUser(u);
      setAuthReady(true);
      if (u?.email) {
        saveLastEmailHint(u.email);
      }
      if (u?.uid) {
        const savedForUser = localStorage.getItem(`gk_operator_role_${u.uid}`);
        setActiveRole(savedForUser === 'Manager' || savedForUser === 'Employee' ? savedForUser : 'Admin');
      } else {
        setActiveRole('Admin');
      }
      if (!u) {
        setAuthHoldRedirect(false);
        setAccount(null);
        setAccountReady(false);
        setAccountSynced(false);
        accountSyncedUidRef.current = null;
        setAccountError('');
        setRefreshingStatus(false);
        setAutoRegistering(false);
        setOnboardingDefaults(null);
        setOnboardingError('');
        setGarageRecord(null);
        setGarageMembers([]);
        setMemberPermDoc(null);
        setMemberPermLoaded(false);
        setMemberPermsMap({});
        setAllAccounts([]);
        setSuperAdminLogs([]);
        setProfile(null);
        setEntries([]);
        setPayments([]);
        setCarBazars([]);
        setEditHistory([]);
        setParts([]);
        setServiceReminders([]);
        setBackups([]);
        setStaff([]);
        intentHandledUidRef.current = null;
        bootstrapAttemptedRef.current = null;
        autoRotatedCodesRef.current.clear();
        if (!keepMismatchMsgRef.current) {
          setAuthRoleMismatchMsg('');
        }
        keepMismatchMsgRef.current = false;
        navHistoryRef.current = [];
        setSettingsSubPage(null);
        setTab('dashboard');
      }
    });
  }, []);

  // Subscribe to the signed-in user's own appAccounts/{uid} registry doc BEFORE loading garage data
  useEffect(() => {
    if (!user) return;
    let first = true;
    const uid = user.uid;
    if (accountSyncedUidRef.current !== uid) {
      setAccountSynced(false);
    }
    return subscribeMyAccount(uid, (acc, loading, err, hasPendingWrites = false) => {
      if (err) {
        accountSyncedUidRef.current = null;
        setAccount(null);
        setAccountReady(true);
        setAccountSynced(false);
        setAccountError(err);
        if (first) {
          first = false;
          setRefreshingStatus(false);
        }
        return;
      }

      if (!acc) {
        // Doc does not exist yet (new onboarding needed) unless a local write is still settling
        accountSyncedUidRef.current = null;
        if (!hasPendingWrites) {
          setAccount(null);
          setAccountReady(true);
          setAccountSynced(true);
          setAccountError('');
        } else {
          setAccountReady(false);
          setAccountSynced(false);
        }
        if (first) {
          first = false;
          setRefreshingStatus(false);
        }
        return;
      }

      if (hasPendingWrites && accountSyncedUidRef.current !== uid) {
        // Hold garage listeners/writes until server confirms initial appAccounts/{uid} creation
        setAccount(acc);
        setAccountReady(false);
        setAccountSynced(false);
        setAccountError('');
        return;
      }

      if (!hasPendingWrites) {
        accountSyncedUidRef.current = uid;
        setAccountSynced(true);
      }
      setAccount(acc);
      setAccountReady(!loading);
      setAccountError('');
      if (first) {
        first = false;
        setRefreshingStatus(false);
      }
    });
  }, [user, refreshNonce]);

  const isSuperAdmin = isSuperAdminUser(user);
  const isAccountConfirmed = isSuperAdmin || (accountSynced && !autoRegistering);
  const isAccountApproved =
    !!user &&
    (isSuperAdmin ||
      (isAccountConfirmed &&
        !!account &&
        account.status === 'active' &&
        (account.role === 'admin' || account.garageApproved === true)));
  const isRealGarageAdmin =
    !!user &&
    (isSuperAdmin ||
      (isAccountConfirmed &&
        !!account &&
        account.role === 'admin' &&
        account.status === 'active'));
  const activeGarageId = isAccountApproved && user ? (isSuperAdmin ? user.uid : account!.garageId) : '';
  const isStaffScreenProtected =
    isAccountApproved && account?.role === 'user' && !isRealGarageAdmin && !isSuperAdmin;

  // Explicitly ensure screenshot protection is cleared for Admin, Super Admin, and signed-out sessions
  useEffect(() => {
    if (isStaffScreenProtected) return;
    document.body.classList.remove('gk-user-protected');
    try {
      window.AndroidBridge?.setSecureFlag?.(false);
    } catch {
      // Ignore bridge errors on standard browsers
    }
    try {
      window.GKApp?.setSecureFlag?.(false);
    } catch {
      // Ignore bridge errors on standard browsers
    }
  }, [isStaffScreenProtected]);

  // Auto-bootstrap verified Super Admin + handle Email registration intent & Login role-mode mismatch
  useEffect(() => {
    if (!user || !accountReady || authHoldRedirect) return;

    // 1. Always guarantee Super Admin owner account exists and stays active
    if (isSuperAdmin) {
      if (
        bootstrapAttemptedRef.current !== user.uid &&
        (!account || account.status !== 'active' || account.role !== 'admin' || account.garageId !== user.uid)
      ) {
        bootstrapAttemptedRef.current = user.uid;
        ensureSuperAdminBootstrap(user, profile?.garageName).catch(() => {
          bootstrapAttemptedRef.current = null;
        });
      }
      return;
    }

    const intent = pendingDefaultsRef.current;

    // 2. New account created via Email/Password register form -> create pending appAccount automatically
    if (!account && intent?.registerRole && intentHandledUidRef.current !== user.uid) {
      intentHandledUidRef.current = user.uid;
      pendingDefaultsRef.current = undefined;
      setAutoRegistering(true);
      const task =
        intent.registerRole === 'admin'
          ? (() => {
              newSignupAdminUidRef.current = user.uid;
              return registerAdminAccount(user, {
                garageName: intent.garageName || 'New Garage',
                displayName: intent.ownerName || user.displayName || '',
              });
            })()
          : registerStaffAccountByJoinCode(user, {
              joinCode: intent.joinCode || '',
              displayName: intent.ownerName || user.displayName || '',
            });
      task
        .then((created) => {
          // batch.commit() has resolved on the Firestore server; safe to unlock garage listeners now
          accountSyncedUidRef.current = user.uid;
          setAccountSynced(true);
          setAccountReady(true);
          setAccount(created);
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : '';
          if (msg === 'JOIN_CODE_ALREADY_USED') {
            setOnboardingError(
              lang === 'hi'
                ? 'यह Join Code पहले ही उपयोग हो चुका है। कृपया अपने गैराज Admin से नया Join Code मांगें।'
                : 'This Join Code has already been used. Please ask your Garage Admin for a new Join Code.'
            );
          } else if (msg === 'INVALID_JOIN_CODE') {
            setOnboardingError(
              lang === 'hi'
                ? 'यह Join Code गलत या बंद है। कृपया अपने गैराज Admin से नया Join Code मांगें।'
                : 'Invalid or inactive Join Code. Please request a new code from your Garage Admin.'
            );
          } else {
            setOnboardingError('');
          }
          setOnboardingDefaults({
            role: intent.registerRole,
            garageName: intent.garageName,
            joinCode: intent.joinCode,
            displayName: intent.ownerName,
          });
        })
        .finally(() => {
          setAutoRegistering(false);
        });
      return;
    }

    // 2b. Previously rejected Admin re-submitted the Create Account form with same email/password
    if (
      account &&
      account.status === 'rejected' &&
      account.role === 'admin' &&
      intent?.resubmitRejected &&
      intentHandledUidRef.current !== user.uid
    ) {
      intentHandledUidRef.current = user.uid;
      pendingDefaultsRef.current = undefined;
      setAutoRegistering(true);
      resubmitRejectedAdminAccount(account, {
        garageName: intent.garageName || account.garageName || 'New Garage',
        displayName: intent.ownerName || account.displayName || user.displayName || '',
      })
        .then((updated) => {
          accountSyncedUidRef.current = user.uid;
          setAccountSynced(true);
          setAccount(updated);
        })
        .catch(() => undefined)
        .finally(() => setAutoRegistering(false));
      return;
    }

    // 3. Existing account signed in with explicit Admin/User mode toggle -> reject mismatch safely
    if (account && intent?.loginMode && intentHandledUidRef.current !== user.uid) {
      intentHandledUidRef.current = user.uid;
      pendingDefaultsRef.current = undefined;
      if (intent.loginMode === 'admin' && account.role === 'user') {
        keepMismatchMsgRef.current = true;
        setAuthRoleMismatchMsg(
          lang === 'hi'
            ? 'यह अकाउंट Staff (User) के रूप में रजिस्टर्ड है। कृपया "User Login" विकल्प चुनकर लॉगिन करें।'
            : 'This account is registered as a Staff User. Please select "User Login" mode to sign in.'
        );
        signOutUser();
        return;
      }
      if (intent.loginMode === 'user' && account.role === 'admin') {
        keepMismatchMsgRef.current = true;
        setAuthRoleMismatchMsg(
          lang === 'hi'
            ? 'यह अकाउंट Garage Admin के रूप में रजिस्टर्ड है। कृपया "Admin Login" विकल्प चुनकर लॉगिन करें।'
            : 'This account is registered as a Garage Admin. Please select "Admin Login" mode to sign in.'
        );
        signOutUser();
      }
    }
  }, [user, accountReady, authHoldRedirect, isSuperAdmin, account, profile?.garageName, lang]);

  // Android Hardware/Gesture Back Button handling with History API + Exit Confirmation
  useEffect(() => {
    if (!user || authHoldRedirect) return;
    ensureRootHistoryGuard();

    const handlePopState = (ev: PopStateEvent) => {
      if (allowExitRef.current) return;
      const cur = stateRef.current;

      syncHistoryDepthFromState(ev.state);
      // Only re-arm the root guard if the user popped below depth 1;
      // during normal nested Back presses, do NOT push inside popstate.
      if (!ev.state || !(ev.state as { gkGuard?: boolean }).gkGuard) {
        ensureRootHistoryGuard();
      }

      // 0. If standalone Legal overlay is open while logged in, close it first
      if (cur.publicLegalTab) {
        legalHistoryPushedRef.current = false;
        setPublicLegalTab(null);
        setPublicLegalOrigin(null);
        return;
      }

      // 1. Close registered component modals/overlays (LIFO) first
      if (runTopBackHandler()) {
        return;
      }

      // 1b. Close App-level overlays/dialogs/drawers
      if (cur.exitConfirmOpen) {
        setExitConfirmOpen(false);
        return;
      }
      if (cur.unsavedConfirmOpen) {
        setUnsavedConfirmOpen(false);
        pendingNavActionRef.current = null;
        return;
      }
      if (cur.pinModalOpen) {
        setPinModalOpen(false);
        return;
      }
      if (cur.selectedEntryId) {
        setSelectedEntryId(null);
        return;
      }
      if (cur.mobileMenuOpen) {
        setMobileMenuOpen(false);
        return;
      }

      // 2a. If inside a Settings sub-page, return to main Settings menu first
      if (cur.tab === 'settings' && cur.settingsSubPage !== null) {
        setSettingsSubPage(null);
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        return;
      }

      // 2b. If on any non-dashboard page, go back to exact previous page + sub-page + Menu state (or dashboard)
      if (cur.tab !== 'dashboard') {
        const goBack = () => {
          const stack = navHistoryRef.current;
          let prev = stack.pop();
          while (
            prev &&
            prev.tab === cur.tab &&
            (cur.tab !== 'settings' || prev.settingsSubPage === cur.settingsSubPage)
          ) {
            prev = stack.pop();
          }
          const targetTab: NavTab = prev ? prev.tab : 'dashboard';
          const targetSubPage: SettingsSubPage | null =
            prev && prev.tab === 'settings' ? prev.settingsSubPage : null;
          const shouldReopenMenu = Boolean(prev?.reopenMenu);
          setOpenNewEntryForm(false);
          setEditTarget(null);
          setEntryDirty(false);
          setSettingsSubPage(targetSubPage);
          setTab(targetTab);
          setMobileMenuOpen(shouldReopenMenu);
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        };
        if (cur.tab === 'entry' && cur.entryDirty) {
          pendingNavActionRef.current = goBack;
          setUnsavedConfirmOpen(true);
          return;
        }
        goBack();
        return;
      }

      // 3. On Dashboard with no overlays open -> ask confirmation before exiting
      setExitConfirmOpen(true);
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [user, authHoldRedirect]);

  // Mobile hardware / browser Back button support for standalone Legal overlay on Login/Register/Reset
  useEffect(() => {
    if (!publicLegalTab || (user && !authHoldRedirect)) return;
    const handleLegalPopState = () => {
      legalHistoryPushedRef.current = false;
      setPublicLegalTab(null);
      setPublicLegalOrigin(null);
    };
    window.addEventListener('popstate', handleLegalPopState);
    return () => {
      window.removeEventListener('popstate', handleLegalPopState);
    };
  }, [publicLegalTab, user, authHoldRedirect]);

  // Step 1: Subscribe to account/garage metadata and member permissions FIRST
  useEffect(() => {
    if (!user || !activeGarageId) {
      setProfile(null);
      setEntries([]);
      setPayments([]);
      setCarBazars([]);
      setEditHistory([]);
      setParts([]);
      setServiceReminders([]);
      setBackups([]);
      setStaff([]);
      setGarageRecord(null);
      setGarageMembers([]);
      setMemberPermDoc(null);
      setMemberPermLoaded(false);
      setAccessSchedule(DEFAULT_ACCESS_SCHEDULE);
      setScheduleLoaded(false);
      setMemberPermsMap({});
      setAllAccounts([]);
      setSuperAdminLogs([]);
      setMyDeletionRequests([]);
      return;
    }
    let active = true;
    const unsubs: (() => void)[] = [];

    if (!isSuperAdmin) {
      unsubs.push(subscribeMyDeletionRequests(user.uid, setMyDeletionRequests));
    } else {
      setMyDeletionRequests([]);
    }

    if (isRealGarageAdmin) {
      setMemberPermLoaded(true);
      ensureGarageProfile(activeGarageId, user.email || '', pendingDefaultsRef.current)
        .then((p) => {
          if (!active) return;
          setProfile(p);
          ensureGarageRecordAndJoinCode(activeGarageId, user.email || '', p.garageName).catch(() => undefined);
        })
        .catch(() => undefined);

      unsubs.push(
        subscribeGarageRecord(activeGarageId, setGarageRecord),
        subscribeGarageMembers(activeGarageId, setGarageMembers),
        subscribeAllGarageMemberPermissions(activeGarageId, setMemberPermsMap)
      );
    } else {
      setMemberPermLoaded(false);
      unsubs.push(
        subscribeMemberPermissions(activeGarageId, user.uid, (perm) => {
          if (!active) return;
          setMemberPermDoc(perm);
          setMemberPermLoaded(true);
        })
      );
    }

    if (isSuperAdmin) {
      // Lightweight server-side KPI counts only (~5 count reads) so Menu badge stays exact
      // without loading hundreds of admin/billing/audit docs until Super Admin panel opens.
      Promise.all([fetchAdminAccountCounts(), fetchSuperAdminBillingCounts()])
        .then(([accCounts, billCounts]) => {
          if (!active) return;
          setSuperAdminServerCounts({ ...accCounts, ...billCounts });
        })
        .catch(() => undefined);
    }

    if (isRealGarageAdmin) {
      unsubs.push(
        subscribeBillingAccount(user.uid, (b, loading) => {
          if (!active) return;
          setBillingAccount(b);
          setBillingLoaded(!loading);
        }),
        subscribeMyPaymentRequests(user.uid, setMyPaymentRequests),
        subscribeMyPaymentReceipts(user.uid, setMyPaymentReceipts)
      );
    } else {
      setBillingAccount(null);
      setBillingLoaded(true);
    }

    setScheduleLoaded(false);
    unsubs.push(
      subscribeAccessSchedule(activeGarageId, (sched, loaded) => {
        if (!active) return;
        setAccessSchedule(sched);
        setScheduleLoaded(loaded);
      }),
      subscribePaymentLocker(activeGarageId, (cfg) => {
        if (!active) return;
        setPaymentLocker(cfg);
      }),
      subscribeProfile(activeGarageId, setProfile),
      subscribeCollection<StaffMember>(activeGarageId, 'staff', setStaff, 50)
    );
    return () => {
      active = false;
      unsubs.forEach((fn) => fn());
    };
  }, [user, activeGarageId, isRealGarageAdmin, isSuperAdmin]);

  // Lazy-load heavy Super Admin collections ONLY while the Super Admin panel tab is open
  useEffect(() => {
    if (!user || !isSuperAdmin || tab !== 'superAdmin') return;
    let active = true;
    extraAccountsRef.current = [];
    extraRequestsRef.current = [];
    extraReceiptsRef.current = [];

    const unsubs: (() => void)[] = [
      subscribeAllAccounts(
        (firstPage) => {
          if (!active) return;
          const mergedMap = new Map<string, AppAccount>();
          for (const a of [...firstPage, ...extraAccountsRef.current]) mergedMap.set(a.uid, a);
          const merged = Array.from(mergedMap.values()).sort((a, b) =>
            (b.createdAt || '').localeCompare(a.createdAt || '')
          );
          setAllAccounts(merged);
        },
        undefined,
        {
          pageSize: 100,
          onMeta: (meta) => {
            if (!active) return;
            accountsCursorRef.current = meta.lastDoc;
            setHasMoreAccounts(meta.hasMore);
          },
        }
      ),
      subscribeSuperAdminAuditLogs(setSuperAdminLogs),
      subscribeAllBillingAccounts((map) => {
        if (!active) return;
        setAllBillingMap((prev) => ({ ...prev, ...map }));
      }),
      subscribeAllPaymentRequests(
        (firstPage) => {
          if (!active) return;
          const map = new Map<string, PaymentRequestDoc>();
          for (const r of [...firstPage, ...extraRequestsRef.current]) map.set(r.id, r);
          setAllPaymentRequests(
            Array.from(map.values()).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
          );
        },
        {
          pageSize: 60,
          onMeta: (meta) => {
            if (!active) return;
            requestsCursorRef.current = meta.lastDoc;
            setHasMoreRequests(meta.hasMore);
          },
        }
      ),
      subscribeAllPaymentReceipts(
        (firstPage) => {
          if (!active) return;
          const map = new Map<string, PaymentReceiptDoc>();
          for (const r of [...firstPage, ...extraReceiptsRef.current]) map.set(r.id, r);
          setAllPaymentReceipts(
            Array.from(map.values()).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
          );
        },
        {
          pageSize: 40,
          onMeta: (meta) => {
            if (!active) return;
            receiptsCursorRef.current = meta.lastDoc;
            setHasMoreReceipts(meta.hasMore);
          },
        }
      ),
      subscribeImmutableAuditLogs(setImmutableAuditLogs),
      subscribeAllDeletionRequests(setAllDeletionRequests),
    ];

    Promise.all([fetchAdminAccountCounts(), fetchSuperAdminBillingCounts()])
      .then(([accCounts, billCounts]) => {
        if (!active) return;
        setSuperAdminServerCounts({ ...accCounts, ...billCounts });
      })
      .catch(() => undefined);

    return () => {
      active = false;
      unsubs.forEach((fn) => fn());
    };
  }, [user, isSuperAdmin, tab]);

  // Lazily create immutable GK-ADM-XXXXXX billingAccount for new & legacy Garage Admins
  useEffect(() => {
    if (!user || !account || !isRealGarageAdmin || !billingLoaded) return;
    if (billingAccount) return;
    if (billingInitAttemptedRef.current === user.uid) return;
    billingInitAttemptedRef.current = user.uid;
    ensureBillingAccountForAdmin(account, {
      isNewSignup: newSignupAdminUidRef.current === user.uid,
      isOwnerSuperAdmin: isSuperAdmin,
    })
      .then((created) => {
        setBillingAccount(created);
      })
      .catch(() => {
        billingInitAttemptedRef.current = null;
      });
  }, [user, account, isRealGarageAdmin, isSuperAdmin, billingLoaded, billingAccount]);

  // Authoritative server-time sync for ALL signed-in approved users
  // (enforces anti-clock-tamper for Garage Admins AND working-hours schedule for Staff & Managers)
  useEffect(() => {
    if (!user || !isAccountApproved) return;
    let cancelled = false;
    const minSeenMs = isRealGarageAdmin ? billingAccount?.maxSeenServerMs || 0 : 0;
    const syncClock = async () => {
      const snap = await fetchTrustedServerTime(user.uid, minSeenMs);
      if (cancelled) return;
      setServerNowMs(snap.serverMs);
      setClockSkewDetected(snap.skewDetected);
      if (isRealGarageAdmin && billingAccount && !isSuperAdmin) {
        const key = `${user.uid}_${snap.skewDetected ? 'skew' : 'ok'}_${Math.floor(snap.serverMs / (30 * 60 * 1000))}`;
        if (clockLogSentRef.current !== key) {
          clockLogSentRef.current = key;
          void recordClockHealthCheck({
            billing: billingAccount,
            skewDetected: snap.skewDetected,
            skewMs: snap.skewMs,
            deviceMs: snap.deviceMs,
            serverMs: snap.serverMs,
          });
        }
      }
    };
    void syncClock();
    const tickId = window.setInterval(() => {
      setServerNowMs(getCurrentTrustedMs(minSeenMs));
    }, 30_000);
    const onFocus = () => {
      void syncClock();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(tickId);
      window.removeEventListener('focus', onFocus);
    };
  }, [user, isAccountApproved, isRealGarageAdmin, isSuperAdmin, billingAccount?.adminUid, billingAccount?.maxSeenServerMs]);

  const effectivePerms = useMemo(
    () =>
      resolveEffectivePermissions({
        account,
        memberPermDoc,
        isSuperAdmin,
        quickRoleLock: isRealGarageAdmin ? activeRole : 'Employee',
      }),
    [account, memberPermDoc, isSuperAdmin, isRealGarageAdmin, activeRole]
  );

  const workspaceRole = useMemo(
    () =>
      resolveWorkspaceRole({
        account,
        memberPermDoc,
        isSuperAdmin,
        quickRoleLock: isRealGarageAdmin ? activeRole : 'Employee',
      }),
    [account, memberPermDoc, isSuperAdmin, isRealGarageAdmin, activeRole]
  );

  const accessFlags = useMemo(() => getAccessFlags(effectivePerms), [effectivePerms]);

  const staffAccessEval = useMemo(
    () =>
      evaluateStaffAccess({
        isRealGarageAdmin,
        isSuperAdmin,
        schedule: accessSchedule,
        override: memberPermDoc?.scheduleOverride || null,
        nowMs: serverNowMs,
      }),
    [isRealGarageAdmin, isSuperAdmin, accessSchedule, memberPermDoc?.scheduleOverride, serverNowMs]
  );

  // Step 2: Subscribe to role-gated collections ONLY after memberPermissions & access schedule allow access
  useEffect(() => {
    if (!user || !activeGarageId) return;
    if (!isRealGarageAdmin && !isSuperAdmin && (!memberPermLoaded || !scheduleLoaded || !staffAccessEval.allowed)) {
      setEntries([]);
      setPayments([]);
      setCarBazars([]);
      setEditHistory([]);
      setBackups([]);
      setParts([]);
      setServiceReminders([]);
      return;
    }

    let alive = true;
    const unsubs: (() => void)[] = [];
    const allowDelivered = isRealGarageAdmin || accessFlags.canViewDeliveredVehicles;
    const allowPayments =
      isRealGarageAdmin ||
      effectivePerms.pages.udhari ||
      effectivePerms.pages.reports ||
      accessFlags.canViewPaidAmount ||
      accessFlags.canViewDueAmount;
    const allowCarBazars =
      isRealGarageAdmin ||
      effectivePerms.pages.carBazar ||
      effectivePerms.pages.udhari ||
      effectivePerms.actions.entries.create ||
      accessFlags.canViewPhoneBook;

    // Reset cursors when garage / year / role scope changes
    entriesCursorRef.current = null;
    olderEntriesRef.current = [];
    paymentsCursorRef.current = null;
    olderPaymentsRef.current = [];
    setHasMoreEntries(false);
    setHasMorePayments(false);

    let workshopEntries: VehicleEntry[] = [];
    let yearEntries: VehicleEntry[] = [];
    let unpaidEntries: VehicleEntry[] = [];
    let bazarEntries: VehicleEntry[] = [];

    const flushEntries = () => {
      if (!alive) return;
      setEntries(
        mergeEntriesById([
          workshopEntries,
          yearEntries,
          unpaidEntries,
          bazarEntries,
          olderEntriesRef.current,
        ])
      );
    };

    // Layer 1: Active workshop entries across ALL years
    unsubs.push(
      subscribeActiveWorkshopEntries(activeGarageId, (items) => {
        workshopEntries = items;
        flushEntries();
      })
    );

    // Layer 2: Newest-first entries for selectedYear (or all years), Load More cursor enabled
    unsubs.push(
      subscribeYearEntriesPaged(activeGarageId, selectedYear, allowDelivered, 100, (res) => {
        if (!alive) return;
        yearEntries = res.items;
        if (olderEntriesRef.current.length === 0) {
          entriesCursorRef.current = res.lastDoc;
          setHasMoreEntries(res.hasMore);
        }
        flushEntries();
      })
    );

    // Layer 3: ALL unpaid/due entries across ALL years so Udhari & Dues are always 100% accurate
    if (allowPayments) {
      unsubs.push(
        subscribeUnpaidEntries(activeGarageId, allowDelivered, (items) => {
          unpaidEntries = items;
          flushEntries();
        })
      );
    }

    // Layer 4: ALL CarBazar entries across ALL years so Dealer Ledger closing balances stay exact
    if (allowCarBazars) {
      unsubs.push(
        subscribeCarBazarEntries(activeGarageId, allowDelivered, (items) => {
          bazarEntries = items;
          flushEntries();
        })
      );
    }

    unsubs.push(
      subscribeCollection<ServiceReminder>(activeGarageId, 'serviceReminders', setServiceReminders, 200)
    );

    if (allowPayments) {
      let yearPayments: PaymentTransaction[] = [];
      let bazarPayments: PaymentTransaction[] = [];

      const flushPayments = () => {
        if (!alive) return;
        setPayments(mergePaymentsById([yearPayments, bazarPayments, olderPaymentsRef.current]));
      };

      unsubs.push(
        subscribeYearPaymentsPaged(activeGarageId, selectedYear, 120, (res) => {
          if (!alive) return;
          yearPayments = res.items;
          if (olderPaymentsRef.current.length === 0) {
            paymentsCursorRef.current = res.lastDoc;
            setHasMorePayments(res.hasMore);
          }
          flushPayments();
        })
      );

      if (allowCarBazars) {
        unsubs.push(
          subscribeCarBazarPayments(activeGarageId, (items) => {
            bazarPayments = items;
            flushPayments();
          })
        );
      }
    } else {
      setPayments([]);
    }

    if (allowCarBazars) {
      unsubs.push(subscribeCollection<CarBazarAccount>(activeGarageId, 'carBazars', setCarBazars, 200));
    } else {
      setCarBazars([]);
    }

    return () => {
      alive = false;
      unsubs.forEach((fn) => fn());
    };
  }, [
    user,
    activeGarageId,
    selectedYear,
    isRealGarageAdmin,
    isSuperAdmin,
    memberPermLoaded,
    scheduleLoaded,
    staffAccessEval.allowed,
    accessFlags.canViewDeliveredVehicles,
    accessFlags.canViewPaidAmount,
    accessFlags.canViewDueAmount,
    accessFlags.canViewPhoneBook,
    accessFlags.canAddParts,
    effectivePerms.pages.udhari,
    effectivePerms.pages.reports,
    effectivePerms.pages.carBazar,
    effectivePerms.actions.entries.create,
  ]);

  // Lazy-load partsCatalog only when needed (Admin: Parts / Entry / Backup tabs; Staff: when allowed)
  useEffect(() => {
    if (!user || !activeGarageId) {
      setParts([]);
      return;
    }
    if (!isRealGarageAdmin && !isSuperAdmin && (!memberPermLoaded || !scheduleLoaded || !staffAccessEval.allowed)) {
      setParts([]);
      return;
    }
    const allowParts =
      isRealGarageAdmin ||
      effectivePerms.pages.parts ||
      effectivePerms.actions.entries.create ||
      accessFlags.canAddParts;
    if (!allowParts) {
      setParts([]);
      return;
    }
    const needsPartsNow =
      (workspaceRole === 'staff' && !isRealGarageAdmin) ||
      tab === 'parts' ||
      tab === 'entry' ||
      tab === 'backup';
    if (!needsPartsNow) return;
    return subscribeCollection<SparePartItem>(activeGarageId, 'partsCatalog', setParts, 400);
  }, [
    user,
    activeGarageId,
    isRealGarageAdmin,
    isSuperAdmin,
    memberPermLoaded,
    scheduleLoaded,
    staffAccessEval.allowed,
    effectivePerms.pages.parts,
    effectivePerms.actions.entries.create,
    accessFlags.canAddParts,
    workspaceRole,
    tab,
  ]);

  // Exact server-side Dashboard aggregates via getAggregateFromServer / getCountFromServer
  // Fired only when more records exist beyond the loaded page (keeps small garages near-zero read cost)
  useEffect(() => {
    if (!user || !activeGarageId || (!hasMoreEntries && !hasMorePayments)) {
      setDashboardAggregates(null);
      return;
    }
    let alive = true;
    const allowDelivered = isRealGarageAdmin || accessFlags.canViewDeliveredVehicles;
    const allowPaid =
      isRealGarageAdmin ||
      accessFlags.canViewPaidAmount ||
      accessFlags.canViewDueAmount ||
      effectivePerms.pages.reports;
    const todayStr = serverToday || todayISO();
    const monthStr = todayStr.slice(0, 7);

    fetchDashboardAggregates(activeGarageId, selectedYear, todayStr, monthStr, allowDelivered, allowPaid)
      .then((agg) => {
        if (alive) setDashboardAggregates(agg);
      })
      .catch(() => undefined);

    return () => {
      alive = false;
    };
  }, [
    user,
    activeGarageId,
    selectedYear,
    hasMoreEntries,
    hasMorePayments,
    serverToday,
    isRealGarageAdmin,
    accessFlags.canViewDeliveredVehicles,
    accessFlags.canViewPaidAmount,
    accessFlags.canViewDueAmount,
    effectivePerms.pages.reports,
  ]);

  // Targeted on-demand fetch for a single entry's editHistory (only when viewing an entry detail modal)
  const selectedEntryBillNumber = useMemo(() => {
    if (!selectedEntryId) return 0;
    return entries.find((e) => e.id === selectedEntryId)?.billNumber ?? 0;
  }, [selectedEntryId, entries]);

  useEffect(() => {
    if (!user || !activeGarageId || !selectedEntryId) return;
    if (!isRealGarageAdmin && !accessFlags.canViewAuditLogs) {
      setEditHistory([]);
      return;
    }
    let alive = true;
    fetchEntryEditHistory(activeGarageId, selectedEntryId, selectedEntryBillNumber, 30)
      .then((items) => {
        if (alive) setEditHistory(items);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [user, activeGarageId, selectedEntryId, selectedEntryBillNumber, isRealGarageAdmin, accessFlags.canViewAuditLogs]);

  // On-demand paginated fetch for backups (only when Backup tab is open — saves live listener quota)
  useEffect(() => {
    if (!user || !activeGarageId || tab !== 'backup') return;
    if (!isRealGarageAdmin && !effectivePerms.pages.backup) {
      setBackups([]);
      return;
    }
    let alive = true;
    backupsCursorRef.current = null;
    fetchCollectionPage<BackupRecord>(activeGarageId, 'backups', 50)
      .then((res) => {
        if (!alive) return;
        setBackups(res.items);
        backupsCursorRef.current = res.lastDoc;
        setHasMoreBackups(res.hasMore);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [user, activeGarageId, tab, isRealGarageAdmin, effectivePerms.pages.backup]);

  const handleLoadMoreEntries = async () => {
    if (!activeGarageId || !entriesCursorRef.current || loadingMoreEntries) return;
    setLoadingMoreEntries(true);
    try {
      const allowDelivered = isRealGarageAdmin || accessFlags.canViewDeliveredVehicles;
      const res = await fetchMoreEntries(
        activeGarageId,
        selectedYear,
        allowDelivered,
        entriesCursorRef.current,
        100
      );
      if (res.items.length > 0) {
        olderEntriesRef.current = mergeEntriesById([olderEntriesRef.current, res.items]);
        setEntries((prev) => mergeEntriesById([prev, res.items]));
      }
      entriesCursorRef.current = res.lastDoc;
      setHasMoreEntries(res.hasMore);
    } finally {
      setLoadingMoreEntries(false);
    }
  };

  const handleLoadMorePayments = async () => {
    if (!activeGarageId || !paymentsCursorRef.current || loadingMorePayments) return;
    setLoadingMorePayments(true);
    try {
      const res = await fetchMorePayments(activeGarageId, selectedYear, paymentsCursorRef.current, 120);
      if (res.items.length > 0) {
        olderPaymentsRef.current = mergePaymentsById([olderPaymentsRef.current, res.items]);
        setPayments((prev) => mergePaymentsById([prev, res.items]));
      }
      paymentsCursorRef.current = res.lastDoc;
      setHasMorePayments(res.hasMore);
    } finally {
      setLoadingMorePayments(false);
    }
  };

  const handleLoadMoreBackups = async () => {
    if (!activeGarageId || !backupsCursorRef.current || loadingMoreBackups) return;
    setLoadingMoreBackups(true);
    try {
      const res = await fetchCollectionPage<BackupRecord>(
        activeGarageId,
        'backups',
        50,
        backupsCursorRef.current
      );
      if (res.items.length > 0) {
        setBackups((prev) => {
          const map = new Map<string, BackupRecord>();
          for (const b of [...prev, ...res.items]) map.set(b.id, b);
          return Array.from(map.values()).sort((a, b) =>
            (b.backupDate || '').localeCompare(a.backupDate || '')
          );
        });
      }
      backupsCursorRef.current = res.lastDoc;
      setHasMoreBackups(res.hasMore);
    } finally {
      setLoadingMoreBackups(false);
    }
  };

  const handleLoadMoreAccounts = async () => {
    if (!accountsCursorRef.current || loadingMoreAccounts) return;
    setLoadingMoreAccounts(true);
    try {
      const res = await fetchMoreAccounts(accountsCursorRef.current, 100);
      if (res.items.length > 0) {
        extraAccountsRef.current = [...extraAccountsRef.current, ...res.items];
        setAllAccounts((prev) => {
          const map = new Map<string, AppAccount>();
          for (const a of [...prev, ...res.items]) map.set(a.uid, a);
          return Array.from(map.values()).sort((a, b) =>
            (b.createdAt || '').localeCompare(a.createdAt || '')
          );
        });
        const extraBilling = await fetchBillingAccountsForUids(res.items.map((a) => a.uid));
        if (Object.keys(extraBilling).length > 0) {
          setAllBillingMap((prev) => ({ ...prev, ...extraBilling }));
        }
      }
      accountsCursorRef.current = res.lastDoc;
      setHasMoreAccounts(res.hasMore);
    } finally {
      setLoadingMoreAccounts(false);
    }
  };

  const handleLoadMoreRequests = async () => {
    if (!requestsCursorRef.current || loadingMoreRequests) return;
    setLoadingMoreRequests(true);
    try {
      const res = await fetchMorePaymentRequests(requestsCursorRef.current, 60);
      if (res.items.length > 0) {
        extraRequestsRef.current = [...extraRequestsRef.current, ...res.items];
        setAllPaymentRequests((prev) => {
          const map = new Map<string, PaymentRequestDoc>();
          for (const r of [...prev, ...res.items]) map.set(r.id, r);
          return Array.from(map.values()).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        });
      }
      requestsCursorRef.current = res.lastDoc;
      setHasMoreRequests(res.hasMore);
    } finally {
      setLoadingMoreRequests(false);
    }
  };

  const handleLoadMoreReceipts = async () => {
    if (!receiptsCursorRef.current || loadingMoreReceipts) return;
    setLoadingMoreReceipts(true);
    try {
      const res = await fetchMorePaymentReceipts(receiptsCursorRef.current, 40);
      if (res.items.length > 0) {
        extraReceiptsRef.current = [...extraReceiptsRef.current, ...res.items];
        setAllPaymentReceipts((prev) => {
          const map = new Map<string, PaymentReceiptDoc>();
          for (const r of [...prev, ...res.items]) map.set(r.id, r);
          return Array.from(map.values()).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        });
      }
      receiptsCursorRef.current = res.lastDoc;
      setHasMoreReceipts(res.hasMore);
    } finally {
      setLoadingMoreReceipts(false);
    }
  };

  // Auto-refresh Admin's Join Code immediately when consumed by a staff member
  // (also handles legacy codes already used before single-use tracking was enabled).
  useEffect(() => {
    if (!isRealGarageAdmin || !garageRecord?.joinCode) return;
    const currentCode = garageRecord.joinCode;
    const currentGarage = garageRecord;
    let active = true;

    const triggerAutoRotate = () => {
      if (!active || autoRotatedCodesRef.current.has(currentCode)) return;
      autoRotatedCodesRef.current.add(currentCode);
      rotateGarageJoinCode(currentGarage)
        .then((newCode) => {
          if (!active) return;
          const msg =
            lang === 'hi'
              ? `पुराना Join Code उपयोग हो गया था — नया कोड तैयार: ${newCode}`
              : `Previous Join Code was used — auto-refreshed to: ${newCode}`;
          setToast(msg);
          setTimeout(() => {
            setToast((prev) => (prev === msg ? '' : prev));
          }, 4200);
        })
        .catch(() => {
          autoRotatedCodesRef.current.delete(currentCode);
        });
    };

    const usedByExistingStaff = garageMembers.some(
      (m) => m.role === 'user' && m.joinCodeUsed === currentCode
    );
    if (usedByExistingStaff) {
      triggerAutoRotate();
      return () => {
        active = false;
      };
    }

    const unsub = subscribeJoinCodeDoc(currentCode, (docData) => {
      if (docData && docData.isActive === false) {
        triggerAutoRotate();
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [isRealGarageAdmin, garageRecord, garageMembers, lang]);

  // Keep initial permission check tidy without hiding AccessRestrictedView when a blocked tab is hit directly.

  const pendingAccountsCount = useMemo(() => {
    if (!isSuperAdmin) return 0;
    if (typeof superAdminServerCounts?.pendingAdmins === 'number') {
      return superAdminServerCounts.pendingAdmins;
    }
    return allAccounts.filter((a) => a.role === 'admin' && a.status === 'pending').length;
  }, [isSuperAdmin, superAdminServerCounts?.pendingAdmins, allAccounts]);

  // Daily automatic Google Drive backup (runs silently once per day when Drive token is active)
  useEffect(() => {
    if (!user || !activeGarageId || !profile || !profile.autoBackupEnabled || entries.length === 0) return;
    if (!effectivePerms.actions.backup.backupDrive) return;
    const today = todayISO();
    if (profile.lastDriveBackupAt && profile.lastDriveBackupAt.startsWith(today)) return;
    if (autoBackupAttemptedRef.current === today) return;
    if (!getDriveAccessToken()) return;

    autoBackupAttemptedRef.current = today;
    (async () => {
      try {
        const folders = await getGarageDriveFolders(false);
        const fileName = `GK_Garage_AutoBackup_${today}.json`;
        const backupParts =
          parts.length > 0
            ? parts
            : (await fetchCollectionPage<SparePartItem>(activeGarageId, 'partsCatalog', 400)).items;
        const json = JSON.stringify({
          app: 'GK Auto Ledger',
          exportedAt: new Date().toISOString(),
          entries,
          payments,
          carBazars,
          partsCatalog: backupParts,
        });
        const blob = new Blob([json], { type: 'application/json' });
        const uploaded = await uploadBlobToDrive(blob, fileName, 'application/json', folders.backupsId, false);
        const now = new Date().toISOString();
        await saveBackupMetadata(activeGarageId, {
          fileName,
          driveFileId: uploaded.id,
          backupType: 'auto',
          yearScope: 'ALL',
          entryCount: entries.length,
          paymentCount: payments.length,
          carBazarCount: carBazars.length,
          sizeBytes: blob.size,
          backupDate: now,
        });
        await updateGarageProfile(activeGarageId, { lastDriveBackupAt: now });
      } catch {
        // Silent retry next session
      }
    })();
  }, [user, activeGarageId, profile, entries, payments, carBazars, parts, effectivePerms.actions.backup.backupDrive]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 3600);
  };

  // Reset Payment Locker unlock state on user/garage change
  useEffect(() => {
    setLockerUnlocked(false);
    setLockerModalOpen(false);
  }, [user?.uid, activeGarageId]);

  // Immediately re-lock when Locker is turned ON remotely or PIN is reset
  useEffect(() => {
    const prevEnabled = prevLockerEnabledRef.current;
    const prevResetAt = prevLockerPinResetRef.current;
    if ((!prevEnabled && paymentLocker.enabled) || (prevResetAt && paymentLocker.pinResetAt && prevResetAt !== paymentLocker.pinResetAt)) {
      setLockerUnlocked(false);
    }
    if (!paymentLocker.enabled) {
      setLockerUnlocked(false);
    }
    prevLockerEnabledRef.current = paymentLocker.enabled;
    prevLockerPinResetRef.current = paymentLocker.pinResetAt;
  }, [paymentLocker.enabled, paymentLocker.pinResetAt]);

  // Auto-lock on leaving app/tab
  useEffect(() => {
    if (!paymentLocker.enabled || !lockerUnlocked || paymentLocker.autoLockMode !== 'on_leave') {
      return;
    }
    const handleVisibility = () => {
      if (document.hidden) {
        setLockerUnlocked(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [paymentLocker.enabled, lockerUnlocked, paymentLocker.autoLockMode]);

  // Auto-lock after inactivity timer
  useEffect(() => {
    if (!paymentLocker.enabled || !lockerUnlocked || paymentLocker.autoLockMode !== 'timer') {
      return;
    }
    const minutes = Math.min(120, Math.max(1, Number(paymentLocker.autoLockMinutes) || 5));
    const timeoutMs = minutes * 60 * 1000;
    let timerId = window.setTimeout(() => {
      setLockerUnlocked(false);
    }, timeoutMs);

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        setLockerUnlocked(false);
      }, timeoutMs);
    };

    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timerId);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [paymentLocker.enabled, lockerUnlocked, paymentLocker.autoLockMode, paymentLocker.autoLockMinutes]);

  const handleToggleLockerEnabled = async (next: boolean) => {
    if (!user || !activeGarageId) return;
    if (!(isSuperAdmin || isRealGarageAdmin)) {
      showToast(
        lang === 'hi'
          ? 'लॉकर चालू/बंद करने का अधिकार केवल Admin के पास है।'
          : 'Only Admin can turn the Payment Locker ON or OFF.'
      );
      return;
    }
    if (next && !paymentLocker.pinHash) {
      showToast(
        lang === 'hi'
          ? 'पहले लॉकर सेटिंग में जाकर 4–6 अंकों का PIN सेट करें।'
          : 'Set a 4–6 digit PIN in Payment Locker settings first.'
      );
      setSettingsSubPage('locker');
      navigate('settings');
      return;
    }
    try {
      const saved = await savePaymentLockerConfig(
        activeGarageId,
        { ...paymentLocker, enabled: next },
        user.uid,
        user.email || ''
      );
      setPaymentLocker(saved);
      setLockerUnlocked(false);
      showToast(
        next
          ? lang === 'hi'
            ? 'पेमेंट लॉकर चालू और लॉक हो गया।'
            : 'Payment Locker turned ON and locked.'
          : lang === 'hi'
            ? 'पेमेंट लॉकर बंद कर दिया गया।'
            : 'Payment Locker turned OFF.'
      );
    } catch {
      showToast(
        lang === 'hi'
          ? 'लॉकर स्थिति सेव नहीं हो सकी। कृपया फिर प्रयास करें।'
          : 'Could not save locker status. Please try again.'
      );
    }
  };

  const availableYears = useMemo(() => {
    const curYear = new Date().getFullYear();
    const set = new Set<number>([curYear + 1, curYear, curYear - 1, curYear - 2, curYear - 3, 2024, 2025, 2026, 2027]);
    entries.forEach((e) => {
      if (e.year) set.add(e.year);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [entries]);

  const selectedEntry = useMemo(
    () => (selectedEntryId ? entries.find((e) => e.id === selectedEntryId) || null : null),
    [selectedEntryId, entries]
  );

  const allNavItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    ...(isSuperAdmin
      ? [
          {
            id: 'superAdmin' as NavTab,
            label: lang === 'hi' ? 'Super Admin पैनल' : 'Super Admin Panel',
            icon: ShieldCheck,
            badge: pendingAccountsCount,
          },
        ]
      : []),
    { id: 'entry', label: t.nav.entry, icon: FilePlus2 },
    { id: 'udhari', label: t.nav.udhari, icon: WalletCards },
    {
      id: 'generalCustomers',
      label: lang === 'hi' ? 'जनरल ग्राहक खाता' : 'General Customer A/C',
      icon: Users,
    },
    { id: 'carBazar', label: t.nav.carBazar, icon: Building2 },
    { id: 'search', label: t.nav.search, icon: Search },
    { id: 'reports', label: t.nav.reports, icon: BarChart3 },
    { id: 'parts', label: t.nav.parts, icon: ScanBarcode },
    { id: 'serviceReminders', label: t.nav.serviceReminders, icon: BellRing },
    { id: 'phoneBook', label: t.nav.phoneBook, icon: Contact },
    { id: 'backup', label: t.nav.backup, icon: CloudUpload },
    { id: 'recycleBin', label: t.nav.recycleBin, icon: OpenTrashIcon },
    { id: 'settings', label: t.nav.settings, icon: Settings },
    { id: 'userGuide', label: lang === 'hi' ? 'यूज़र गाइड' : 'User Guide', icon: BookOpen },
    { id: 'legal', label: lang === 'hi' ? 'नीतियाँ व सुरक्षा' : 'Legal & Privacy', icon: FileText },
    { id: 'about', label: lang === 'hi' ? 'हमारे बारे में' : 'About Us', icon: Info },
    { id: 'contact', label: lang === 'hi' ? 'संपर्क करें' : 'Contact Us', icon: PhoneCall },
  ];
  const navItems = allNavItems.filter((item) => canAccessTab(item.id, effectivePerms, isSuperAdmin, isRealGarageAdmin));

  const openLegal = (
    section: LegalSectionTab,
    source?: 'login' | 'register' | 'reset'
  ) => {
    if (!user || authHoldRedirect) {
      setPublicLegalOrigin(source || null);
      setPublicLegalTab(section);
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('legal', getLegalTabParam(section));
        window.history.pushState(
          { gkLegalOverlay: true, legal: section },
          '',
          url.pathname + url.search + url.hash
        );
        legalHistoryPushedRef.current = true;
      } catch {
        // Ignore history errors
      }
      return;
    }
    setLegalSectionTab(section);
    navigate('legal');
  };

  const closePublicLegal = () => {
    setPublicLegalTab(null);
    setPublicLegalOrigin(null);
    if (legalHistoryPushedRef.current) {
      legalHistoryPushedRef.current = false;
      try {
        window.history.back();
        return;
      } catch {
        // Fallback to URL cleanup below
      }
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('legal');
      window.history.replaceState(
        window.history.state,
        '',
        url.pathname + url.search + url.hash
      );
    } catch {
      // Ignore history errors
    }
  };

  const standaloneBackLabel =
    publicLegalOrigin === 'register'
      ? lang === 'hi'
        ? 'रजिस्ट्रेशन पर लौटें'
        : 'Back to Registration'
      : publicLegalOrigin === 'reset'
      ? lang === 'hi'
        ? 'पासवर्ड रीसेट पर लौटें'
        : 'Back to Reset'
      : user && !authHoldRedirect
      ? lang === 'hi'
        ? 'ऐप पर लौटें'
        : 'Back to App'
      : lang === 'hi'
      ? 'लॉगिन पर लौटें'
      : 'Back to Login';

  // Subscribe global platform support details & defaults for ALL users (including blocked/suspended/staff/public)
  useEffect(() => {
    return subscribePlatformConfig(setPlatformConfig);
  }, []);

  // Direct ?legal= standalone route for already signed-in users
  if (publicLegalTab && user && !authHoldRedirect) {
    return (
      <LegalCenterView
        lang={lang}
        initialTab={publicLegalTab}
        standalone
        backLabel={standaloneBackLabel}
        theme={theme}
        platformConfig={platformConfig}
        onToggleLang={() => setLang((l) => (l === 'hi' ? 'en' : 'hi'))}
        onToggleTheme={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
        onCloseStandalone={closePublicLegal}
        onToast={showToast}
        authUser={{
          uid: user.uid,
          email: user.email || '',
          displayName: account?.displayName?.trim() || user.displayName || '',
          garageId: activeGarageId,
          garageName: profile?.garageName || account?.garageName || '',
          role: isRealGarageAdmin ? 'admin' : 'user',
          isSuperAdmin,
        }}
      />
    );
  }

  const isEmailProvider = !!user?.providerData.some((p) => p.providerId === 'password');

  if (!authReady && !publicLegalTab) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-slate-50 dark:bg-[#0B0F19] pt-safe pb-safe">
        <div className="text-sm font-medium text-slate-500">{t.common.loading}</div>
      </div>
    );
  }

  if (!user || authHoldRedirect) {
    return (
      <>
        <div
          className={publicLegalTab ? 'pointer-events-none select-none' : undefined}
          aria-hidden={Boolean(publicLegalTab)}
        >
          <AuthScreen
            lang={lang}
            theme={theme}
            externalError={authRoleMismatchMsg}
            onToggleLang={() => setLang((l) => (l === 'hi' ? 'en' : 'hi'))}
            onToggleTheme={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
            onHoldAuthRedirect={setAuthHoldRedirect}
            onOpenLegal={openLegal}
            onAuthSuccess={(defaults) => {
              setAuthRoleMismatchMsg('');
              pendingDefaultsRef.current = defaults;
              intentHandledUidRef.current = null;
            }}
          />
        </div>
        {publicLegalTab && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-50 dark:bg-[#0B0F19]">
            <LegalCenterView
              lang={lang}
              initialTab={publicLegalTab}
              standalone
              backLabel={standaloneBackLabel}
              theme={theme}
              platformConfig={platformConfig}
              onToggleLang={() => setLang((l) => (l === 'hi' ? 'en' : 'hi'))}
              onToggleTheme={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
              onCloseStandalone={closePublicLegal}
              onToast={showToast}
              authUser={null}
            />
          </div>
        )}
      </>
    );
  }

  // Wait for account registry lookup before deciding whether to show Onboarding, Pending, Blocked, or App
  if (!accountReady || autoRegistering || (isSuperAdmin && !account)) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-[#0B0F19] px-4 text-center pt-safe pb-safe">
        <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t.common.loading}</div>
        {accountError && (
          <p className="text-xs text-red-600 max-w-xs">{accountError}</p>
        )}
      </div>
    );
  }

  // First-time onboarding (Google / Mobile OTP / incomplete Email signup)
  if (!account && !isSuperAdmin) {
    return (
      <AccountOnboardingScreen
        user={user}
        lang={lang}
        defaultRole={onboardingDefaults?.role || pendingDefaultsRef.current?.registerRole || 'admin'}
        defaultGarageName={onboardingDefaults?.garageName || pendingDefaultsRef.current?.garageName || ''}
        defaultJoinCode={onboardingDefaults?.joinCode || pendingDefaultsRef.current?.joinCode || ''}
        defaultDisplayName={onboardingDefaults?.displayName || pendingDefaultsRef.current?.ownerName || ''}
        initialError={onboardingError}
        onComplete={(created) => {
          setOnboardingDefaults(null);
          setOnboardingError('');
          accountSyncedUidRef.current = user.uid;
          setAccountSynced(true);
          setAccountReady(true);
          setAccount(created);
        }}
      />
    );
  }

  // Active 7-day cooling-off deletion gate: locks workspace immediately when a verified deletion request is active
  const activeDeletionRequest = !isSuperAdmin
    ? myDeletionRequests.find((r) => isDeletionLockActive(r)) || null
    : null;
  if (activeDeletionRequest && !publicLegalTab) {
    return (
      <>
        <DeletionPendingGate
          lang={lang}
          user={user}
          request={activeDeletionRequest}
          garageName={profile?.garageName || account?.garageName || ''}
          serverNowMs={serverNowMs}
          isHardBlocked={account?.status === 'blocked'}
          onToast={showToast}
          onCancelled={() => {
            setMyDeletionRequests((prev) =>
              prev.map((r) =>
                r.id === activeDeletionRequest.id ? { ...r, status: 'cancelled', cancelRequested: true } : r
              )
            );
          }}
        />
        <OfflineIndicator lang={lang} />
      </>
    );
  }

  // Pending approval / Rejected / Blocked / Awaiting Garage Admin approval gate — ZERO garage data loaded here
  if (!isAccountApproved && account) {
    return (
      <AccountStatusGateScreen
        account={account}
        lang={lang}
        platformConfig={platformConfig}
        refreshing={refreshingStatus}
        onResubmitted={(updated) => setAccount(updated)}
        onRefresh={() => {
          setRefreshingStatus(true);
          setRefreshNonce((n) => n + 1);
        }}
      />
    );
  }

  // Wait for first memberPermissions & accessControl schedule snapshots for Staff/Manager
  // so closed accounts never flash the Admin Dashboard or Staff Workspace.
  if (!isRealGarageAdmin && !isSuperAdmin && (!memberPermLoaded || !scheduleLoaded)) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-slate-50 dark:bg-[#0B0F19] pt-safe pb-safe">
        <div className="text-sm font-medium text-slate-500">{t.common.loading}</div>
      </div>
    );
  }

  const activeProfile: GarageProfile = profile || {
    ownerUid: activeGarageId,
    garageName: account?.garageName || 'GK Auto Ledger',
    ownerName: account?.displayName?.trim() || user.displayName || '',
    email: user.email || '',
    phone: account?.phone?.trim() || user.phoneNumber || '',
    address: '',
    gstNumber: '',
    nextBillNumber: 1,
    autoBackupEnabled: true,
    lastDriveBackupAt: '',
    driveFolderId: '',
    drivePhotosFolderId: '',
    language: lang,
    theme,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // Complete Access On/Off & Working-Hours Schedule Gate for ALL Staff & Managers
  // (Garage Admin and Super Admin are NEVER locked out.)
  if (!isRealGarageAdmin && !isSuperAdmin && !staffAccessEval.allowed) {
    return (
      <>
        <StaffAccessOffScreen
          lang={lang}
          garageName={activeProfile.garageName || account?.garageName || 'GK Auto Ledger'}
          userName={
            account?.displayName?.trim() ||
            user.displayName?.trim() ||
            user.email?.split('@')[0] ||
            'Staff'
          }
          roleLabel={workspaceRole === 'manager' ? 'Manager' : 'Staff'}
          schedule={accessSchedule}
          evaluation={staffAccessEval}
          onRefresh={async () => {
            const snap = await fetchTrustedServerTime(user.uid, 0);
            setServerNowMs(snap.serverMs);
          }}
          onSignOut={() => signOutUser()}
        />
        <OfflineIndicator lang={lang} />
      </>
    );
  }

  // Dedicated lightweight Staff Workspace gate (Staff accounts never mount Admin shell)
  if (workspaceRole === 'staff' && !isRealGarageAdmin) {
    return (
      <>
        <StaffWorkspace
          lang={lang}
          theme={theme}
          onToggleLang={() => setLang((l) => (l === 'hi' ? 'en' : 'hi'))}
          onToggleTheme={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
          onSignOut={() => signOutUser()}
          garageId={activeGarageId}
          userUid={user.uid}
          userEmail={user.email || ''}
          userDisplayName={
            account?.displayName?.trim() ||
            user.displayName?.trim() ||
            user.email?.split('@')[0] ||
            'Staff'
          }
          account={account}
          profile={activeProfile}
          perms={effectivePerms}
          serverToday={serverToday}
          entries={entries}
          payments={payments}
          carBazars={carBazars}
          parts={parts}
          serviceReminders={serviceReminders}
          staffMembers={staff}
          toast={toast}
          onToast={showToast}
        />
        {isStaffScreenProtected && (
          <ScreenGuard
            lang={lang}
            watermarkLabel={account?.displayName || account?.email || account?.phone || user?.email || 'Staff User'}
            onWarn={showToast}
          />
        )}
        <OfflineIndicator lang={lang} />
      </>
    );
  }

  // Post-signup Trial-First Onboarding choice screen (Start Free Trial vs Pay Now)
  if (
    isRealGarageAdmin &&
    !isSuperAdmin &&
    billingAccount &&
    billingAccount.onboardingChoice === ''
  ) {
    return (
      <>
        <TrialOnboardingScreen
          lang={lang}
          billing={billingAccount}
          platformConfig={platformConfig}
          serverNowMs={serverNowMs}
          onStartTrial={async () => {
            await recordOnboardingChoice(user.uid, 'trial');
            setBillingAccount((prev) => (prev ? { ...prev, onboardingChoice: 'trial' } : prev));
          }}
          onChoosePayNow={() => {
            void recordOnboardingChoice(user.uid, 'pay_now');
            setPaymentModalOpen(true);
          }}
          onSignOut={() => signOutUser()}
          onToast={showToast}
        />
        <PaymentQrModal
          open={paymentModalOpen}
          lang={lang}
          billing={billingAccount}
          platformConfig={platformConfig}
          myRequests={myPaymentRequests}
          myReceipts={myPaymentReceipts}
          serverNowMs={serverNowMs}
          onClose={() => setPaymentModalOpen(false)}
          onToast={showToast}
        />
      </>
    );
  }

  // Server-authoritative trial / subscription expiry & suspension gate for Garage Admins
  const adminSubSuspended =
    isRealGarageAdmin &&
    !isSuperAdmin &&
    billingAccount?.subscriptionStatus === 'SUSPENDED';
  const adminSubExpired =
    isRealGarageAdmin &&
    !isSuperAdmin &&
    Boolean(billingAccount) &&
    (billingAccount!.subscriptionStatus === 'EXPIRED' ||
      (billingAccount!.subscriptionStatus === 'ACTIVE_PAID'
        ? Boolean(billingAccount!.paidEndsMs && serverNowMs > billingAccount!.paidEndsMs)
        : Boolean(billingAccount!.trialEndsMs && serverNowMs > billingAccount!.trialEndsMs)));

  if (isRealGarageAdmin && !isSuperAdmin && billingAccount && (adminSubSuspended || adminSubExpired)) {
    const handleExportReadOnlyBackup = () => {
      try {
        const blob = new Blob(
          [
            JSON.stringify(
              {
                exportedAt: new Date(serverNowMs).toISOString(),
                adminId: billingAccount.adminId,
                garage: activeProfile,
                entries,
                payments,
                carBazars,
                parts,
              },
              null,
              2
            ),
          ],
          { type: 'application/json' }
        );
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `gk-auto-ledger-backup-${billingAccount.adminId}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(lang === 'hi' ? 'बैकअप डाउनलोड हो गया।' : 'Backup downloaded.');
      } catch {
        showToast(lang === 'hi' ? 'बैकअप डाउनलोड नहीं हो सका।' : 'Could not export backup.');
      }
    };

    return (
      <>
        <TrialExpiredGate
          lang={lang}
          billing={billingAccount}
          platformConfig={platformConfig}
          isSuspended={adminSubSuspended}
          onOpenPayment={() => setPaymentModalOpen(true)}
          onExportReadOnly={platformConfig.allowExpiredExport ? handleExportReadOnlyBackup : undefined}
          onSignOut={() => signOutUser()}
        />
        <PaymentQrModal
          open={paymentModalOpen}
          lang={lang}
          billing={billingAccount}
          platformConfig={platformConfig}
          myRequests={myPaymentRequests}
          myReceipts={myPaymentReceipts}
          serverNowMs={serverNowMs}
          onClose={() => setPaymentModalOpen(false)}
          onToast={showToast}
        />
      </>
    );
  }

  const isAdmin = isRealGarageAdmin && activeRole === 'Admin';
  const canEdit = effectivePerms.actions.entries.edit;
  const canDelete = effectivePerms.actions.entries.delete;
  const visibleEntries = entries.filter((e) => isEntryVisibleToRole(e, effectivePerms, isAdmin));
  const userRoleLabel = isSuperAdmin
    ? 'SUPER ADMIN'
    : isRealGarageAdmin
    ? 'ADMIN'
    : workspaceRole === 'manager'
    ? 'MANAGER'
    : 'STAFF';
  const accountStatusLabel = (() => {
    const st = account?.status || 'active';
    if (st === 'active') return lang === 'hi' ? 'सक्रिय खाता' : 'Active Account';
    if (st === 'pending') return lang === 'hi' ? 'स्वीकृति लंबित' : 'Pending Approval';
    if (st === 'rejected') return lang === 'hi' ? 'अस्वीकृत' : 'Rejected';
    if (st === 'blocked') return lang === 'hi' ? 'ब्लॉक किया गया' : 'Blocked';
    return st;
  })();

  const requestAdminUnlock = () => {
    if (!activeProfile.adminPinHash) {
      setActiveRole('Admin');
      showToast(lang === 'hi' ? 'Admin मोड सक्रिय।' : 'Switched to Admin mode.');
      return;
    }
    const lockState = readPinLockState(activeGarageId || user.uid);
    const now = Date.now();
    setPinNowTick(now);
    if (lockState.lockedUntil > now) {
      setPinLockedUntil(lockState.lockedUntil);
      setUnlockError('');
    } else {
      if (lockState.lockedUntil > 0 && lockState.lockedUntil <= now) {
        clearPinLockState(activeGarageId || user.uid);
      }
      setPinLockedUntil(0);
      setUnlockError('');
    }
    setUnlockPin('');
    pushRealHistoryGuard();
    setPinModalOpen(true);
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const scopeKey = activeGarageId || user.uid;
    const lockState = readPinLockState(scopeKey);
    const now = Date.now();
    if (lockState.lockedUntil > now) {
      setPinLockedUntil(lockState.lockedUntil);
      setPinNowTick(now);
      return;
    }
    const activeState: PinLockState =
      lockState.lockedUntil > 0 && lockState.lockedUntil <= now
        ? { failedAttempts: 0, lockedUntil: 0 }
        : lockState;

    const result = await verifyAdminPin(unlockPin, activeProfile.adminPinHash, activeProfile.adminPinSalt);
    if (result.valid) {
      clearPinLockState(scopeKey);
      setPinLockedUntil(0);
      setActiveRole('Admin');
      setPinModalOpen(false);
      setUnlockPin('');
      setUnlockError('');
      showToast(lang === 'hi' ? 'Admin मोड अनलॉक हो गया!' : 'Admin mode unlocked!');
      // Smoothly upgrade legacy static-salted PIN hash to per-account random salt
      if (result.needsSaltUpgrade && isRealGarageAdmin && !(isEmailProvider && !user.emailVerified)) {
        try {
          const newSalt = generatePinSalt();
          const newHash = await hashPin(unlockPin, newSalt);
          await updateGarageProfile(activeGarageId, { adminPinHash: newHash, adminPinSalt: newSalt });
        } catch {
          // Non-fatal; will retry on next unlock when online
        }
      }
      return;
    }

    const nextAttempts = activeState.failedAttempts + 1;
    setUnlockPin('');
    if (nextAttempts >= PIN_MAX_ATTEMPTS) {
      const until = Date.now() + PIN_LOCKOUT_MS;
      writePinLockState(scopeKey, { failedAttempts: nextAttempts, lockedUntil: until });
      setPinLockedUntil(until);
      setPinNowTick(Date.now());
      setUnlockError('');
    } else {
      const left = PIN_MAX_ATTEMPTS - nextAttempts;
      writePinLockState(scopeKey, { failedAttempts: nextAttempts, lockedUntil: 0 });
      setUnlockError(
        lang === 'hi'
          ? `गलत PIN। ${left} प्रयास बाकी हैं।`
          : `Incorrect PIN. ${left} ${left === 1 ? 'attempt' : 'attempts'} remaining.`
      );
    }
  };

  const triggerSyncOnNewEntry = () => {
    if (!activeProfile.syncOnNewEntry || !effectivePerms.actions.backup.backupDrive || !getDriveAccessToken()) return;
    const nowMs = Date.now();
    if (nowMs - syncThrottleRef.current < 30000) return;
    syncThrottleRef.current = nowMs;
    (async () => {
      try {
        const folders = await getGarageDriveFolders(false);
        const fileName = `GK_Garage_Sync_${todayISO()}.json`;
        const json = JSON.stringify({
          app: 'GK Auto Ledger',
          exportedAt: new Date().toISOString(),
          entries,
          payments,
          carBazars,
          partsCatalog: parts,
        });
        const blob = new Blob([json], { type: 'application/json' });
        await uploadBlobToDrive(blob, fileName, 'application/json', folders.backupsId, false);
        await updateGarageProfile(activeGarageId, { lastDriveBackupAt: new Date().toISOString() });
      } catch {
        // Silent retry next backup
      }
    })();
  };

  const pushHistoryStep = (
    fromTab: NavTab,
    fromSubPage: SettingsSubPage | null,
    reopenMenu = false
  ) => {
    const stack = navHistoryRef.current;
    const top = stack[stack.length - 1];
    if (
      !top ||
      top.tab !== fromTab ||
      top.settingsSubPage !== fromSubPage ||
      Boolean(top.reopenMenu) !== reopenMenu
    ) {
      stack.push({ tab: fromTab, settingsSubPage: fromSubPage, reopenMenu });
      if (stack.length > 30) stack.shift();
    }
  };

  const openMobileMenu = () => {
    pushRealHistoryGuard();
    setMobileMenuOpen(true);
  };

  const openEntryDetail = (id: string) => {
    pushRealHistoryGuard();
    setSelectedEntryId(id);
  };

  const handleSettingsSubPageChange = (next: SettingsSubPage | null) => {
    if (next !== null && next !== settingsSubPage) {
      pushRealHistoryGuard();
    }
    setSettingsSubPage(next);
  };

  const executeNavigate = (next: NavTab, pushHistory = true, reopenMenu = false) => {
    if (pushHistory && tab !== next) {
      pushHistoryStep(tab, tab === 'settings' ? settingsSubPage : null, reopenMenu);
      pushRealHistoryGuard();
    }
    setOpenNewEntryForm(false);
    setEntryDirty(false);
    if (next === 'settings' && tab !== 'settings') {
      setSettingsSubPage(null);
    }
    setTab(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const navigate = (next: NavTab) => {
    const fromMenu = mobileMenuOpen;
    if (next === tab) {
      setMobileMenuOpen(false);
      return;
    }
    if (tab === 'entry' && entryDirty) {
      pendingNavActionRef.current = () => {
        setEditTarget(null);
        executeNavigate(next, true, fromMenu);
      };
      setMobileMenuOpen(false);
      setUnsavedConfirmOpen(true);
      return;
    }
    executeNavigate(next, true, fromMenu);
  };

  // Close (X) button handler on every main page header — NEVER exits the app
  const handleHeaderClose = () => {
    // 1. Close registered component modals/overlays (LIFO) first
    if (runTopBackHandler()) {
      return;
    }
    if (exitConfirmOpen) {
      setExitConfirmOpen(false);
      return;
    }
    if (unsavedConfirmOpen) {
      setUnsavedConfirmOpen(false);
      pendingNavActionRef.current = null;
      return;
    }
    if (pinModalOpen) {
      setPinModalOpen(false);
      return;
    }
    if (selectedEntryId) {
      setSelectedEntryId(null);
      return;
    }
    if (mobileMenuOpen) {
      setMobileMenuOpen(false);
      return;
    }
    if (tab === 'settings' && settingsSubPage !== null) {
      setSettingsSubPage(null);
      setMobileMenuOpen(false);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }
    const doClose = () => {
      if (tab === 'dashboard') {
        setMobileMenuOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const stack = navHistoryRef.current;
      let prev = stack.pop();
      while (
        prev &&
        prev.tab === tab &&
        (tab !== 'settings' || prev.settingsSubPage === settingsSubPage)
      ) {
        prev = stack.pop();
      }
      const targetTab: NavTab = prev ? prev.tab : 'dashboard';
      const targetSubPage: SettingsSubPage | null =
        prev && prev.tab === 'settings' ? prev.settingsSubPage : null;
      const shouldReopenMenu = Boolean(prev?.reopenMenu);
      setOpenNewEntryForm(false);
      setEditTarget(null);
      setEntryDirty(false);
      setSettingsSubPage(targetSubPage);
      setTab(targetTab);
      setMobileMenuOpen(shouldReopenMenu);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
    if (tab === 'entry' && entryDirty) {
      pendingNavActionRef.current = doClose;
      setUnsavedConfirmOpen(true);
      return;
    }
    doClose();
  };

  const handleConfirmExit = () => {
    allowExitRef.current = true;
    setExitConfirmOpen(false);
    window.history.go(-(Math.max(1, getHistoryDepth() + 1)));
    setTimeout(() => {
      try {
        window.close();
      } catch {
        // Browser tabs cannot force close themselves
      }
    }, 180);
  };

  const handleSaveAppSettings = async (settings: {
    lang: Language;
    theme: ThemeMode;
    wallpaper: string;
    overlay: ThemeOverlayLevel;
  }): Promise<{ ok: boolean; error?: string }> => {
    const savedLocal = saveThemeWallpaper(settings.wallpaper, settings.overlay);
    if (!savedLocal.ok) {
      return savedLocal;
    }
    setLang(settings.lang);
    setTheme(settings.theme);
    setThemeWallpaper(settings.wallpaper);
    setThemeOverlay(settings.overlay);
    if (isRealGarageAdmin && effectivePerms.actions.settings.manageGarageSettings) {
      try {
        await updateGarageProfile(activeGarageId, {
          language: settings.lang,
          theme: settings.theme,
        });
      } catch {
        // Local settings already saved; Firestore sync will catch up when online
      }
    }
    return { ok: true };
  };

  return (
    <div
      className={`min-h-[100dvh] relative isolate text-slate-900 dark:text-slate-100 flex ${
        themeWallpaper ? 'bg-transparent' : 'bg-slate-50 dark:bg-[#0B0F19]'
      }`}
    >
      {/* Custom Gallery Theme Background Wallpaper */}
      {themeWallpaper && (
        <div className="fixed inset-0 z-0 pointer-events-none no-print" aria-hidden="true">
          <img src={themeWallpaper} alt="" className="w-full h-full object-cover" />
          <div className={`absolute inset-0 ${getOverlayClass(themeOverlay)}`} />
        </div>
      )}
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white dark:bg-[#131A26] border-r border-slate-200 dark:border-slate-800 z-30 no-print">
        <div className="px-4 py-3.5 bg-[#0B1221] border-b border-slate-800 flex items-center gap-2.5">
          <img src={EMBLEM_IMG} alt="GK Auto Ledger" className="w-9 h-9 rounded-lg object-contain shrink-0" />
          <div className="min-w-0">
            <div className="font-extrabold text-[13px] tracking-tight leading-none whitespace-nowrap">
              <span className="text-white">GK </span>
              <span className="text-[#22D3EE]">AUTO LEDGER</span>
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="text-[9px] font-semibold tracking-[0.12em] text-slate-300 uppercase whitespace-nowrap">
                WORKSHOP &amp; BILLING
              </span>
              <span className="h-1 w-4 rounded-full bg-cyan-400/80 shrink-0" aria-hidden="true" />
            </div>
          </div>
        </div>

        {/* Year Switcher */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800/80">
          <label className="block text-[11px] font-medium text-slate-500 mb-1">{t.dashboard.yearLabel}</label>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] px-2.5 py-1.5 text-xs font-semibold tabular-nums"
          >
            <option value="all">{t.dashboard.allYears}</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate flex-1 text-left">{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-bold font-mono tabular-nums leading-none shrink-0">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          {isRealGarageAdmin ? (
            <button
              type="button"
              onClick={() => (isAdmin ? setActiveRole('Employee') : requestAdminUnlock())}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              {activeRole} · {isAdmin ? (lang === 'hi' ? 'लॉक करें' : 'Lock') : t.settings.unlockAdmin}
            </button>
          ) : (
            <div className="w-full py-1.5 px-2.5 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-[11px] font-semibold text-purple-800 dark:text-purple-300 text-center truncate">
              {lang === 'hi' ? 'स्टाफ अकाउंट (User)' : 'Staff Account (User)'}
            </div>
          )}
          <PWAInstallButton lang={lang} fullWidth />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'hi' ? 'en' : 'hi'))}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" /> {lang === 'hi' ? 'EN' : 'हिंदी'}
            </button>
            <button
              type="button"
              onClick={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => signOutUser()}
              className="px-3 py-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 cursor-pointer"
              title={t.auth.logout}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 lg:pl-64 min-w-0 flex flex-col min-h-[100dvh]">
        {/* Mobile & Tablet Top Branded Header (safe-area aware, responsive down to 360px) */}
        <header className="lg:hidden sticky top-0 z-30 min-h-[3.25rem] pt-[env(safe-area-inset-top)] bg-[#0B1221] text-white border-b border-slate-800 px-2.5 sm:px-4 px-safe flex items-center justify-between gap-1.5 no-print overflow-hidden">
          <div className="flex items-center gap-1.5 min-w-0 shrink">
            <img src={EMBLEM_IMG} alt="GK Auto Ledger" className="w-7 h-7 rounded-lg object-contain shrink-0" />
            <div className="min-w-0">
              <div className="font-extrabold text-[12px] sm:text-[13px] tracking-tight leading-none whitespace-nowrap truncate">
                <span className="text-white">GK </span>
                <span className="text-[#22D3EE]">AUTO LEDGER</span>
              </div>
              <div className="mt-0.5 flex items-center gap-1">
                <span className="text-[7.5px] sm:text-[8.5px] font-semibold tracking-[0.1em] text-slate-300 uppercase whitespace-nowrap leading-none">
                  WORKSHOP &amp; BILLING
                </span>
                <span className="hidden xs:inline-block h-1 w-4 rounded-full bg-cyan-400/80 shrink-0" aria-hidden="true" />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              className="rounded-md border border-slate-700 bg-slate-900/90 text-slate-100 px-1.5 py-1 text-[10.5px] sm:text-xs font-semibold tabular-nums max-w-[78px] sm:max-w-[104px]"
              aria-label={t.dashboard.yearLabel}
            >
              <option value="all">{t.dashboard.allYears}</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'hi' ? 'en' : 'hi'))}
              className="px-1.5 py-1 rounded-md border border-slate-700 bg-slate-900/90 text-slate-100 text-[10.5px] font-semibold cursor-pointer whitespace-nowrap"
            >
              {lang === 'hi' ? 'EN' : 'हिं'}
            </button>
            <button
              type="button"
              onClick={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
              className="p-1.5 rounded-md border border-slate-700 bg-slate-900/90 text-slate-100 cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={handleHeaderClose}
              className="p-1.5 rounded-md border border-slate-700 bg-slate-900/90 text-slate-200 hover:bg-slate-800 cursor-pointer"
              aria-label={t.common.close}
              title={t.common.close}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Desktop Compact Top Bar with X Close Button */}
        <div className="hidden lg:flex items-center justify-end px-8 pt-3 -mb-2 no-print">
          <button
            type="button"
            onClick={handleHeaderClose}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
            aria-label={t.common.close}
            title={t.common.close}
          >
            <X className="w-3.5 h-3.5" />
            {tab !== 'dashboard' && <span>{t.common.close}</span>}
          </button>
        </div>

        {/* Mobile & Tablet Single-Row Horizontal Navigation Bar */}
        <nav
          aria-label="Main navigation"
          className="lg:hidden sticky top-[calc(3.25rem+env(safe-area-inset-top))] z-30 bg-white dark:bg-[#131A26] border-b border-slate-200/90 dark:border-slate-800 grid grid-cols-5 items-stretch h-[68px] px-1 sm:px-3 px-safe no-print"
        >
          {(
            [
              { id: 'dashboard' as NavTab, label: t.nav.dashboard, Icon: NavDashboardIcon },
              { id: 'search' as NavTab, label: t.nav.search, Icon: NavSearchIcon },
              { id: 'entry' as NavTab, label: t.nav.entry, Icon: NavEntryIcon },
              { id: 'reports' as NavTab, label: t.nav.reports, Icon: NavReportsIcon },
            ] as const
          ).map(({ id, label, Icon }) => {
            const allowed = canAccessTab(id, effectivePerms, isSuperAdmin, isRealGarageAdmin);
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                disabled={!allowed}
                onClick={() => allowed && navigate(id)}
                className={`relative flex items-center justify-center min-w-0 py-1.5 px-1 transition-colors ${
                  !allowed ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <div
                  className={`w-full h-full rounded-2xl flex flex-col items-center justify-center px-1 transition-colors ${
                    active && allowed
                      ? 'bg-[#EAF1FF] dark:bg-blue-950/55'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <Icon className="w-[26px] h-[26px] shrink-0" />
                  <span
                    className={`text-[11px] font-bold mt-0.5 truncate max-w-full leading-tight ${
                      active && allowed
                        ? 'text-[#1D4ED8] dark:text-blue-400'
                        : 'text-[#1E293B] dark:text-slate-200'
                    }`}
                  >
                    {label}
                  </span>
                </div>
                {active && allowed && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 inset-x-0.5 h-[2.5px] rounded-full bg-[#2563EB] dark:bg-blue-400"
                  />
                )}
              </button>
            );
          })}
          {(() => {
            const moreActive = [
              'superAdmin',
              'udhari',
              'generalCustomers',
              'carBazar',
              'parts',
              'backup',
              'recycleBin',
              'settings',
              'userGuide',
              'legal',
              'about',
              'contact',
            ].includes(tab);
            return (
              <button
                type="button"
                onClick={openMobileMenu}
                className="relative flex items-center justify-center min-w-0 py-1.5 px-1 cursor-pointer transition-colors"
              >
                <div
                  className={`relative w-full h-full rounded-2xl flex flex-col items-center justify-center px-1 transition-colors ${
                    moreActive
                      ? 'bg-[#EAF1FF] dark:bg-blue-950/55'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <NavMenuIcon className="w-[26px] h-[26px] shrink-0" showDot={pendingAccountsCount === 0} />
                  {pendingAccountsCount > 0 && (
                    <span className="absolute top-1 right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold font-mono flex items-center justify-center leading-none">
                      {pendingAccountsCount}
                    </span>
                  )}
                  <span
                    className={`text-[11px] font-bold mt-0.5 truncate max-w-full leading-tight ${
                      moreActive
                        ? 'text-[#1D4ED8] dark:text-blue-400'
                        : 'text-[#1E293B] dark:text-slate-200'
                    }`}
                  >
                    {t.nav.more}
                  </span>
                </div>
                {moreActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 inset-x-0.5 h-[2.5px] rounded-full bg-[#2563EB] dark:bg-blue-400"
                  />
                )}
              </button>
            );
          })()}
        </nav>

        {/* Email verification notice for email/password signups */}
        {isEmailProvider && !user.emailVerified && (
          <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 px-4 lg:px-8 py-2 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2 no-print">
            <span>{t.auth.verifyBanner}</span>
            <button
              type="button"
              onClick={async () => {
                await resendVerificationEmail();
                showToast(lang === 'hi' ? 'वेरिफिकेशन ईमेल भेजा गया।' : 'Verification email sent.');
              }}
              className="font-semibold underline cursor-pointer"
            >
              {t.auth.resendVerify}
            </button>
          </div>
        )}

        <main className="flex-1 p-3.5 sm:p-5 md:p-6 lg:p-8 pb-[calc(2rem+env(safe-area-inset-bottom))] max-w-7xl w-full mx-auto min-w-0">
          {isRealGarageAdmin && !isSuperAdmin && billingAccount && (
            <BillingStatusBanner
              lang={lang}
              billing={billingAccount}
              serverNowMs={serverNowMs}
              clockSkewDetected={clockSkewDetected}
              onOpenPayment={() => {
                pushRealHistoryGuard();
                setPaymentModalOpen(true);
              }}
            />
          )}

          {!canAccessTab(tab, effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <AccessRestrictedView
              lang={lang}
              onBack={() => setTab(firstAllowedTab(effectivePerms, isSuperAdmin, isRealGarageAdmin))}
            />
          )}

          {tab === 'superAdmin' && isSuperAdmin && (
            <SuperAdminPanel
              lang={lang}
              actorUid={user.uid}
              actorEmail={user.email || ''}
              accounts={allAccounts}
              auditLogs={superAdminLogs}
              billingMap={allBillingMap}
              paymentRequests={allPaymentRequests}
              paymentReceipts={allPaymentReceipts}
              immutableAuditLogs={immutableAuditLogs}
              deletionRequests={allDeletionRequests}
              platformConfig={platformConfig}
              serverNowMs={serverNowMs}
              onClose={handleHeaderClose}
              onToast={showToast}
              serverCounts={superAdminServerCounts}
              hasMoreAccounts={hasMoreAccounts}
              loadingMoreAccounts={loadingMoreAccounts}
              onLoadMoreAccounts={handleLoadMoreAccounts}
              hasMoreRequests={hasMoreRequests}
              loadingMoreRequests={loadingMoreRequests}
              onLoadMoreRequests={handleLoadMoreRequests}
              hasMoreReceipts={hasMoreReceipts}
              loadingMoreReceipts={loadingMoreReceipts}
              onLoadMoreReceipts={handleLoadMoreReceipts}
            />
          )}

          {tab === 'dashboard' && canAccessTab('dashboard', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <DashboardView
              lang={lang}
              uid={activeGarageId}
              userDisplayName={account?.displayName?.trim() || user.displayName || ''}
              userEmail={user.email || ''}
              userPhone={account?.phone?.trim() || user.phoneNumber || ''}
              userRoleLabel={userRoleLabel}
              accountStatusLabel={accountStatusLabel}
              garageName={activeProfile.garageName || account?.garageName || ''}
              userPhotoUrl={account?.photoDataUrl || ''}
              selectedYear={selectedYear}
              entries={visibleEntries}
              payments={payments}
              carBazars={carBazars}
              serviceReminders={serviceReminders}
              profile={activeProfile}
              perms={effectivePerms}
              isAdmin={isAdmin}
              serverToday={serverToday}
              onNavigate={navigate}
              onOpenNewEntry={() => {
                if (!effectivePerms.actions.entries.create) {
                  showToast(
                    lang === 'hi'
                      ? 'नई एंट्री बनाने की अनुमति नहीं है। Admin से संपर्क करें।'
                      : 'You do not have permission to create entries.'
                  );
                  return;
                }
                pushHistoryStep(tab, null);
                pushRealHistoryGuard();
                setEditTarget(null);
                setEntryPrefill(null);
                setOpenNewEntryForm(true);
                setTab('entry');
              }}
              onOpenNewEntryWithCustomer={(prefill) => {
                if (!effectivePerms.actions.entries.create) {
                  showToast(
                    lang === 'hi'
                      ? 'नई एंट्री बनाने की अनुमति नहीं है। Admin से संपर्क करें।'
                      : 'You do not have permission to create entries.'
                  );
                  return;
                }
                pushHistoryStep(tab, null);
                pushRealHistoryGuard();
                setEditTarget(null);
                setEntryPrefill(prefill);
                setOpenNewEntryForm(true);
                setTab('entry');
              }}
              onSelectEntry={(e) => openEntryDetail(e.id)}
              onToast={showToast}
              paymentLocker={paymentLocker}
              lockerUnlocked={lockerUnlocked}
              canUnlockLocker={Boolean(getAccessFlags(effectivePerms).canUnlockLocker)}
              onRequestLockerUnlock={() => {
                pushRealHistoryGuard();
                setLockerModalOpen(true);
              }}
              onLockLocker={() => setLockerUnlocked(false)}
              onToggleLockerEnabled={isSuperAdmin || isRealGarageAdmin ? handleToggleLockerEnabled : undefined}
              onOpenLockerSettings={
                isSuperAdmin || isRealGarageAdmin
                  ? () => {
                      setSettingsSubPage('locker');
                      navigate('settings');
                    }
                  : undefined
              }
              serverAggregates={dashboardAggregates}
              hasMoreEntries={hasMoreEntries}
            />
          )}

          {tab === 'entry' && canAccessTab('entry', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <EntryView
              lang={lang}
              uid={activeGarageId}
              userEmail={user.email || ''}
              profile={activeProfile}
              selectedYear={selectedYear}
              entries={visibleEntries}
              carBazars={carBazars}
              partsCatalog={parts}
              serviceReminders={serviceReminders}
              staffMembers={staff}
              garageMembers={garageMembers}
              openFormInitially={openNewEntryForm && effectivePerms.actions.entries.create}
              editTarget={editTarget}
              prefillCustomer={entryPrefill}
              onClearPrefill={() => setEntryPrefill(null)}
              canCreate={effectivePerms.actions.entries.create}
              canEdit={canEdit}
              onRequestAdminUnlock={isRealGarageAdmin ? requestAdminUnlock : undefined}
              onEntryCreated={triggerSyncOnNewEntry}
              onClearEditTarget={() => {
                setEditTarget(null);
                setOpenNewEntryForm(false);
              }}
              onSelectEntry={(e) => openEntryDetail(e.id)}
              onDirtyChange={setEntryDirty}
              saveActionRef={entrySaveRef}
              onRequestCloseForm={(closeFn) => {
                pendingNavActionRef.current = closeFn;
                setUnsavedConfirmOpen(true);
              }}
              onToast={showToast}
              hasMoreEntries={hasMoreEntries}
              loadingMoreEntries={loadingMoreEntries}
              onLoadMoreEntries={handleLoadMoreEntries}
            />
          )}

          {tab === 'udhari' && canAccessTab('udhari', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <UdhariView
              lang={lang}
              uid={activeGarageId}
              userEmail={user.email || ''}
              profile={activeProfile}
              entries={visibleEntries}
              payments={payments}
              carBazars={carBazars}
              canReceivePayment={effectivePerms.actions.payments.receivePayment}
              canExport={effectivePerms.actions.reports.exportPdfExcel}
              onSelectEntry={(e) => openEntryDetail(e.id)}
              onOpenCarBazar={() => navigate('carBazar')}
              onClose={handleHeaderClose}
              onToast={showToast}
            />
          )}

          {tab === 'generalCustomers' &&
            canAccessTab('generalCustomers', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
              <GeneralCustomersView
                lang={lang}
                profile={activeProfile}
                entries={visibleEntries}
                perms={effectivePerms}
                isAdmin={isSuperAdmin || isRealGarageAdmin}
                onSelectEntry={(e) => openEntryDetail(e.id)}
                onOpenNewEntryWithCustomer={(prefill) => {
                  if (!effectivePerms.actions.entries.create) {
                    showToast(
                      lang === 'hi'
                        ? 'नई एंट्री बनाने की अनुमति नहीं है। Admin से संपर्क करें।'
                        : 'You do not have permission to create entries.'
                    );
                    return;
                  }
                  pushHistoryStep(tab, null);
                  pushRealHistoryGuard();
                  setEditTarget(null);
                  setEntryPrefill(prefill);
                  setOpenNewEntryForm(true);
                  setTab('entry');
                }}
                onClose={handleHeaderClose}
              />
            )}

          {tab === 'carBazar' && canAccessTab('carBazar', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <CarBazarView
              lang={lang}
              uid={activeGarageId}
              userEmail={user.email || ''}
              profile={activeProfile}
              carBazars={carBazars}
              entries={visibleEntries}
              payments={payments}
              canCreate={effectivePerms.actions.carBazar.create}
              canEdit={effectivePerms.actions.carBazar.edit}
              canDelete={effectivePerms.actions.carBazar.delete}
              canReceivePayment={effectivePerms.actions.payments.receivePayment}
              canExport={effectivePerms.actions.reports.exportPdfExcel}
              onRequestAdminUnlock={isRealGarageAdmin ? requestAdminUnlock : undefined}
              onSelectEntry={(e) => openEntryDetail(e.id)}
              onClose={handleHeaderClose}
              onToast={showToast}
            />
          )}

          {tab === 'search' && canAccessTab('search', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <SearchView
              lang={lang}
              uid={activeGarageId}
              allowDelivered={isRealGarageAdmin || accessFlags.canViewDeliveredVehicles}
              entries={visibleEntries}
              perms={effectivePerms}
              isAdmin={isAdmin}
              serverToday={serverToday}
              onSelectEntry={(e) => openEntryDetail(e.id)}
            />
          )}

          {tab === 'reports' && canAccessTab('reports', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <ReportsView
              lang={lang}
              profile={activeProfile}
              entries={visibleEntries}
              payments={payments}
              carBazars={carBazars}
              canExport={effectivePerms.actions.reports.exportPdfExcel}
              hasMoreEntries={hasMoreEntries}
              hasMorePayments={hasMorePayments}
              loadingMore={loadingMoreEntries || loadingMorePayments}
              onLoadMoreData={() => {
                if (hasMoreEntries) void handleLoadMoreEntries();
                if (hasMorePayments) void handleLoadMorePayments();
              }}
            />
          )}

          {tab === 'parts' && canAccessTab('parts', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <PartsView
              lang={lang}
              uid={activeGarageId}
              parts={parts}
              canCreate={effectivePerms.actions.parts.create}
              canEdit={effectivePerms.actions.parts.edit}
              canDelete={effectivePerms.actions.parts.delete}
              onClose={handleHeaderClose}
              onToast={showToast}
            />
          )}

          {tab === 'serviceReminders' && canAccessTab('serviceReminders', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <ServiceReminderView
              lang={lang}
              uid={activeGarageId}
              profile={activeProfile}
              reminders={serviceReminders}
              canCreateEntry={effectivePerms.actions.entries.create}
              canEdit={canEdit}
              canDelete={canDelete}
              onOpenNewEntryWithVehicle={(prefill) => {
                if (!effectivePerms.actions.entries.create) {
                  showToast(
                    lang === 'hi'
                      ? 'नई एंट्री बनाने की अनुमति नहीं है। Admin से संपर्क करें।'
                      : 'You do not have permission to create entries.'
                  );
                  return;
                }
                pushHistoryStep(tab, null);
                pushRealHistoryGuard();
                setEditTarget(null);
                setEntryPrefill(prefill);
                setOpenNewEntryForm(true);
                setTab('entry');
              }}
              onClose={handleHeaderClose}
              onToast={showToast}
            />
          )}

          {tab === 'phoneBook' && canAccessTab('phoneBook', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <PhoneBookView
              lang={lang}
              entries={visibleEntries}
              carBazars={carBazars}
              onClose={handleHeaderClose}
            />
          )}

          {tab === 'backup' && canAccessTab('backup', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <BackupView
              lang={lang}
              uid={activeGarageId}
              profile={activeProfile}
              entries={entries}
              payments={payments}
              carBazars={carBazars}
              parts={parts}
              backups={backups}
              canBackup={effectivePerms.actions.backup.backupDrive}
              canRestore={effectivePerms.actions.backup.restoreDrive}
              canDeleteDriveFile={effectivePerms.actions.backup.deleteDriveFile}
              canExport={effectivePerms.actions.reports.exportPdfExcel}
              canDelete={effectivePerms.actions.backup.deleteDriveFile}
              needsEmailVerification={isEmailProvider && !user.emailVerified}
              onResendVerification={async () => {
                await resendVerificationEmail();
                showToast(lang === 'hi' ? 'वेरिफिकेशन ईमेल भेजा गया।' : 'Verification email sent.');
              }}
              onRequestAdminUnlock={isRealGarageAdmin ? requestAdminUnlock : undefined}
              onClose={handleHeaderClose}
              onToast={showToast}
              hasMoreBackups={hasMoreBackups}
              loadingMoreBackups={loadingMoreBackups}
              onLoadMoreBackups={handleLoadMoreBackups}
            />
          )}

          {tab === 'recycleBin' && canAccessTab('recycleBin', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <RecycleBinView
              lang={lang}
              uid={activeGarageId}
              userEmail={user.email || ''}
              entries={entries}
              carBazars={carBazars}
              canRestore={effectivePerms.actions.recycleBin.restore}
              canPermanentDelete={effectivePerms.actions.recycleBin.permanentDelete}
              canDelete={effectivePerms.actions.recycleBin.permanentDelete}
              needsEmailVerification={isEmailProvider && !user.emailVerified}
              onResendVerification={async () => {
                await resendVerificationEmail();
                showToast(lang === 'hi' ? 'वेरिफिकेशन ईमेल भेजा गया।' : 'Verification email sent.');
              }}
              onRequestAdminUnlock={isRealGarageAdmin ? requestAdminUnlock : undefined}
              onClose={handleHeaderClose}
              onToast={showToast}
            />
          )}

          {tab === 'settings' && canAccessTab('settings', effectivePerms, isSuperAdmin, isRealGarageAdmin) && (
            <SettingsView
              lang={lang}
              theme={theme}
              uid={activeGarageId}
              actorUid={user.uid}
              actorEmail={user.email || ''}
              profile={activeProfile}
              staff={staff}
              activeRole={isRealGarageAdmin ? activeRole : 'Employee'}
              onChangeRole={isRealGarageAdmin ? setActiveRole : undefined}
              onRequestAdminUnlock={isRealGarageAdmin ? requestAdminUnlock : undefined}
              isEmailProvider={isEmailProvider}
              emailVerified={user.emailVerified}
              isSuperAdmin={isSuperAdmin}
              isRealGarageAdmin={isRealGarageAdmin}
              canManageGarageSettings={effectivePerms.actions.settings.manageGarageSettings}
              canAccessGarageSettingsPage={effectivePerms.pages.settings}
              account={account}
              roleLabel={userRoleLabel}
              accountStatusLabel={accountStatusLabel}
              garageRecord={garageRecord}
              garageMembers={garageMembers}
              memberPermsMap={memberPermsMap}
              accessSchedule={accessSchedule}
              themeWallpaper={themeWallpaper}
              themeOverlay={themeOverlay}
              driveConnected={Boolean(getDriveAccessToken())}
              activeSubPage={settingsSubPage}
              onSubPageChange={handleSettingsSubPageChange}
              onNavigate={navigate}
              onOpenLegal={openLegal}
              onClose={handleHeaderClose}
              onSignOut={() => signOutUser()}
              onRefreshAuthUser={async () => {
                const reloaded = await reloadCurrentUser();
                if (reloaded) setUser(reloaded);
                setAuthRefreshTick((n) => n + 1);
              }}
              onResendVerification={async () => {
                await resendVerificationEmail();
              }}
              onSaveAppSettings={handleSaveAppSettings}
              onToast={showToast}
              billingAccount={isRealGarageAdmin ? billingAccount : null}
              serverNowMs={serverNowMs}
              onOpenPayment={
                isRealGarageAdmin && !isSuperAdmin
                  ? () => {
                      pushRealHistoryGuard();
                      setPaymentModalOpen(true);
                    }
                  : undefined
              }
              paymentLocker={paymentLocker}
              lockerUnlocked={lockerUnlocked}
              onLockLocker={() => setLockerUnlocked(false)}
              onUnlockLocker={() => setLockerUnlocked(true)}
              onLockerConfigUpdated={setPaymentLocker}
            />
          )}

          {tab === 'userGuide' && (
            <UserGuideView
              lang={lang}
              garageName={activeProfile.garageName || account?.garageName || ''}
              onNavigate={navigate}
              onClose={handleHeaderClose}
              onToast={showToast}
            />
          )}

          {tab === 'legal' && (() => {
            const prevStep = [...navHistoryRef.current]
              .reverse()
              .find((step) => step.tab !== 'legal');
            const backLbl =
              prevStep?.tab === 'settings'
                ? lang === 'hi'
                  ? 'सेटिंग्स पर लौटें'
                  : 'Back to Settings'
                : prevStep?.tab === 'dashboard'
                ? lang === 'hi'
                  ? 'डैशबोर्ड पर लौटें'
                  : 'Back to Dashboard'
                : lang === 'hi'
                ? 'वापस जाएं'
                : 'Back';
            return (
              <LegalCenterView
                lang={lang}
                initialTab={legalSectionTab}
                platformConfig={platformConfig}
                onBack={handleHeaderClose}
                backLabel={backLbl}
                onNavigate={navigate}
                onToast={showToast}
                authUser={{
                  uid: user.uid,
                  email: user.email || '',
                  displayName: account?.displayName?.trim() || user.displayName || '',
                  garageId: activeGarageId,
                  garageName: activeProfile.garageName || account?.garageName || '',
                  role: isRealGarageAdmin ? 'admin' : 'user',
                  isSuperAdmin,
                }}
              />
            );
          })()}

          {tab === 'about' && <AboutUsView lang={lang} onClose={handleHeaderClose} />}

          {tab === 'contact' && (
            <ContactUsView lang={lang} platformConfig={platformConfig} onClose={handleHeaderClose} />
          )}
        </main>

        {/* Mobile More Drawer — Vertical Light Purple Menu (Exact 1-9 Order) */}
        {mobileMenuOpen && (
          <div
            className="lg:hidden fixed inset-0 z-50 bg-black/50 flex items-end no-print"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className="w-full max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white dark:bg-[#131A26] p-5 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 rounded-full bg-purple-200 dark:bg-purple-800 mx-auto" />
              <div className="flex items-center justify-between pb-1">
                <span className="font-bold text-base text-slate-900 dark:text-slate-100">{t.nav.more}</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-purple-100 dark:hover:bg-purple-900/50 cursor-pointer"
                  aria-label={t.common.close}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-col gap-2">
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => navigate('superAdmin')}
                    className={`w-full h-12 px-4 rounded-xl border flex items-center gap-3 text-sm font-bold transition-colors cursor-pointer ${
                      tab === 'superAdmin'
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200'
                    }`}
                  >
                    <ShieldCheck className="w-5 h-5 shrink-0" />
                    <span className="truncate flex-1 text-left">
                      {lang === 'hi' ? 'Super Admin पैनल' : 'Super Admin Panel'}
                    </span>
                    {pendingAccountsCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-bold font-mono tabular-nums">
                        {pendingAccountsCount}
                      </span>
                    )}
                  </button>
                )}

                {(
                  [
                    { id: 'udhari' as NavTab, label: t.nav.udhari, icon: WalletCards },
                    {
                      id: 'generalCustomers' as NavTab,
                      label: lang === 'hi' ? 'जनरल ग्राहक खाता' : 'General Customer A/C',
                      icon: Users,
                    },
                    { id: 'carBazar' as NavTab, label: t.nav.carBazar, icon: Building2 },
                    { id: 'parts' as NavTab, label: t.nav.parts, icon: ScanBarcode },
                    { id: 'serviceReminders' as NavTab, label: t.nav.serviceReminders, icon: BellRing },
                    { id: 'phoneBook' as NavTab, label: t.nav.phoneBook, icon: Contact },
                    { id: 'backup' as NavTab, label: t.nav.backup, icon: CloudUpload },
                    { id: 'recycleBin' as NavTab, label: t.nav.recycleBin, icon: OpenTrashIcon },
                    { id: 'settings' as NavTab, label: t.nav.settings, icon: Settings },
                  ] as const
                )
                  .filter((item) => canAccessTab(item.id, effectivePerms, isSuperAdmin, isRealGarageAdmin))
                  .map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.id)}
                        className={`w-full h-12 px-4 rounded-xl border flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-purple-200 dark:bg-purple-900/80 border-purple-400 dark:border-purple-500 text-slate-900 dark:text-white'
                            : 'bg-purple-100 dark:bg-purple-950/50 border-purple-200 dark:border-purple-800/70 text-slate-900 dark:text-slate-100 hover:bg-purple-200 dark:hover:bg-purple-900/60 active:bg-purple-300'
                        }`}
                      >
                        <Icon className="w-5 h-5 shrink-0 text-slate-900 dark:text-purple-200" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}

                {/* 7. Admin · Lock (Garage Admins only) */}
                {isRealGarageAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      if (isAdmin) setActiveRole('Employee');
                      else requestAdminUnlock();
                    }}
                    className="w-full h-12 px-4 rounded-xl border bg-purple-100 dark:bg-purple-950/50 border-purple-200 dark:border-purple-800/70 hover:bg-purple-200 dark:hover:bg-purple-900/60 active:bg-purple-300 text-slate-900 dark:text-slate-100 flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <Lock className="w-5 h-5 shrink-0 text-slate-900 dark:text-purple-200" />
                    <span className="truncate">
                      {activeRole} · {isAdmin ? (lang === 'hi' ? 'लॉक करें' : 'Lock') : t.settings.unlockAdmin}
                    </span>
                  </button>
                )}

                {/* 8. User Guide, About Us & Contact Us */}
                {(
                  [
                    { id: 'userGuide' as NavTab, label: lang === 'hi' ? 'यूज़र गाइड' : 'User Guide', icon: BookOpen },
                    { id: 'legal' as NavTab, label: lang === 'hi' ? 'नीतियाँ व सुरक्षा' : 'Legal & Privacy', icon: FileText },
                    { id: 'about' as NavTab, label: lang === 'hi' ? 'हमारे बारे में' : 'About Us', icon: Info },
                    { id: 'contact' as NavTab, label: lang === 'hi' ? 'संपर्क करें' : 'Contact Us', icon: PhoneCall },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full h-12 px-4 rounded-xl border flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-purple-200 dark:bg-purple-900/80 border-purple-400 dark:border-purple-500 text-slate-900 dark:text-white'
                          : 'bg-purple-100 dark:bg-purple-950/50 border-purple-200 dark:border-purple-800/70 text-slate-900 dark:text-slate-100 hover:bg-purple-200 dark:hover:bg-purple-900/60 active:bg-purple-300'
                      }`}
                    >
                      <Icon className="w-5 h-5 shrink-0 text-slate-900 dark:text-purple-200" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-1">
                <PWAInstallButton lang={lang} fullWidth />
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    signOutUser();
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-red-200 dark:border-red-900/80 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50 text-xs font-semibold transition-colors cursor-pointer"
                  aria-label={t.auth.logout}
                  title={t.auth.logout}
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>{t.auth.logout}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Entry Detail Modal */}
      <EntryDetailModal
        entry={selectedEntry}
        payments={payments}
        editHistory={isAdmin || accessFlags.canViewAuditLogs ? editHistory : []}
        profile={activeProfile}
        lang={lang}
        uid={activeGarageId}
        userEmail={user.email || ''}
        currentUserUid={user.uid}
        currentUserName={account?.displayName?.trim() || user.displayName?.trim() || user.email?.split('@')[0] || 'User'}
        currentUserRole={userRoleLabel}
        perms={effectivePerms}
        isAdmin={isAdmin}
        serverToday={serverToday}
        canEdit={canEdit}
        canDelete={canDelete}
        canAddParts={isAdmin || accessFlags.canAddParts}
        canViewAuditLogs={isAdmin || accessFlags.canViewAuditLogs}
        canReceivePayment={effectivePerms.actions.payments.receivePayment}
        canReversePayment={effectivePerms.actions.payments.reversePayment}
        canExport={effectivePerms.actions.reports.exportPdfExcel}
        onRequestAdminUnlock={isRealGarageAdmin ? requestAdminUnlock : undefined}
        onClose={() => setSelectedEntryId(null)}
        onEdit={(e) => {
          pushHistoryStep(tab, tab === 'settings' ? settingsSubPage : null, false);
          pushRealHistoryGuard();
          setEditTarget(e);
          setTab('entry');
        }}
        onToast={showToast}
      />

      {/* Admin PIN Unlock Modal */}
      {pinModalOpen && (() => {
        const remainingMs = Math.max(0, pinLockedUntil - pinNowTick);
        const isLocked = remainingMs > 0;
        const countdown = formatLockCountdown(remainingMs);
        return (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 no-print">
            <form
              onSubmit={handleUnlockSubmit}
              className="w-full max-w-xs rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
            >
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.settings.unlockAdmin}</h3>
              <p className="text-xs text-slate-500">{t.settings.adminPin}</p>
              <input
                type="password"
                inputMode="numeric"
                autoFocus={!isLocked}
                disabled={isLocked}
                maxLength={4}
                value={unlockPin}
                onChange={(e) => setUnlockPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2.5 text-center text-lg font-mono tracking-[0.5em] disabled:opacity-50"
              />
              {isLocked ? (
                <p className="text-xs font-semibold text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2 leading-relaxed">
                  {lang === 'hi'
                    ? `5 बार गलत PIN डालने के कारण लॉक है। कृपया ${countdown} बाद पुनः प्रयास करें।`
                    : `Locked after 5 wrong attempts. Please try again in ${countdown}.`}
                </p>
              ) : (
                unlockError && <p className="text-xs text-red-600">{unlockError}</p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPinModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isLocked || unlockPin.length < 4}
                  className="px-4 py-2 rounded-lg bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {t.settings.unlockAdmin}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Exit Confirmation Dialog (Android Back from Dashboard) */}
      {exitConfirmOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 no-print"
          onClick={() => setExitConfirmOpen(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'hi' ? 'GK Auto Ledger से बाहर निकलें?' : 'Exit GK Auto Ledger?'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {lang === 'hi'
                  ? 'क्या आप वाकई ऐप बंद करना चाहते हैं?'
                  : 'Are you sure you want to exit the application?'}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setExitConfirmOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                {lang === 'hi' ? 'नहीं' : 'No'}
              </button>
              <button
                type="button"
                onClick={handleConfirmExit}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'hi' ? 'हाँ' : 'Yes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Entry Changes Confirmation Dialog */}
      {unsavedConfirmOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 no-print"
          onClick={() => {
            if (unsavedSaving) return;
            setUnsavedConfirmOpen(false);
            pendingNavActionRef.current = null;
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'hi' ? 'बदलाव सेव नहीं हुए हैं' : 'Unsaved Entry Changes'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {lang === 'hi'
                  ? 'एंट्री फॉर्म में कुछ बदलाव अभी सेव नहीं किए गए हैं। क्या आप सेव करके बाहर जाना चाहते हैं?'
                  : 'You have unsaved changes in the entry form. Save your changes before leaving?'}
              </p>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                disabled={unsavedSaving}
                onClick={async () => {
                  const saveFn = entrySaveRef.current;
                  if (!saveFn) {
                    setUnsavedConfirmOpen(false);
                    return;
                  }
                  setUnsavedSaving(true);
                  try {
                    const ok = await saveFn();
                    const fn = pendingNavActionRef.current;
                    pendingNavActionRef.current = null;
                    setUnsavedConfirmOpen(false);
                    if (ok) {
                      setEntryDirty(false);
                      fn?.();
                    }
                  } finally {
                    setUnsavedSaving(false);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {unsavedSaving
                  ? lang === 'hi' ? 'सेव हो रहा है...' : 'Saving...'
                  : lang === 'hi' ? 'सेव करें (Save & Leave)' : 'Save & Leave'}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={unsavedSaving}
                  onClick={() => {
                    setUnsavedConfirmOpen(false);
                    pendingNavActionRef.current = null;
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  {lang === 'hi' ? 'यहीं रुकें' : 'Stay'}
                </button>
                <button
                  type="button"
                  disabled={unsavedSaving}
                  onClick={() => {
                    setUnsavedConfirmOpen(false);
                    const fn = pendingNavActionRef.current;
                    pendingNavActionRef.current = null;
                    setEntryDirty(false);
                    fn?.();
                  }}
                  className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {lang === 'hi' ? 'छोड़कर जाएं' : 'Discard & Leave'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-4 lg:bottom-6 right-4 left-4 sm:left-auto z-[60] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-3 text-sm font-medium shadow-lg no-print pb-safe">
          {toast}
        </div>
      )}

      {/* Screenshot & Capture Guard — ONLY for Staff (User), NEVER for Admin or Super Admin */}
      {isStaffScreenProtected && (
        <ScreenGuard
          lang={lang}
          watermarkLabel={account?.displayName || account?.email || account?.phone || user?.email || 'Staff User'}
          onWarn={showToast}
        />
      )}

      {/* Manual Gated QR Payment Modal for Garage Admins */}
      {isRealGarageAdmin && !isSuperAdmin && billingAccount && (
        <PaymentQrModal
          open={paymentModalOpen}
          lang={lang}
          billing={billingAccount}
          platformConfig={platformConfig}
          myRequests={myPaymentRequests}
          myReceipts={myPaymentReceipts}
          serverNowMs={serverNowMs}
          onClose={() => setPaymentModalOpen(false)}
          onToast={showToast}
        />
      )}

      <PaymentLockerModal
        open={lockerModalOpen}
        lang={lang}
        garageId={activeGarageId}
        actorUid={user.uid}
        actorEmail={user.email || ''}
        isAdmin={isSuperAdmin || isRealGarageAdmin}
        config={paymentLocker}
        onClose={() => setLockerModalOpen(false)}
        onUnlocked={() => setLockerUnlocked(true)}
        onConfigUpdated={setPaymentLocker}
        onToast={showToast}
      />

      <OfflineIndicator lang={lang} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
