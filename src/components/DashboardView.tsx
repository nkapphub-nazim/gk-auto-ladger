import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  ArrowRight,
  BellRing,
  Building2,
  CarFront,
  ChevronRight,
  FilePlus2,
  Lock,
  MessageCircle,
  Phone,
  Search,
  Settings,
  Unlock,
  User,
  UserPlus,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import type {
  CarBazarAccount,
  CustomerType,
  EntryVehiclePrefill,
  GarageProfile,
  Language,
  NavTab,
  PaymentLockerConfig,
  PaymentTransaction,
  ServiceReminder,
  UserPermissions,
  VehicleEntry,
  VehicleStatus,
} from '../types/garage';
import { formatDateDisplay, formatINR, getStrings, paymentModeLabels, statusLabels, todayISO } from '../lib/i18n';
import { FormLegend, OptionalTag, RequiredMark } from './FormFieldHelpers';
import { WhatsAppConfirmModal } from './WhatsAppConfirmModal';
import {
  getAccessFlags,
  isEntryVisibleToRole,
  maskEntryForRole,
} from '../lib/permissions';
import { computeCarBazarLedger, recordReminderSent, saveCarBazarAccount } from '../lib/garageStore';
import {
  buildServiceReminderWhatsAppUrl,
  getDaysDeltaFromDue,
  getEffectiveDueDate,
  getReminderLiveState,
  isCurrentMonthAlert,
} from '../lib/serviceReminder';
import { buildGeneralCustomerAccounts } from '../lib/generalCustomers';
import { normalizeIndianPhone } from '../lib/exportService';
import { useBackHandler } from '../lib/backStack';
import {
  loadSavedSortKey,
  saveSortKey,
  sortEntries,
  type EntrySortKey,
} from '../lib/entrySort';
import { EntrySortSelect } from './EntrySortSelect';

interface DashboardViewProps {
  lang: Language;
  uid: string;
  userDisplayName: string;
  userEmail: string;
  userPhone: string;
  userRoleLabel?: string;
  accountStatusLabel?: string;
  garageName?: string;
  userPhotoUrl?: string;
  selectedYear: number | 'all';
  entries: VehicleEntry[];
  payments: PaymentTransaction[];
  carBazars: CarBazarAccount[];
  serviceReminders?: ServiceReminder[];
  profile?: GarageProfile;
  perms?: UserPermissions;
  isAdmin?: boolean;
  serverToday?: string;
  onNavigate: (tab: NavTab) => void;
  onOpenNewEntry: () => void;
  onOpenNewEntryWithCustomer: (prefill: EntryVehiclePrefill) => void;
  onSelectEntry: (entry: VehicleEntry) => void;
  onToast: (msg: string) => void;
  paymentLocker?: PaymentLockerConfig;
  lockerUnlocked?: boolean;
  canUnlockLocker?: boolean;
  onRequestLockerUnlock?: () => void;
  onLockLocker?: () => void;
  onToggleLockerEnabled?: (next: boolean) => void;
  onOpenLockerSettings?: () => void;
  serverAggregates?: import('../lib/garageStore').DashboardServerAggregates | null;
  hasMoreEntries?: boolean;
}

type DrilldownKey =
  | 'todayEntries'
  | 'todayBilling'
  | 'todayCollected'
  | 'todayDue'
  | 'totalVehicles'
  | 'totalDue'
  | 'generalDue'
  | 'carBazarDue'
  | 'inWorkshop'
  | 'deliveredMonth';

const MONTH_NAMES_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES_HI = ['जन', 'फर', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुल', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'];
const FULL_MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const FULL_MONTHS_HI = [
  'जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून',
  'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर',
];

const WORKSHOP_STATUSES: VehicleStatus[] = ['Pending', 'In Repair', 'Ready'];

function isInWorkshopStatus(status: VehicleStatus): boolean {
  return status === 'Pending' || status === 'In Repair' || status === 'Ready';
}

function getStatusTextClass(status: VehicleStatus): string {
  if (status === 'Delivered') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'Ready') return 'text-blue-700 dark:text-blue-400';
  if (status === 'In Repair') return 'text-amber-700 dark:text-amber-400';
  return 'text-slate-600 dark:text-slate-300';
}

function getUserInitials(name: string, fallback: string): string {
  const src = (name || fallback || 'G').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  lang,
  uid,
  userDisplayName,
  userEmail,
  userPhone,
  userRoleLabel,
  accountStatusLabel,
  garageName,
  userPhotoUrl,
  selectedYear,
  entries,
  payments,
  carBazars,
  serviceReminders = [],
  profile,
  perms,
  isAdmin = true,
  serverToday,
  onNavigate,
  onOpenNewEntry,
  onOpenNewEntryWithCustomer,
  onSelectEntry,
  onToast,
  paymentLocker,
  lockerUnlocked = false,
  canUnlockLocker = false,
  onRequestLockerUnlock,
  onLockLocker,
  onToggleLockerEnabled,
  onOpenLockerSettings,
  serverAggregates = null,
  hasMoreEntries = false,
}) => {
  const t = getStrings(lang);
  const today = serverToday || todayISO();
  const currentMonth = today.slice(0, 7); // YYYY-MM based on local calendar month
  const [curYearNum, curMonthNum] = currentMonth.split('-').map(Number);
  const currentMonthLabel = `${(lang === 'hi' ? FULL_MONTHS_HI : FULL_MONTHS_EN)[(curMonthNum || 1) - 1]} ${curYearNum}`;

  const accessFlags = perms && !isAdmin ? getAccessFlags(perms) : null;
  const allowDelivered = isAdmin || !accessFlags || accessFlags.canViewDeliveredVehicles;
  const allowBill = isAdmin || !accessFlags || accessFlags.canViewBillAmount;
  const allowPaid = isAdmin || !accessFlags || accessFlags.canViewPaidAmount;
  const allowDue = isAdmin || !accessFlags || accessFlags.canViewDueAmount;
  const todayScopeOnly = !isAdmin && accessFlags?.financialDateScope === 'today';
  const allowHistoricalDue = allowDue && !todayScopeOnly;
  const allowChart = !todayScopeOnly && (allowBill || allowPaid);
  const allowUdhariNav = isAdmin || !perms || perms.pages.udhari;
  const allowGeneralCustomersNav =
    isAdmin || !perms || perms.pages.dashboard || perms.pages.udhari || perms.pages.search;
  const allowCarBazarNav = isAdmin || !perms || (perms.pages.carBazar && perms.actions.carBazar.view);

  const lockerEnabled = Boolean(paymentLocker?.enabled);
  const isLockerLocked = lockerEnabled && !lockerUnlocked;
  const userCanUnlockLocker = isAdmin || Boolean(canUnlockLocker);
  const lockerModeLabel =
    paymentLocker?.autoLockMode === 'on_leave'
      ? lang === 'hi'
        ? 'ऑटो (ऐप छोड़ने पर)'
        : 'Auto on leave'
      : paymentLocker?.autoLockMode === 'timer'
      ? lang === 'hi'
        ? `ऑटो (${paymentLocker.autoLockMinutes} मि.)`
        : `Auto (${paymentLocker.autoLockMinutes}m)`
      : lang === 'hi'
      ? 'मैनुअल'
      : 'Manual';

  const handleLockedPaymentClick = () => {
    if (userCanUnlockLocker) {
      onRequestLockerUnlock?.();
    } else {
      onToast(
        lang === 'hi'
          ? 'पेमेंट लॉकर लॉक है। इसे खोलने के लिए Admin से अनुमति या PIN लें।'
          : 'Payment Locker is locked. Ask your Admin for access.'
      );
    }
  };

  // Active logged-in Firebase user identity (email intentionally hidden from Dashboard card; shown in Profile Setting)
  const cleanName = userDisplayName.trim();
  const contactIdentity = userEmail.trim() || userPhone.trim();
  const primaryIdentity = cleanName || (lang === 'hi' ? 'उपयोगकर्ता' : 'User');
  const displayGarageName =
    (garageName || profile?.garageName || '').trim() ||
    (lang === 'hi' ? 'गैराज का नाम सेट नहीं है' : 'Garage name not set');
  const displayRole = (userRoleLabel || 'USER').toUpperCase();
  const displayStatus =
    accountStatusLabel || (lang === 'hi' ? 'सक्रिय खाता' : 'Active Account');
  const roleBadgeClass = displayRole.includes('SUPER')
    ? 'text-purple-700 dark:text-purple-300'
    : displayRole.includes('ADMIN')
    ? 'text-blue-700 dark:text-blue-400'
    : 'text-emerald-700 dark:text-emerald-400';

  // Drill-down modal state for clickable Dashboard cards
  const [drilldown, setDrilldown] = useState<DrilldownKey | null>(null);
  const [drillSearch, setDrillSearch] = useState('');
  const [drillStatusFilter, setDrillStatusFilter] = useState<'ALL' | VehicleStatus>('ALL');
  const [recentSort, setRecentSort] = useState<EntrySortKey>(() =>
    loadSavedSortKey('dashboard_recent', 'date_desc')
  );
  const [drillSort, setDrillSort] = useState<EntrySortKey>('date_desc');
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [waConfirm, setWaConfirm] = useState<{
    reminder: ServiceReminder;
    url: string;
  } | null>(null);

  const reminderStats = useMemo(() => {
    const alerting = serviceReminders
      .filter((r) => isCurrentMonthAlert(r, today))
      .sort((a, b) => getEffectiveDueDate(a).localeCompare(getEffectiveDueDate(b)));
    let overdue = 0;
    let dueSoon = 0;
    for (const r of alerting) {
      const live = getReminderLiveState(r, today);
      if (live === 'overdue') overdue++;
      else if (live === 'due_soon') dueSoon++;
    }
    return { alerting, overdue, dueSoon };
  }, [serviceReminders, today]);

  // Quick Create Customer Account modal (Car Bazar or General Customer)
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accType, setAccType] = useState<CustomerType>('CarBazar');
  const [accName, setAccName] = useState('');
  const [accOwner, setAccOwner] = useState('');
  const [accPhone, setAccPhone] = useState('');
  const [accAddress, setAccAddress] = useState('');
  const [accOpening, setAccOpening] = useState('0');
  const [accNotes, setAccNotes] = useState('');
  const [savingAcc, setSavingAcc] = useState(false);

  useBackHandler(Boolean(drilldown), () => setDrilldown(null));
  useBackHandler(reminderModalOpen, () => setReminderModalOpen(false));
  useBackHandler(accountModalOpen, () => {
    if (!savingAcc) setAccountModalOpen(false);
  });

  const openDrilldown = (key: DrilldownKey, initialStatus: 'ALL' | VehicleStatus = 'ALL') => {
    const isPaymentKey =
      key === 'todayBilling' ||
      key === 'todayCollected' ||
      key === 'todayDue' ||
      key === 'totalDue' ||
      key === 'generalDue' ||
      key === 'carBazarDue';
    if (isLockerLocked && isPaymentKey) {
      handleLockedPaymentClick();
      return;
    }
    setDrillSearch('');
    setDrillStatusFilter(initialStatus);
    const defaultKey: EntrySortKey = key === 'deliveredMonth' ? 'delivery_desc' : 'date_desc';
    setDrillSort(loadSavedSortKey(`dashboard_drill_${key}`, defaultKey));
    setDrilldown(key);
  };

  const canSortByAmount = allowBill && !isLockerLocked && !todayScopeOnly;
  const canSortByDue = allowDue && !isLockerLocked && !todayScopeOnly;

  const handleChangeRecentSort = (next: EntrySortKey) => {
    setRecentSort(next);
    saveSortKey('dashboard_recent', next);
  };

  const handleChangeDrillSort = (next: EntrySortKey) => {
    setDrillSort(next);
    if (drilldown) {
      saveSortKey(`dashboard_drill_${drilldown}`, next);
    }
  };

  const effectiveRecentSort: EntrySortKey =
    (recentSort === 'amount_desc' || recentSort === 'amount_asc') && !canSortByAmount
      ? 'date_desc'
      : recentSort === 'due_desc' && !canSortByDue
      ? 'date_desc'
      : recentSort;

  const effectiveDrillSort: EntrySortKey =
    (drillSort === 'amount_desc' || drillSort === 'amount_asc') && !canSortByAmount
      ? drilldown === 'deliveredMonth'
        ? 'delivery_desc'
        : 'date_desc'
      : drillSort === 'due_desc' && !canSortByDue
      ? 'date_desc'
      : drillSort;

  const resetAccModal = () => {
    setAccName('');
    setAccOwner('');
    setAccPhone('');
    setAccAddress('');
    setAccOpening('0');
    setAccNotes('');
  };

  const handleOpenAccountModal = (type: CustomerType) => {
    resetAccModal();
    setAccType(type);
    setAccountModalOpen(true);
  };

  const handleCreateAccount = async (e: React.FormEvent, goToEntry = false) => {
    e.preventDefault();
    if (accType === 'General') {
      const name = accOwner.trim();
      if (!name) return;
      setAccountModalOpen(false);
      onOpenNewEntryWithCustomer({
        customerType: 'General',
        ownerName: name,
        contactNumber: accPhone.trim(),
        address: accAddress.trim(),
      });
      resetAccModal();
      return;
    }

    const bazarName = accName.trim();
    if (!bazarName) return;
    setSavingAcc(true);
    try {
      const newId = await saveCarBazarAccount(
        uid,
        {
          name: bazarName,
          ownerName: accOwner.trim(),
          contactNumber: accPhone.trim(),
          address: accAddress.trim(),
          openingBalance: Number(accOpening) || 0,
          openingBalanceDate: today,
          notes: accNotes.trim(),
        },
        undefined,
        userEmail
      );
      setAccountModalOpen(false);
      onToast(
        lang === 'hi'
          ? `डीलर खाता "${bazarName}" सफलतापूर्वक बन गया!`
          : `Dealer Account "${bazarName}" created!`
      );
      if (goToEntry) {
        onOpenNewEntryWithCustomer({
          customerType: 'CarBazar',
          carBazarId: newId,
          ownerName: accOwner.trim() || bazarName,
          contactNumber: accPhone.trim(),
          address: accAddress.trim(),
        });
      }
      resetAccModal();
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setSavingAcc(false);
    }
  };

  const metrics = useMemo(() => {
    const activeEntries = entries
      .filter((e) => !e.isDeleted)
      .filter((e) => (isAdmin || !perms ? true : isEntryVisibleToRole(e, perms, false)))
      .map((e) => (isAdmin || !perms ? e : maskEntryForRole(e, perms, { isAdmin: false, serverToday: today }).entry));
    const activePayments = allowPaid ? payments.filter((p) => !p.isReversed) : [];

    const yearEntries =
      selectedYear === 'all' ? activeEntries : activeEntries.filter((e) => e.year === selectedYear);

    const todayEntriesList = activeEntries
      .filter((e) => e.entryDate === today)
      .sort((a, b) => b.billNumber - a.billNumber);
    const todayBilling = todayEntriesList.reduce((s, e) => s + e.billAmount, 0);
    const todayDueList = todayEntriesList.filter((e) => e.dueAmount > 0);
    const todayDue = todayDueList.reduce((s, e) => s + e.dueAmount, 0);
    const todayPaymentsList = activePayments
      .filter((p) => p.paymentDate === today)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const todayCollected = todayPaymentsList.reduce((s, p) => s + p.amount, 0);

    const totalVehiclesList = [...yearEntries].sort(
      (a, b) => b.entryDate.localeCompare(a.entryDate) || b.billNumber - a.billNumber
    );
    const totalVehicles = totalVehiclesList.length;

    const generalDueList = activeEntries
      .filter((e) => e.customerType === 'General' && e.dueAmount > 0)
      .sort((a, b) => b.dueAmount - a.dueAmount || b.entryDate.localeCompare(a.entryDate));
    const generalDue = generalDueList.reduce((s, e) => s + e.dueAmount, 0);

    // Car Bazar due strictly uses ledger closing balance across all active Car Bazar accounts
    const carBazarDueAccounts = carBazars
      .filter((cb) => !cb.isDeleted)
      .map((cb) => {
        const ledger = computeCarBazarLedger(cb, activeEntries, activePayments);
        return { account: cb, ...ledger };
      })
      .filter((item) => item.closingBalance > 0)
      .sort((a, b) => b.closingBalance - a.closingBalance);

    const unassignedBazarDueList = activeEntries
      .filter((e) => e.customerType === 'CarBazar' && !e.carBazarId && e.dueAmount > 0)
      .sort((a, b) => b.dueAmount - a.dueAmount);

    const carBazarDueFromAccounts = carBazarDueAccounts.reduce((s, item) => s + item.closingBalance, 0);
    const unassignedBazarDue = unassignedBazarDueList.reduce((s, e) => s + e.dueAmount, 0);
    const carBazarDue = carBazarDueFromAccounts + unassignedBazarDue;
    const totalDue = generalDue + carBazarDue;

    // Strictly Pending, In Repair, Ready — NEVER includes Delivered
    const workshopList = activeEntries
      .filter((e) => isInWorkshopStatus(e.status))
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.billNumber - a.billNumber);
    const inWorkshop = workshopList.length;

    // Delivered Vehicles in Current Calendar Month — strictly by deliveryDate (YYYY-MM), resets on 1st of every month
    const deliveredCurrentMonthList = activeEntries
      .filter((e) => e.status === 'Delivered' && e.deliveryDate && e.deliveryDate.length >= 7 && e.deliveryDate.slice(0, 7) === currentMonth)
      .sort((a, b) => (b.deliveryDate || '').localeCompare(a.deliveryDate || '') || b.billNumber - a.billNumber);
    const deliveredCurrentMonth = deliveredCurrentMonthList.length;

    const deliveredMissingDateCount = activeEntries.filter(
      (e) => e.status === 'Delivered' && (!e.deliveryDate || e.deliveryDate.length < 7)
    ).length;

    const statusCounts = {
      Pending: yearEntries.filter((e) => e.status === 'Pending').length,
      'In Repair': yearEntries.filter((e) => e.status === 'In Repair').length,
      Ready: yearEntries.filter((e) => e.status === 'Ready').length,
      Delivered: yearEntries.filter((e) => e.status === 'Delivered').length,
    };

    const chartYear = selectedYear === 'all' ? new Date().getFullYear() : selectedYear;
    const months = lang === 'hi' ? MONTH_NAMES_HI : MONTH_NAMES_EN;
    const monthlyChart = months.map((label, idx) => {
      const mStr = `${chartYear}-${String(idx + 1).padStart(2, '0')}`;
      const billed = activeEntries
        .filter((e) => e.entryDate.startsWith(mStr))
        .reduce((s, e) => s + e.billAmount, 0);
      const collected = activePayments
        .filter((p) => p.paymentDate.startsWith(mStr))
        .reduce((s, p) => s + p.amount, 0);
      return { month: label, billed, collected };
    });

    const recent = sortEntries(totalVehiclesList, effectiveRecentSort).slice(0, 6);
    const generalMultiCarAccounts = buildGeneralCustomerAccounts(activeEntries);
    const generalMultiCarCount = generalMultiCarAccounts.length;
    const generalMultiCarDue = generalMultiCarAccounts.reduce((sum, a) => sum + a.totalDue, 0);

    const useServerTotals = Boolean(hasMoreEntries && serverAggregates);
    const resolvedTodayCount = useServerTotals && typeof serverAggregates?.todayCount === 'number'
      ? serverAggregates.todayCount
      : todayEntriesList.length;
    const resolvedTodayBilling = useServerTotals && typeof serverAggregates?.todayBilling === 'number'
      ? serverAggregates.todayBilling
      : todayBilling;
    const resolvedTodayDue = useServerTotals && typeof serverAggregates?.todayDue === 'number'
      ? serverAggregates.todayDue
      : todayDue;
    const resolvedTodayCollected = useServerTotals && typeof serverAggregates?.todayCollected === 'number'
      ? serverAggregates.todayCollected
      : todayCollected;
    const resolvedTotalVehicles = useServerTotals && typeof serverAggregates?.totalVehicles === 'number'
      ? serverAggregates.totalVehicles
      : totalVehicles;
    const resolvedInWorkshop = useServerTotals && typeof serverAggregates?.inWorkshop === 'number'
      ? serverAggregates.inWorkshop
      : inWorkshop;
    const resolvedDeliveredMonth = useServerTotals && typeof serverAggregates?.deliveredCurrentMonth === 'number'
      ? serverAggregates.deliveredCurrentMonth
      : deliveredCurrentMonth;
    const resolvedStatusCounts = useServerTotals && serverAggregates?.statusCounts
      ? serverAggregates.statusCounts
      : statusCounts;

    return {
      activeEntries,
      todayEntriesList,
      todayCount: resolvedTodayCount,
      todayBilling: resolvedTodayBilling,
      todayPaymentsList,
      todayCollected: resolvedTodayCollected,
      todayDueList,
      todayDue: resolvedTodayDue,
      totalVehiclesList,
      totalVehicles: resolvedTotalVehicles,
      totalDue,
      generalDueList,
      generalDue,
      generalMultiCarCount,
      generalMultiCarDue,
      carBazarDueAccounts,
      unassignedBazarDueList,
      carBazarDue,
      workshopList,
      inWorkshop: resolvedInWorkshop,
      deliveredCurrentMonthList,
      deliveredCurrentMonth: resolvedDeliveredMonth,
      deliveredMissingDateCount,
      statusCounts: resolvedStatusCounts,
      totalYearEntries: resolvedTotalVehicles,
      monthlyChart,
      chartYear,
      recent,
    };
  }, [entries, payments, carBazars, selectedYear, today, currentMonth, lang, isAdmin, perms, allowPaid, effectiveRecentSort, hasMoreEntries, serverAggregates]);

  // Filter records inside the open drill-down modal
  const drilldownData = useMemo(() => {
    if (!drilldown) return null;
    const q = drillSearch.trim().toLowerCase();

    const matchesEntryQuery = (e: VehicleEntry) => {
      if (!q) return true;
      return (
        e.registrationNumber.toLowerCase().includes(q) ||
        e.vehicleName.toLowerCase().includes(q) ||
        e.ownerName.toLowerCase().includes(q) ||
        (e.contactNumber || '').toLowerCase().includes(q) ||
        (e.carBazarName || '').toLowerCase().includes(q) ||
        String(e.billNumber).includes(q)
      );
    };

    const matchesStatus = (e: VehicleEntry) => {
      if (drillStatusFilter === 'ALL') return true;
      return e.status === drillStatusFilter;
    };

    const matchesAccountQuery = (a: CarBazarAccount) => {
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        (a.ownerName || '').toLowerCase().includes(q) ||
        (a.contactNumber || '').toLowerCase().includes(q)
      );
    };

    const matchesPaymentQuery = (p: PaymentTransaction) => {
      if (!q) return true;
      return (
        p.registrationNumber.toLowerCase().includes(q) ||
        p.vehicleName.toLowerCase().includes(q) ||
        p.ownerName.toLowerCase().includes(q) ||
        (p.contactNumber || '').toLowerCase().includes(q) ||
        (p.carBazarName || '').toLowerCase().includes(q) ||
        String(p.billNumber).includes(q)
      );
    };

    switch (drilldown) {
      case 'todayEntries': {
        const list = sortEntries(
          metrics.todayEntriesList.filter((e) => matchesStatus(e) && matchesEntryQuery(e)),
          effectiveDrillSort
        );
        return {
          title: t.dashboard.todayEntries,
          subtitle: formatDateDisplay(today),
          kind: 'entries' as const,
          entries: list,
          amountField: 'billAmount' as const,
          amountLabel: lang === 'hi' ? 'बिल राशि' : 'Bill Amount',
          summaryAmount: list.reduce((s, e) => s + e.billAmount, 0),
          statusOptions: ['ALL', 'Pending', 'In Repair', 'Ready', 'Delivered'] as ('ALL' | VehicleStatus)[],
        };
      }
      case 'todayBilling': {
        const list = sortEntries(
          metrics.todayEntriesList.filter((e) => matchesStatus(e) && matchesEntryQuery(e)),
          effectiveDrillSort
        );
        return {
          title: t.dashboard.todayBilling,
          subtitle: formatDateDisplay(today),
          kind: 'entries' as const,
          entries: list,
          amountField: 'billAmount' as const,
          amountLabel: lang === 'hi' ? 'बिल राशि' : 'Bill Amount',
          summaryAmount: list.reduce((s, e) => s + e.billAmount, 0),
          statusOptions: [] as ('ALL' | VehicleStatus)[],
        };
      }
      case 'todayCollected': {
        const list = metrics.todayPaymentsList.filter(matchesPaymentQuery);
        return {
          title: t.dashboard.todayCollected,
          subtitle: formatDateDisplay(today),
          kind: 'payments' as const,
          payments: list,
          summaryAmount: list.reduce((s, p) => s + p.amount, 0),
        };
      }
      case 'todayDue': {
        const list = sortEntries(
          metrics.todayDueList.filter((e) => matchesStatus(e) && matchesEntryQuery(e)),
          effectiveDrillSort
        );
        return {
          title: t.dashboard.todayDue,
          subtitle: formatDateDisplay(today),
          kind: 'entries' as const,
          entries: list,
          amountField: 'dueAmount' as const,
          amountLabel: lang === 'hi' ? 'बकाया राशि' : 'Due Amount',
          summaryAmount: list.reduce((s, e) => s + e.dueAmount, 0),
          statusOptions: [] as ('ALL' | VehicleStatus)[],
        };
      }
      case 'totalVehicles': {
        const list = sortEntries(
          metrics.totalVehiclesList.filter((e) => matchesStatus(e) && matchesEntryQuery(e)),
          effectiveDrillSort
        );
        return {
          title: t.dashboard.totalVehicles,
          subtitle: selectedYear === 'all' ? t.dashboard.allYears : String(selectedYear),
          kind: 'entries' as const,
          entries: list,
          amountField: 'billAmount' as const,
          amountLabel: lang === 'hi' ? 'बिल राशि' : 'Bill Amount',
          summaryAmount: list.reduce((s, e) => s + e.billAmount, 0),
          statusOptions: ['ALL', 'Pending', 'In Repair', 'Ready', 'Delivered'] as ('ALL' | VehicleStatus)[],
        };
      }
      case 'generalDue': {
        const list = sortEntries(
          metrics.generalDueList.filter((e) => matchesStatus(e) && matchesEntryQuery(e)),
          effectiveDrillSort
        );
        return {
          title: t.dashboard.generalDue,
          subtitle: lang === 'hi' ? 'General ग्राहकों की बाकी राशि' : 'Pending General Customer balances',
          kind: 'entries' as const,
          entries: list,
          amountField: 'dueAmount' as const,
          amountLabel: lang === 'hi' ? 'बकाया राशि' : 'Due Amount',
          summaryAmount: list.reduce((s, e) => s + e.dueAmount, 0),
          statusOptions: [] as ('ALL' | VehicleStatus)[],
        };
      }
      case 'carBazarDue': {
        const accs = metrics.carBazarDueAccounts.filter((item) => matchesAccountQuery(item.account));
        const unassigned = metrics.unassignedBazarDueList.filter(matchesEntryQuery);
        const total =
          accs.reduce((s, a) => s + a.closingBalance, 0) +
          unassigned.reduce((s, e) => s + e.dueAmount, 0);
        return {
          title: t.dashboard.carBazarDue,
          subtitle: lang === 'hi' ? 'डीलर खातों का बकाया' : 'Outstanding Dealer Account ledgers',
          kind: 'mixedDue' as const,
          generalEntries: [] as VehicleEntry[],
          bazarAccounts: accs,
          unassignedBazarEntries: unassigned,
          summaryAmount: total,
        };
      }
      case 'totalDue': {
        const gen = metrics.generalDueList.filter(matchesEntryQuery);
        const accs = metrics.carBazarDueAccounts.filter((item) => matchesAccountQuery(item.account));
        const unassigned = metrics.unassignedBazarDueList.filter(matchesEntryQuery);
        const total =
          gen.reduce((s, e) => s + e.dueAmount, 0) +
          accs.reduce((s, a) => s + a.closingBalance, 0) +
          unassigned.reduce((s, e) => s + e.dueAmount, 0);
        return {
          title: t.dashboard.totalDue,
          subtitle: lang === 'hi' ? 'General + डीलर खाता कुल बकाया' : 'All Pending General & Dealer Account dues',
          kind: 'mixedDue' as const,
          generalEntries: gen,
          bazarAccounts: accs,
          unassignedBazarEntries: unassigned,
          summaryAmount: total,
        };
      }
      case 'inWorkshop': {
        const list = sortEntries(
          metrics.workshopList.filter((e) => matchesStatus(e) && matchesEntryQuery(e)),
          effectiveDrillSort
        );
        return {
          title: t.dashboard.inWorkshop,
          subtitle:
            lang === 'hi'
              ? 'केवल Pending, In Repair और Ready गाड़ियां'
              : 'Pending, In Repair & Ready vehicles only',
          kind: 'entries' as const,
          entries: list,
          amountField: 'billAmount' as const,
          amountLabel: lang === 'hi' ? 'बिल राशि' : 'Bill Amount',
          summaryAmount: list.reduce((s, e) => s + e.billAmount, 0),
          statusOptions: ['ALL', ...WORKSHOP_STATUSES] as ('ALL' | VehicleStatus)[],
        };
      }
      case 'deliveredMonth': {
        const list = sortEntries(
          metrics.deliveredCurrentMonthList.filter(matchesEntryQuery),
          effectiveDrillSort
        );
        return {
          title: lang === 'hi' ? 'इस महीने Deliver हुई गाड़ियां' : 'Delivered Vehicles in Current Month',
          subtitle: `${currentMonthLabel} · ${lang === 'hi' ? 'Delivery Date के आधार पर' : 'Based on Delivery Date'}`,
          kind: 'entries' as const,
          entries: list,
          amountField: 'billAmount' as const,
          amountLabel: lang === 'hi' ? 'बिल राशि' : 'Bill Amount',
          summaryAmount: list.reduce((s, e) => s + e.billAmount, 0),
          statusOptions: [] as ('ALL' | VehicleStatus)[],
          showDeliveryDate: true,
          missingDateCount: metrics.deliveredMissingDateCount,
        };
      }
    }
  }, [drilldown, drillSearch, drillStatusFilter, effectiveDrillSort, metrics, lang, t, today, selectedYear, currentMonthLabel]);

  const handleOpenEntryFromDrilldown = (entry: VehicleEntry) => {
    setDrilldown(null);
    onSelectEntry(entry);
  };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* 1. User Account Card — Photo/Initials, Name & Garage Name (Left) | Role & Status (Right); email hidden */}
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 px-3.5 py-3 flex items-center justify-between gap-3 min-w-0 shadow-xs">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {userPhotoUrl ? (
            <img
              src={userPhotoUrl}
              alt={primaryIdentity}
              className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-blue-700 text-white font-bold text-sm flex items-center justify-center shrink-0">
              {cleanName || contactIdentity ? getUserInitials(cleanName, contactIdentity) : <User className="w-4 h-4" />}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate leading-tight">
              {primaryIdentity}
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5 leading-tight">
              {displayGarageName}
            </div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className={`text-[11px] font-extrabold tracking-wide leading-tight ${roleBadgeClass}`}>
            {displayRole}
          </div>
          <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 leading-tight whitespace-nowrap">
            {displayStatus}
          </div>
        </div>
      </div>

      {/* Main Menu Row: DAILY ENTRY + 3 Equal Aligned Cards (Dues / General Customer / Dealer) */}
      {(() => {
        const subCount =
          (allowUdhariNav ? 1 : 0) +
          (allowGeneralCustomersNav ? 1 : 0) +
          (allowCarBazarNav ? 1 : 0);
        const subGridClass =
          subCount === 3
            ? 'grid-cols-3 lg:col-span-3'
            : subCount === 2
            ? 'grid-cols-2 lg:col-span-3'
            : 'grid-cols-1 lg:col-span-3';

        return (
          <div className={subCount > 0 ? 'space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-4 lg:gap-3' : 'grid grid-cols-1'}>
            <button
              type="button"
              onClick={onOpenNewEntry}
              className="w-full lg:col-span-1 group text-left rounded-2xl bg-blue-700 hover:bg-blue-800 text-white p-4 sm:p-5 transition-colors cursor-pointer flex items-center justify-between gap-2 min-h-[76px] lg:min-h-[96px] shadow-sm"
            >
              <div className="min-w-0">
                <span className="text-xs font-medium text-blue-100 block tabular-nums truncate">
                  {lang === 'hi'
                    ? `+ आज की नई गाड़ी (${metrics.todayCount})`
                    : `+ Today's Entry (${metrics.todayCount})`}
                </span>
                <span className="mt-1 text-lg sm:text-xl lg:text-lg font-bold tracking-tight block truncate">
                  {lang === 'hi' ? 'DAILY ENTRY (एंट्री)' : 'DAILY ENTRY'}
                </span>
              </div>
              <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <FilePlus2 className="w-6 h-6" />
              </div>
            </button>

            {subCount > 0 && (
              <div className={`grid ${subGridClass} gap-2 sm:gap-3`}>
                {allowUdhariNav && (
                  <button
                    type="button"
                    onClick={() => onNavigate('udhari')}
                    className="group h-full text-left rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-600 p-2.5 sm:p-4 transition-colors cursor-pointer flex flex-col justify-between gap-2 sm:flex-row sm:items-center min-h-[84px] lg:min-h-[96px] min-w-0"
                  >
                    <div className="flex items-center justify-between w-full sm:w-auto sm:order-2 gap-1.5">
                      <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                        <WalletCards className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                      {allowHistoricalDue && (
                        isLockerLocked ? (
                          <Lock className="sm:hidden w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <span className="sm:hidden text-[11px] font-bold text-amber-700 dark:text-amber-400 tabular-nums truncate">
                            {formatINR(metrics.generalDue)}
                          </span>
                        )
                      )}
                    </div>
                    <div className="min-w-0 w-full sm:w-auto sm:order-1">
                      {allowHistoricalDue && (
                        isLockerLocked ? (
                          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                            <Lock className="w-3 h-3" /> ••••
                          </span>
                        ) : (
                          <span className="hidden sm:block text-xs font-semibold text-amber-700 dark:text-amber-400 tabular-nums truncate">
                            {formatINR(metrics.generalDue)}
                          </span>
                        )
                      )}
                      <span className="sm:mt-0.5 text-[11px] sm:text-sm lg:text-[15px] font-bold text-slate-900 dark:text-slate-100 tracking-tight block leading-tight">
                        {lang === 'hi' ? 'बकाया भुगतान' : 'Dues Payment'}
                      </span>
                    </div>
                  </button>
                )}

                {allowGeneralCustomersNav && (
                  <button
                    type="button"
                    onClick={() => onNavigate('generalCustomers')}
                    className="group h-full text-left rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 p-2.5 sm:p-4 transition-colors cursor-pointer flex flex-col justify-between gap-2 sm:flex-row sm:items-center min-h-[84px] lg:min-h-[96px] min-w-0"
                  >
                    <div className="flex items-center justify-between w-full sm:w-auto sm:order-2 gap-1.5">
                      <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 flex items-center justify-center shrink-0">
                        <Users className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                      <span className="sm:hidden text-[11px] font-bold text-indigo-700 dark:text-indigo-400 tabular-nums truncate">
                        {allowHistoricalDue && !isLockerLocked && metrics.generalMultiCarDue > 0
                          ? formatINR(metrics.generalMultiCarDue)
                          : `${metrics.generalMultiCarCount} ${lang === 'hi' ? 'खाते' : 'A/C'}`}
                      </span>
                    </div>
                    <div className="min-w-0 w-full sm:w-auto sm:order-1">
                      <span className="hidden sm:block text-xs font-semibold text-indigo-700 dark:text-indigo-400 tabular-nums truncate">
                        {allowHistoricalDue && !isLockerLocked && metrics.generalMultiCarDue > 0
                          ? formatINR(metrics.generalMultiCarDue)
                          : `${metrics.generalMultiCarCount} ${lang === 'hi' ? 'खाते' : 'A/C'}`}
                      </span>
                      <span className="sm:mt-0.5 text-[11px] sm:text-sm lg:text-[15px] font-bold text-slate-900 dark:text-slate-100 tracking-tight block leading-tight">
                        {lang === 'hi' ? 'जनरल ग्राहक' : 'General A/C'}
                      </span>
                    </div>
                  </button>
                )}

                {allowCarBazarNav && (
                  <button
                    type="button"
                    onClick={() => onNavigate('carBazar')}
                    className="group h-full text-left rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 p-2.5 sm:p-4 transition-colors cursor-pointer flex flex-col justify-between gap-2 sm:flex-row sm:items-center min-h-[84px] lg:min-h-[96px] min-w-0"
                  >
                    <div className="flex items-center justify-between w-full sm:w-auto sm:order-2 gap-1.5">
                      <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                        <Building2 className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                      {allowHistoricalDue && (
                        isLockerLocked ? (
                          <Lock className="sm:hidden w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <span className="sm:hidden text-[11px] font-bold text-blue-700 dark:text-blue-400 tabular-nums truncate">
                            {formatINR(metrics.carBazarDue)}
                          </span>
                        )
                      )}
                    </div>
                    <div className="min-w-0 w-full sm:w-auto sm:order-1">
                      {allowHistoricalDue && (
                        isLockerLocked ? (
                          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                            <Lock className="w-3 h-3" /> ••••
                          </span>
                        ) : (
                          <span className="hidden sm:block text-xs font-semibold text-blue-700 dark:text-blue-400 tabular-nums truncate">
                            {formatINR(metrics.carBazarDue)}
                          </span>
                        )
                      )}
                      <span className="sm:mt-0.5 text-[11px] sm:text-sm lg:text-[15px] font-bold text-slate-900 dark:text-slate-100 tracking-tight block leading-tight">
                        {lang === 'hi' ? 'डीलर खाता' : 'Dealer A/C'}
                      </span>
                    </div>
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* 6. Create New Account (Customer Type) — Strictly ONE horizontal row on mobile & desktop */}
      <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-2.5 sm:p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-0">
          <UserPlus className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
          <span className="truncate">
            {lang === 'hi' ? 'नया ग्राहक खाता बनाएं (Customer Type):' : 'Create New Account (Customer Type):'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:min-w-[330px]">
          <button
            type="button"
            onClick={() => handleOpenAccountModal('CarBazar')}
            className="w-full min-w-0 h-10 inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-300 text-[11px] sm:text-xs font-semibold cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-950/80 transition-colors"
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{lang === 'hi' ? 'डीलर खाता' : 'Dealer Account'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenAccountModal('General')}
            className="w-full min-w-0 h-10 inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[11px] sm:text-xs font-semibold cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{lang === 'hi' ? 'General Customer' : 'General Customer'}</span>
          </button>
        </div>
      </div>

      {/* Prominent Service Reminders Button / Card */}
      <button
        type="button"
        onClick={() => setReminderModalOpen(true)}
        className="w-full text-left rounded-2xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/80 hover:border-purple-400 dark:hover:border-purple-600 p-3.5 sm:p-4 transition-colors cursor-pointer flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-purple-700 text-white flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {t.serviceReminder.dashboardCardTitle}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
              <span className="text-[11px] font-medium text-purple-800 dark:text-purple-300">
                {t.serviceReminder.dashboardAlertSub}
              </span>
              {reminderStats.overdue > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-bold tabular-nums">
                  {lang === 'hi' ? `ओवरड्यू: ${reminderStats.overdue}` : `Overdue: ${reminderStats.overdue}`}
                </span>
              )}
              {reminderStats.dueSoon > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-bold tabular-nums">
                  {lang === 'hi' ? `जल्द ड्यू (15d): ${reminderStats.dueSoon}` : `Due Soon (15d): ${reminderStats.dueSoon}`}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-2xl font-bold font-mono tabular-nums text-purple-900 dark:text-purple-100">
            {reminderStats.alerting.length}
          </span>
          <ChevronRight className="w-5 h-5 text-purple-600 dark:text-purple-400" />
        </div>
      </button>

      {/* Non-Financial Operational KPIs (Always Visible) */}
      <div className={`grid grid-cols-2 ${allowDelivered ? 'md:grid-cols-4' : 'md:grid-cols-3'} gap-2.5 sm:gap-3`}>
        <MetricCell
          label={t.dashboard.todayEntries}
          value={String(metrics.todayCount)}
          sub={formatDateDisplay(today)}
          onClick={() => openDrilldown('todayEntries')}
        />
        <MetricCell
          label={t.dashboard.totalVehicles}
          value={String(metrics.totalVehicles)}
          sub={selectedYear === 'all' ? t.dashboard.allYears : String(selectedYear)}
          onClick={() => openDrilldown('totalVehicles')}
        />
        <MetricCell
          label={t.dashboard.inWorkshop}
          value={String(metrics.inWorkshop)}
          tone="amber"
          sub="Pending · In Repair · Ready"
          onClick={() => openDrilldown('inWorkshop')}
        />
        {allowDelivered && (
          <MetricCell
            label={lang === 'hi' ? 'इस महीने डिलीवर' : 'Delivered This Month'}
            value={String(metrics.deliveredCurrentMonth)}
            tone="emerald"
            sub={currentMonthLabel}
            onClick={() => openDrilldown('deliveredMonth')}
          />
        )}
      </div>

      {/* Dedicated Payment Locker Card (Today's Billing / Collection / Due + Total / General / Dealer Due) */}
      {(allowBill || allowPaid || allowDue) && (
        <div
          className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-colors ${
            isLockerLocked
              ? 'bg-slate-50/90 dark:bg-[#0F1522] border-amber-300/80 dark:border-amber-800/70'
              : 'bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-800'
          }`}
        >
          {/* Locker Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isLockerLocked
                    ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'
                    : lockerEnabled
                    ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {isLockerLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-tight">
                    {lang === 'hi' ? 'पेमेंट लॉकर' : 'Payment Locker'}
                  </h3>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide ${
                      isLockerLocked
                        ? 'bg-amber-500 text-white'
                        : lockerEnabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {isLockerLocked
                      ? lang === 'hi'
                        ? 'लॉक है'
                        : 'LOCKED'
                      : lockerEnabled
                      ? lang === 'hi'
                        ? 'अनलॉक'
                        : 'UNLOCKED'
                      : 'OFF'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {lockerEnabled
                    ? isLockerLocked
                      ? lang === 'hi'
                        ? 'पेमेंट राशि देखने के लिए लॉकर अनलॉक करें'
                        : 'Unlock to view payment amounts'
                      : `${lang === 'hi' ? 'मोड:' : 'Mode:'} ${lockerModeLabel}`
                    : lang === 'hi'
                    ? 'लॉकर बंद है — सभी राशि दिखाई दे रही हैं'
                    : 'Locker is OFF — amounts are visible'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {lockerEnabled &&
                (isLockerLocked ? (
                  userCanUnlockLocker && (
                    <button
                      type="button"
                      onClick={handleLockedPaymentClick}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>{lang === 'hi' ? 'अनलॉक' : 'Unlock'}</span>
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => onLockLocker?.()}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-bold cursor-pointer hover:bg-amber-200 dark:hover:bg-amber-950"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{lang === 'hi' ? 'लॉक करें' : 'Lock'}</span>
                  </button>
                ))}

              {isAdmin && (
                <>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={lockerEnabled}
                    aria-label={lang === 'hi' ? 'पेमेंट लॉकर चालू/बंद' : 'Toggle Payment Locker'}
                    onClick={() => onToggleLockerEnabled?.(!lockerEnabled)}
                    title={lockerEnabled ? 'Turn Locker OFF' : 'Turn Locker ON'}
                    className={`relative inline-flex h-7 w-11 shrink-0 items-center rounded-full border-2 transition-colors cursor-pointer ${
                      lockerEnabled
                        ? 'bg-emerald-600 border-emerald-600'
                        : 'bg-slate-200 dark:bg-slate-700 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                        lockerEnabled ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenLockerSettings?.()}
                    aria-label={lang === 'hi' ? 'लॉकर सेटिंग' : 'Locker Settings'}
                    title={lang === 'hi' ? 'लॉकर सेटिंग' : 'Locker Settings'}
                    className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Locker Body */}
          {isLockerLocked ? (
            <div className="py-5 px-3 rounded-xl border border-dashed border-amber-300/90 dark:border-amber-800/80 bg-white/70 dark:bg-[#131A26]/70 text-center space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {lang === 'hi'
                    ? 'पेमेंट जानकारी सुरक्षित रूप से लॉक है'
                    : 'Payment Summary is Locked'}
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'hi'
                    ? 'Today’s Billing, Collection, Due, Total Due, General Dues और Dealer Due देखने के लिए लॉकर खोलें।'
                    : "Today's Billing, Collection, Due, Total Due, General Dues & Dealer Due are hidden while locked."}
                </p>
              </div>
              {userCanUnlockLocker ? (
                <button
                  type="button"
                  onClick={handleLockedPaymentClick}
                  className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-bold cursor-pointer shadow-sm"
                >
                  <Unlock className="w-4 h-4" />
                  <span>
                    {lang === 'hi'
                      ? isAdmin
                        ? 'PIN / फिंगरप्रिंट से खोलें'
                        : 'Admin PIN से खोलें'
                      : isAdmin
                      ? 'Unlock with PIN / Fingerprint'
                      : 'Unlock with Admin PIN'}
                  </span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'hi'
                      ? 'केवल Admin या अनुमति प्राप्त स्टाफ खोल सकते हैं'
                      : 'Admin or authorized staff only'}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3">
              {allowBill && (
                <MetricCell
                  label={t.dashboard.todayBilling}
                  value={formatINR(metrics.todayBilling)}
                  sub={formatDateDisplay(today)}
                  onClick={() => openDrilldown('todayBilling')}
                />
              )}
              {allowPaid && (
                <MetricCell
                  label={t.dashboard.todayCollected}
                  value={formatINR(metrics.todayCollected)}
                  tone="emerald"
                  sub={formatDateDisplay(today)}
                  onClick={() => openDrilldown('todayCollected')}
                />
              )}
              {allowDue && (
                <MetricCell
                  label={t.dashboard.todayDue}
                  value={formatINR(metrics.todayDue)}
                  tone="red"
                  sub={formatDateDisplay(today)}
                  onClick={() => openDrilldown('todayDue')}
                />
              )}
              {allowHistoricalDue && (
                <>
                  <MetricCell
                    label={t.dashboard.totalDue}
                    value={formatINR(metrics.totalDue)}
                    tone="red"
                    sub={lang === 'hi' ? 'General + डीलर खाता' : 'General + Dealer Account'}
                    onClick={() => openDrilldown('totalDue')}
                  />
                  <MetricCell
                    label={t.dashboard.generalDue}
                    value={formatINR(metrics.generalDue)}
                    tone="amber"
                    sub={`${metrics.generalDueList.length} ${lang === 'hi' ? 'बाकी बिल' : 'pending bills'}`}
                    onClick={() => openDrilldown('generalDue')}
                  />
                  <MetricCell
                    label={t.dashboard.carBazarDue}
                    value={formatINR(metrics.carBazarDue)}
                    tone="blue"
                    sub={`${metrics.carBazarDueAccounts.length} ${lang === 'hi' ? 'बाकी खाते' : 'pending accounts'}`}
                    onClick={() => openDrilldown('carBazarDue')}
                  />
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. Recent Entries Table or Empty State */}
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden min-w-0">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t.dashboard.recentEntries}</h3>
          <div className="flex items-center gap-2 flex-wrap">
            {metrics.recent.length > 0 && (
              <EntrySortSelect
                lang={lang}
                value={effectiveRecentSort}
                onChange={handleChangeRecentSort}
                includeDelivery
                allowAmount={canSortByAmount}
                allowDue={canSortByDue}
                compact
              />
            )}
            <button
              type="button"
              onClick={() => onNavigate('entry')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {t.dashboard.viewAll}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {metrics.recent.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <CarFront className="w-6 h-6" />
            </div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{t.dashboard.noEntriesYet}</p>
            <button
              type="button"
              onClick={onOpenNewEntry}
              className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              {t.dashboard.addFirstEntry}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/50">
                  <th className="py-3 px-4">Bill #</th>
                  <th className="py-3 px-4">{t.common.date}</th>
                  <th className="py-3 px-4">{lang === 'hi' ? 'गाड़ी / नंबर' : 'Vehicle / Reg'}</th>
                  <th className="py-3 px-4">{lang === 'hi' ? 'ग्राहक' : 'Customer'}</th>
                  <th className="py-3 px-4">{t.common.status}</th>
                  {allowBill && <th className="py-3 px-4 text-right">{lang === 'hi' ? 'बिल' : 'Bill'}</th>}
                  {allowDue && <th className="py-3 px-4 text-right">{lang === 'hi' ? 'बकाया' : 'Due'}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {metrics.recent.map((e) => {
                  const rowRestricted = todayScopeOnly && e.entryDate !== today;
                  return (
                  <tr
                    key={e.id}
                    onClick={() => onSelectEntry(e)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400">
                      #{e.billNumber}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatDateDisplay(e.entryDate)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 font-mono text-xs">{e.registrationNumber}</div>
                      <div className="text-xs font-semibold sm:font-bold text-[#D35F5F] dark:text-[#E57373]">{e.vehicleName}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900 dark:text-slate-100 font-medium">{e.ownerName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {e.customerType === 'CarBazar'
                          ? e.carBazarName || (lang === 'hi' ? 'डीलर खाता' : 'Dealer Account')
                          : 'General'}
                        {e.contactNumber ? ` · ${e.contactNumber}` : ''}
                      </div>
                    </td>
                    <td className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${getStatusTextClass(e.status)}`}>
                      {statusLabels[e.status][lang]}
                    </td>
                    {allowBill && (
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {isLockerLocked ? '••••' : rowRestricted ? '—' : formatINR(e.billAmount)}
                      </td>
                    )}
                    {allowDue && (
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                          isLockerLocked || rowRestricted
                            ? 'text-slate-400'
                            : e.dueAmount > 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {isLockerLocked ? '••••' : rowRestricted ? '—' : formatINR(e.dueAmount)}
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Clickable Vehicle Status Breakdown */}
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col min-w-0">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
          {t.dashboard.statusBreakdown}
        </h3>
        <div className="space-y-3 flex-1 flex flex-col justify-center">
          {(allowDelivered ? (['Pending', 'In Repair', 'Ready', 'Delivered'] as const) : (['Pending', 'In Repair', 'Ready'] as const)).map((st) => {
            const count = metrics.statusCounts[st];
            const pct = metrics.totalYearEntries > 0 ? Math.round((count / metrics.totalYearEntries) * 100) : 0;
            const barColor =
              st === 'Pending'
                ? 'bg-slate-500'
                : st === 'In Repair'
                ? 'bg-amber-500'
                : st === 'Ready'
                ? 'bg-blue-600'
                : 'bg-emerald-600';
            return (
              <button
                key={st}
                type="button"
                onClick={() => openDrilldown('totalVehicles', st)}
                className="w-full text-left rounded-lg p-1.5 -mx-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{statusLabels[st][lang]}</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-semibold">
                    {count} <span className="text-slate-400 font-normal">({pct}%)</span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className={`h-full ${barColor} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. Monthly Bill & Collection Bar Chart (hidden while Payment Locker is locked) */}
      {allowChart && !isLockerLocked && (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.dashboard.monthlyTrend} ({metrics.chartYear})
            </h3>
            <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
              {allowBill && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-700 inline-block" />
                  {lang === 'hi' ? 'बिलिंग' : 'Billing'}
                </span>
              )}
              {allowPaid && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                  {lang === 'hi' ? 'वसूली' : 'Collected'}
                </span>
              )}
            </div>
          </div>
          <div className="h-[220px] sm:h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.monthlyChart} margin={{ top: 4, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value: unknown) => formatINR(Number(value) || 0)}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #334155',
                    backgroundColor: '#0f172a',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                {allowBill && <Bar dataKey="billed" fill="#1d4ed8" radius={[4, 4, 0, 0]} maxBarSize={24} />}
                {allowPaid && <Bar dataKey="collected" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={24} />}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* 3, 4, 5. Dashboard Card Drill-Down Modal (Real Database Records + Search + Filter) */}
      {drilldown && drilldownData && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 no-print"
          onClick={() => setDrilldown(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 max-h-[88dvh] flex flex-col overflow-hidden shadow-xl"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                  {drilldownData.title}
                </h3>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{drilldownData.subtitle}</span>
                  {((drilldownData.kind === 'entries' &&
                    ((drilldownData.amountField === 'billAmount' && allowBill && !todayScopeOnly) ||
                      (drilldownData.amountField === 'dueAmount' && allowDue))) ||
                    (drilldownData.kind === 'payments' && allowPaid) ||
                    (drilldownData.kind === 'mixedDue' && allowHistoricalDue)) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatINR(drilldownData.summaryAmount)}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search & Status Filters */}
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5 shrink-0 bg-slate-50/70 dark:bg-[#0B0F19]/60">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={drillSearch}
                  onChange={(e) => setDrillSearch(e.target.value)}
                  placeholder={
                    lang === 'hi'
                      ? 'गाड़ी नंबर, ग्राहक नाम, मोबाइल या बिल नंबर खोजें...'
                      : 'Search vehicle no., customer, phone, or bill #...'
                  }
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] pl-9 pr-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {drilldownData.kind === 'entries' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {drilldownData.statusOptions.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {drilldownData.statusOptions.map((st) => {
                        const active = drillStatusFilter === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setDrillStatusFilter(st)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                              active
                                ? 'bg-blue-700 text-white'
                                : 'bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {st === 'ALL' ? t.common.all : statusLabels[st][lang]}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {lang === 'hi' ? 'क्रम बदलें:' : 'Sort by:'}
                    </span>
                  )}

                  <EntrySortSelect
                    lang={lang}
                    value={effectiveDrillSort}
                    onChange={handleChangeDrillSort}
                    includeDelivery={drilldown === 'deliveredMonth' || drilldown === 'totalVehicles'}
                    allowAmount={canSortByAmount}
                    allowDue={canSortByDue}
                    compact
                  />
                </div>
              )}

              {drilldownData.kind === 'entries' &&
                'missingDateCount' in drilldownData &&
                (drilldownData.missingDateCount ?? 0) > 0 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-snug">
                    {lang === 'hi'
                      ? `नोट: ${drilldownData.missingDateCount} पुरानी Delivered एंट्री में Delivery Date सेव नहीं है। सही महीने में गिनने के लिए उन्हें खोलकर Delivery Date जोड़ें।`
                      : `Note: ${drilldownData.missingDateCount} older Delivered entries have no Delivery Date saved. Open them to set their Delivery Date for accurate monthly counting.`}
                  </p>
                )}
            </div>

            {/* Body List */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-2 pb-safe">
              {drilldownData.kind === 'entries' &&
                (drilldownData.entries.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    {lang === 'hi' ? 'कोई रिकॉर्ड नहीं मिला।' : 'No matching records found.'}
                  </div>
                ) : (
                  drilldownData.entries.map((entry) => {
                    const displayAmount =
                      drilldownData.amountField === 'dueAmount' ? entry.dueAmount : entry.billAmount;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleOpenEntryFromDrilldown(entry)}
                        className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F19] hover:border-blue-400 dark:hover:border-blue-600 p-3 transition-colors cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">
                                {entry.registrationNumber}
                              </span>
                              <span className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-400">
                                #{entry.billNumber}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                              {entry.ownerName}
                              {entry.vehicleName ? ` · ${entry.vehicleName}` : ''}
                            </div>
                          </div>
                          {((drilldownData.amountField === 'dueAmount' && allowDue) ||
                            (drilldownData.amountField === 'billAmount' && allowBill)) &&
                            !(todayScopeOnly && entry.entryDate !== today) && (
                              <div className="text-right shrink-0">
                                <div
                                  className={`text-sm font-bold font-mono tabular-nums ${
                                    drilldownData.amountField === 'dueAmount'
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {formatINR(displayAmount)}
                                </div>
                                <div className="text-[10px] text-slate-500">{drilldownData.amountLabel}</div>
                              </div>
                            )}
                        </div>

                        <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px]">
                          <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {lang === 'hi' ? 'एंट्री:' : 'Entry:'} {formatDateDisplay(entry.entryDate)}
                            {'showDeliveryDate' in drilldownData && drilldownData.showDeliveryDate && entry.deliveryDate && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                  {lang === 'hi' ? 'डिलीवरी:' : 'Del:'} {formatDateDisplay(entry.deliveryDate)}
                                </span>
                              </>
                            )}
                          </div>
                          <span className={`font-semibold ${getStatusTextClass(entry.status)}`}>
                            {statusLabels[entry.status][lang]}
                          </span>
                        </div>
                      </button>
                    );
                  })
                ))}

              {drilldownData.kind === 'payments' &&
                (drilldownData.payments.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    {lang === 'hi' ? 'आज कोई भुगतान जमा नहीं हुआ।' : 'No payments collected today.'}
                  </div>
                ) : (
                  drilldownData.payments.map((p) => {
                    const linked = metrics.activeEntries.find((e) => e.id === p.entryId);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          if (linked) handleOpenEntryFromDrilldown(linked);
                        }}
                        className={`w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F19] p-3 transition-colors ${
                          linked ? 'hover:border-blue-400 dark:hover:border-blue-600 cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">
                                {p.registrationNumber || p.carBazarName || 'Payment'}
                              </span>
                              {p.billNumber > 0 && (
                                <span className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-400">
                                  #{p.billNumber}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                              {p.ownerName}
                              {p.carBazarName ? ` · ${p.carBazarName}` : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINR(p.amount)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {paymentModeLabels[p.paymentMode]?.[lang] || p.paymentMode}
                            </div>
                          </div>
                        </div>
                        <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatDateDisplay(p.paymentDate)}
                          {p.notes ? ` · ${p.notes}` : ''}
                        </div>
                      </button>
                    );
                  })
                ))}

              {drilldownData.kind === 'mixedDue' && (
                <div className="space-y-4">
                  {drilldownData.bazarAccounts.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between px-0.5">
                        <h4 className="text-xs font-bold text-blue-700 dark:text-blue-400">
                          {lang === 'hi' ? 'डीलर बकाया खाते' : 'Dealer Account Pending'} ({drilldownData.bazarAccounts.length})
                        </h4>
                        <button
                          type="button"
                          onClick={() => {
                            setDrilldown(null);
                            onNavigate('carBazar');
                          }}
                          className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {lang === 'hi' ? 'पूरा लेज़र खोलें →' : 'Open Ledger →'}
                        </button>
                      </div>
                      {drilldownData.bazarAccounts.map((item) => (
                        <button
                          key={item.account.id}
                          type="button"
                          onClick={() => {
                            setDrilldown(null);
                            onNavigate('carBazar');
                          }}
                          className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F19] hover:border-blue-400 dark:hover:border-blue-600 p-3 transition-colors cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                                {item.account.name}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {item.account.ownerName || '—'}
                                {item.account.contactNumber ? ` · ${item.account.contactNumber}` : ''}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-sm font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                                {formatINR(item.closingBalance)}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {lang === 'hi' ? 'क्लोज़िंग बकाया' : 'Closing Due'}
                              </div>
                            </div>
                          </div>
                          <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>{lang === 'hi' ? 'ओपनिंग:' : 'Open:'} {formatINR(item.account.openingBalance)}</span>
                            <span>{lang === 'hi' ? 'बिल:' : 'Bills:'} {formatINR(item.totalBills)}</span>
                            <span>{lang === 'hi' ? 'जमा:' : 'Paid:'} {formatINR(item.totalPayments)}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {drilldownData.generalEntries.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between px-0.5">
                        <h4 className="text-xs font-bold text-amber-700 dark:text-amber-400">
                          {lang === 'hi' ? 'General Customer बकाया' : 'General Customer Dues'} ({drilldownData.generalEntries.length})
                        </h4>
                        <button
                          type="button"
                          onClick={() => {
                            setDrilldown(null);
                            onNavigate('udhari');
                          }}
                          className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {lang === 'hi' ? 'बकाया भुगतान खोलें →' : 'Open Dues Payment →'}
                        </button>
                      </div>
                      {drilldownData.generalEntries.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => handleOpenEntryFromDrilldown(entry)}
                          className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F19] hover:border-blue-400 dark:hover:border-blue-600 p-3 transition-colors cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2">
                                <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">
                                  {entry.registrationNumber}
                                </span>
                                <span className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-400">
                                  #{entry.billNumber}
                                </span>
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                                {entry.ownerName}
                                {entry.contactNumber ? ` · ${entry.contactNumber}` : ''}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-sm font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
                                {formatINR(entry.dueAmount)}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {lang === 'hi' ? 'बकाया' : 'Due'}
                              </div>
                            </div>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[11px]">
                            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatDateDisplay(entry.entryDate)}
                            </span>
                            <span className={`font-semibold ${getStatusTextClass(entry.status)}`}>
                              {statusLabels[entry.status][lang]}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {drilldownData.unassignedBazarEntries.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-slate-600 dark:text-slate-300 px-0.5">
                        {lang === 'hi' ? 'अन्य डीलर खाता एंट्री' : 'Unlinked Dealer Account Entries'} ({drilldownData.unassignedBazarEntries.length})
                      </h4>
                      {drilldownData.unassignedBazarEntries.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => handleOpenEntryFromDrilldown(entry)}
                          className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F19] hover:border-blue-400 dark:hover:border-blue-600 p-3 transition-colors cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">
                                {entry.registrationNumber}
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                                {entry.ownerName}
                              </div>
                            </div>
                            <div className="text-sm font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
                              {formatINR(entry.dueAmount)}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {drilldownData.bazarAccounts.length === 0 &&
                    drilldownData.generalEntries.length === 0 &&
                    drilldownData.unassignedBazarEntries.length === 0 && (
                      <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                        {lang === 'hi' ? 'कोई बकाया खाता नहीं मिला।' : 'No outstanding accounts found.'}
                      </div>
                    )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Customer Account Modal (Car Bazar / General Customer) */}
      {accountModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 no-print"
          onClick={() => setAccountModalOpen(false)}
        >
          <form
            onSubmit={(e) => handleCreateAccount(e, false)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'hi' ? 'नया ग्राहक / डीलर खाता' : 'Create Customer Account'}
              </h3>
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <FormLegend lang={lang} />

            {/* Customer Type toggle */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setAccType('CarBazar')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  accType === 'CarBazar'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {lang === 'hi' ? 'डीलर खाता' : 'Dealer Account'}
              </button>
              <button
                type="button"
                onClick={() => setAccType('General')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  accType === 'General'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                General Customer
              </button>
            </div>

            {accType === 'CarBazar' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.carBazar.bazarName}<RequiredMark />
                </label>
                <input
                  type="text"
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder={lang === 'hi' ? 'जैसे: शर्मा मोटर्स' : 'e.g. Sharma Motors'}
                  className={accInpCls}
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {accType === 'General' ? (
                  <>
                    {t.entry.ownerName}<RequiredMark />
                  </>
                ) : (
                  <>
                    {t.carBazar.ownerName}<OptionalTag lang={lang} />
                  </>
                )}
              </label>
              <input
                type="text"
                required={accType === 'General'}
                value={accOwner}
                onChange={(e) => setAccOwner(e.target.value)}
                placeholder={lang === 'hi' ? 'मालिक / ग्राहक का नाम' : 'Owner / Customer name'}
                className={accInpCls}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.entry.contactNumber}<OptionalTag lang={lang} />
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={accPhone}
                  onChange={(e) => setAccPhone(e.target.value)}
                  placeholder="9876543210"
                  className={`${accInpCls} font-mono`}
                />
              </div>
              {accType === 'CarBazar' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.carBazar.openingBalance}<OptionalTag lang={lang} />
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={accOpening}
                    onChange={(e) => setAccOpening(e.target.value)}
                    className={`${accInpCls} font-mono`}
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.entry.address}<OptionalTag lang={lang} />
              </label>
              <input
                type="text"
                value={accAddress}
                onChange={(e) => setAccAddress(e.target.value)}
                className={accInpCls}
              />
            </div>

            {accType === 'CarBazar' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.common.notes}<OptionalTag lang={lang} />
                </label>
                <input
                  type="text"
                  value={accNotes}
                  onChange={(e) => setAccNotes(e.target.value)}
                  className={accInpCls}
                />
              </div>
            )}

            {accType === 'General' && (
              <p className="text-[11px] text-slate-500">
                {lang === 'hi'
                  ? 'आगे बढ़ने पर यह ग्राहक जानकारी नई गाड़ी एंट्री फॉर्म में अपने-आप भर जाएगी।'
                  : 'Continuing opens the Vehicle Entry form pre-filled with this customer.'}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                {t.common.cancel}
              </button>
              {accType === 'CarBazar' && (
                <button
                  type="button"
                  disabled={savingAcc || !accName.trim()}
                  onClick={(e) => handleCreateAccount(e as unknown as React.FormEvent, true)}
                  className="px-3.5 py-2 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold cursor-pointer"
                >
                  {lang === 'hi' ? 'सेव + गाड़ी एंट्री' : 'Save + Add Entry'}
                </button>
              )}
              <button
                type="submit"
                disabled={savingAcc}
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {savingAcc
                  ? t.common.loading
                  : accType === 'CarBazar'
                  ? t.common.save
                  : lang === 'hi'
                  ? 'एंट्री फॉर्म खोलें'
                  : 'Open Entry Form'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Service Reminders Drill-Down Modal */}
      {reminderModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 no-print"
          onClick={() => setReminderModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 max-h-[88dvh] flex flex-col overflow-hidden shadow-xl"
          >
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-purple-700 dark:text-purple-400" />
                  <span>{t.serviceReminder.title}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.serviceReminder.dashboardAlertSub}: {reminderStats.alerting.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReminderModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-2.5 pb-safe">
              {reminderStats.alerting.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {t.serviceReminder.noReminders}
                </div>
              ) : (
                reminderStats.alerting.map((r) => {
                  const live = getReminderLiveState(r, today);
                  const effDue = getEffectiveDueDate(r);
                  const delta = getDaysDeltaFromDue(r, today);
                  const waPhone = normalizeIndianPhone(r.contactNumber);
                  const safeProfile: GarageProfile = profile || {
                    ownerUid: uid,
                    garageName: 'GK Auto Ledger',
                    ownerName: '',
                    email: userEmail,
                    phone: '',
                    address: '',
                    gstNumber: '',
                    nextBillNumber: 1,
                    autoBackupEnabled: true,
                    lastDriveBackupAt: '',
                    driveFolderId: '',
                    drivePhotosFolderId: '',
                    language: lang,
                    theme: 'light',
                    createdAt: '',
                    updatedAt: '',
                  };
                  const waUrl = waPhone ? buildServiceReminderWhatsAppUrl(r, safeProfile, lang, today) : '';
                  const cleanTel = r.contactNumber.replace(/[^+\d]/g, '');

                  return (
                    <div
                      key={r.id}
                      className={`rounded-xl border p-3 space-y-2 ${
                        live === 'overdue'
                          ? 'bg-red-50/60 dark:bg-red-950/20 border-red-200 dark:border-red-900'
                          : 'bg-white dark:bg-[#0B0F19] border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">
                              {r.registrationNumber}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                              {r.dueReason === 'snoozed'
                                ? t.serviceReminder.dueBySnoozed
                                : r.dueReason === 'km'
                                ? t.serviceReminder.dueByKm
                                : r.dueReason === 'both'
                                ? t.serviceReminder.dueByBoth
                                : t.serviceReminder.dueByTime}
                            </span>
                          </div>
                          <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                            {r.vehicleName} · {r.ownerName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {r.contactNumber || '—'}{r.address ? ` · ${r.address}` : ''}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap shrink-0 tabular-nums ${
                            live === 'overdue'
                              ? 'bg-red-600 text-white'
                              : live === 'due_soon'
                              ? 'bg-amber-500 text-white'
                              : 'bg-blue-700 text-white'
                          }`}
                        >
                          {delta < 0
                            ? `${Math.abs(delta)} ${t.serviceReminder.overdueBy}`
                            : delta === 0
                            ? t.serviceReminder.dueToday
                            : `${delta} ${t.serviceReminder.dueIn}`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                        <span className="tabular-nums">
                          {t.serviceReminder.nextDueDate}: <strong>{formatDateDisplay(effDue)}</strong>
                        </span>
                        <span className="font-mono tabular-nums">
                          {t.serviceReminder.nextDueKm}: <strong>{r.nextDueKm.toLocaleString('en-IN')} KM</strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {waUrl ? (
                          <button
                            type="button"
                            onClick={() => setWaConfirm({ reminder: r, url: waUrl })}
                            className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            {t.serviceReminder.whatsappBtn}
                          </button>
                        ) : (
                          <span className="h-9 inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 text-xs">
                            No Mobile
                          </span>
                        )}
                        {cleanTel ? (
                          <a
                            href={`tel:${cleanTel}`}
                            className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            {t.serviceReminder.callBtn}
                          </a>
                        ) : (
                          <span className="h-9 inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 text-xs">
                            —
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-4 py-3 pb-safe border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] shrink-0">
              <button
                type="button"
                onClick={() => {
                  setReminderModalOpen(false);
                  onNavigate('serviceReminders');
                }}
                className="w-full h-11 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <BellRing className="w-4 h-4" />
                {t.serviceReminder.openFullPage}
              </button>
            </div>
          </div>
        </div>
      )}

      <WhatsAppConfirmModal
        open={Boolean(waConfirm)}
        vehicleLabel={waConfirm?.reminder.registrationNumber || ''}
        ownerLabel={
          waConfirm ? `${waConfirm.reminder.vehicleName} · ${waConfirm.reminder.ownerName}` : ''
        }
        phoneLabel={waConfirm?.reminder.contactNumber || ''}
        waUrl={waConfirm?.url || ''}
        lang={lang}
        onCancel={() => setWaConfirm(null)}
        onConfirmClick={() => {
          const target = waConfirm?.reminder;
          setWaConfirm(null);
          if (target) {
            recordReminderSent(uid, target).catch(() => undefined);
          }
        }}
      />
    </div>
  );
};

const accInpCls =
  'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600';

const MetricCell: React.FC<{
  label: string;
  value: string;
  sub?: string;
  tone?: 'default' | 'emerald' | 'red' | 'amber' | 'blue';
  onClick: () => void;
}> = ({ label, value, sub, tone = 'default', onClick }) => {
  const valueClass =
    tone === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'red'
      ? 'text-red-600 dark:text-red-400'
      : tone === 'amber'
      ? 'text-amber-700 dark:text-amber-400'
      : tone === 'blue'
      ? 'text-blue-700 dark:text-blue-400'
      : 'text-slate-900 dark:text-slate-100';

  return (
    <button
      type="button"
      onClick={onClick}
      className="group text-left w-full min-w-0 rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 p-3.5 sm:p-4 transition-colors cursor-pointer flex flex-col justify-between"
    >
      <div className="flex items-start justify-between gap-1.5 w-full min-w-0">
        <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-snug">
          {label}
        </span>
        <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 mt-0.5 transition-colors" />
      </div>
      <div className="mt-1.5">
        <div className={`text-lg sm:text-xl font-bold font-mono tabular-nums tracking-tight truncate ${valueClass}`}>
          {value}
        </div>
        {sub && (
          <div className="mt-0.5 text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500 tabular-nums truncate">
            {sub}
          </div>
        )}
      </div>
    </button>
  );
};
