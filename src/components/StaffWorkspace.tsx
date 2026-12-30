import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  BookUser,
  Building2,
  CarFront,
  ChevronRight,
  FilePlus2,
  FileText,
  Globe,
  LogOut,
  Menu,
  Moon,
  Package,
  PackagePlus,
  Search,
  Sun,
  WalletCards,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AppAccount,
  CarBazarAccount,
  GarageProfile,
  Language,
  PaymentTransaction,
  ServiceReminder,
  SparePartItem,
  StaffMember,
  ThemeMode,
  UserPermissions,
  VehicleEntry,
  VehicleStatus,
} from '../types/garage';
import { formatDateDisplay, formatINR, statusLabels } from '../lib/i18n';
import {
  getAccessFlags,
  isEntryVisibleToRole,
  maskEntryForRole,
} from '../lib/permissions';
import { EntryView } from './EntryView';
import { SearchView } from './SearchView';
import { UdhariView } from './UdhariView';
import { CarBazarView } from './CarBazarView';
import { PartsView } from './PartsView';
import { PhoneBookView } from './PhoneBookView';
import { EntryDetailModal } from './EntryDetailModal';
import { AccessRestrictedView } from './AccessRestrictedView';
import { ConfirmModal } from './ConfirmModal';
import { UserGuideView } from './UserGuideView';
import { LegalCenterView } from './LegalCenterView';
import { useBackHandler, pushRealHistoryGuard } from '../lib/backStack';
const EMBLEM_IMG = '/pwa-192x192.png';

type StaffTab =
  | 'workshop'
  | 'entry'
  | 'search'
  | 'more'
  | 'udhari'
  | 'carBazar'
  | 'parts'
  | 'phoneBook'
  | 'userGuide'
  | 'legal'
  | 'restricted';

const WORKSHOP_STATUSES: VehicleStatus[] = ['Pending', 'In Repair', 'Ready'];
const ALL_STATUSES: VehicleStatus[] = ['Pending', 'In Repair', 'Ready', 'Delivered'];

function getStatusTextClass(status: VehicleStatus): string {
  if (status === 'Pending') return 'text-slate-600 dark:text-slate-400';
  if (status === 'In Repair') return 'text-amber-700 dark:text-amber-400';
  if (status === 'Ready') return 'text-blue-700 dark:text-blue-400';
  return 'text-emerald-700 dark:text-emerald-400';
}

interface StaffWorkspaceProps {
  lang: Language;
  theme: ThemeMode;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
  garageId: string;
  userUid: string;
  userEmail: string;
  userDisplayName: string;
  account: AppAccount | null;
  profile: GarageProfile;
  perms: UserPermissions;
  serverToday: string;
  entries: VehicleEntry[];
  payments: PaymentTransaction[];
  carBazars: CarBazarAccount[];
  parts: SparePartItem[];
  serviceReminders: ServiceReminder[];
  staffMembers?: StaffMember[];
  toast: string;
  onToast: (msg: string) => void;
}

export const StaffWorkspace: React.FC<StaffWorkspaceProps> = ({
  lang,
  theme,
  onToggleLang,
  onToggleTheme,
  onSignOut,
  garageId,
  userUid,
  userEmail,
  userDisplayName,
  account,
  profile,
  perms,
  serverToday,
  entries,
  payments,
  carBazars,
  parts,
  serviceReminders,
  staffMembers = [],
  toast,
  onToast,
}) => {
  const flags = getAccessFlags(perms);
  const [activeTab, setActiveTab] = useState<StaffTab>('workshop');
  const [statusFilter, setStatusFilter] = useState<'ALL' | VehicleStatus>('ALL');
  const [quickQuery, setQuickQuery] = useState('');
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [openAddPartsInitially, setOpenAddPartsInitially] = useState(false);
  const [editTarget, setEditTarget] = useState<VehicleEntry | null>(null);
  const [openNewEntryForm, setOpenNewEntryForm] = useState(false);
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [entryDirty, setEntryDirty] = useState(false);
  const [unsavedConfirmOpen, setUnsavedConfirmOpen] = useState(false);
  const entrySaveRef = useRef<(() => Promise<boolean>) | null>(null);
  const pendingActionRef = useRef<(() => void) | null>(null);

  const canCreateEntry = perms.pages.entry && perms.actions.entries.create;
  const canSearch = perms.pages.search;
  const canAddParts = flags.canAddParts || perms.actions.entries.edit;
  const canEditEntry = perms.actions.entries.edit;
  const canDeleteEntry = perms.actions.entries.delete;
  const canPrintShare = flags.canPrintShareBill;
  const canViewDelivered = flags.canViewDeliveredVehicles;

  const optionalMenuItems = useMemo(() => {
    const items: { id: 'udhari' | 'carBazar' | 'parts' | 'phoneBook' | 'userGuide' | 'legal'; label: string; icon: React.ReactNode; desc: string }[] = [];
    if (perms.pages.udhari) {
      items.push({
        id: 'udhari',
        label: lang === 'hi' ? 'बकाया भुगतान' : 'Due Payment',
        desc: lang === 'hi' ? 'ग्राहकों की बकाया राशि देखें/जमा करें' : 'View or receive customer dues',
        icon: <WalletCards className="w-5 h-5" />,
      });
    }
    if (perms.pages.carBazar && perms.actions.carBazar.view) {
      items.push({
        id: 'carBazar',
        label: lang === 'hi' ? 'डीलर खाता' : 'Dealer A/C',
        desc: lang === 'hi' ? 'कार बाज़ार / डीलर खाते' : 'Car Bazar / dealer ledgers',
        icon: <Building2 className="w-5 h-5" />,
      });
    }
    if (perms.pages.parts && perms.actions.parts.view) {
      items.push({
        id: 'parts',
        label: lang === 'hi' ? 'पार्ट्स / बारकोड' : 'Parts / Barcode',
        desc: lang === 'hi' ? 'स्पेयर पार्ट्स सूची व बारकोड' : 'Spare parts list & barcodes',
        icon: <Package className="w-5 h-5" />,
      });
    }
    if (flags.canViewPhoneBook) {
      items.push({
        id: 'phoneBook',
        label: lang === 'hi' ? 'फोनबुक' : 'Phonebook',
        desc: lang === 'hi' ? 'ग्राहक व डीलर संपर्क नंबर' : 'Customer & dealer contacts',
        icon: <BookUser className="w-5 h-5" />,
      });
    }
    items.push({
      id: 'userGuide',
      label: lang === 'hi' ? 'यूज़र गाइड' : 'User Guide',
      desc: lang === 'hi' ? 'ऐप इस्तेमाल करने की गाइड व PDF डाउनलोड' : 'How to use the app & download PDF',
      icon: <BookOpen className="w-5 h-5" />,
    });
    items.push({
      id: 'legal',
      label: lang === 'hi' ? 'नीतियाँ व अकाउंट डिलीट' : 'Legal & Privacy',
      desc: lang === 'hi' ? 'Privacy Policy, T&C, Data Safety व Delete Account' : 'Privacy Policy, T&C, Data Safety & Account Deletion',
      icon: <FileText className="w-5 h-5" />,
    });
    return items;
  }, [perms, flags.canViewPhoneBook, lang]);

  const hasMoreMenu = optionalMenuItems.length > 0;
  const allowedStatuses: VehicleStatus[] = canViewDelivered ? ALL_STATUSES : WORKSHOP_STATUSES;

  // Single-gate visibility + financial masking applied across every Staff view
  const maskedVisibleEntries = useMemo(() => {
    return entries
      .filter((e) => isEntryVisibleToRole(e, perms, false))
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.createdAt.localeCompare(a.createdAt))
      .map((e) => maskEntryForRole(e, perms, { isAdmin: false, serverToday }));
  }, [entries, perms, serverToday]);

  const visibleEntriesOnly = useMemo(
    () => maskedVisibleEntries.map((m) => m.entry),
    [maskedVisibleEntries]
  );

  // Reset status filter cleanly if Admin revokes Delivered permission live
  const effectiveStatusFilter: 'ALL' | VehicleStatus =
    statusFilter === 'Delivered' && !canViewDelivered ? 'ALL' : statusFilter;

  const workshopFiltered = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    return maskedVisibleEntries.filter(({ entry: e }) => {
      if (effectiveStatusFilter !== 'ALL' && e.status !== effectiveStatusFilter) return false;
      if (!q) return true;
      return (
        e.registrationNumber.toLowerCase().includes(q) ||
        e.vehicleName.toLowerCase().includes(q) ||
        e.ownerName.toLowerCase().includes(q) ||
        (e.contactNumber || '').toLowerCase().includes(q) ||
        String(e.billNumber).includes(q)
      );
    });
  }, [maskedVisibleEntries, effectiveStatusFilter, quickQuery]);

  const statusCounts = useMemo(() => {
    const counts: Record<VehicleStatus, number> = {
      Pending: 0,
      'In Repair': 0,
      Ready: 0,
      Delivered: 0,
    };
    maskedVisibleEntries.forEach(({ entry }) => {
      counts[entry.status] = (counts[entry.status] || 0) + 1;
    });
    return counts;
  }, [maskedVisibleEntries]);

  const selectedEntryMasked = useMemo(() => {
    if (!selectedEntryId) return null;
    const raw = entries.find((e) => e.id === selectedEntryId && !e.isDeleted);
    if (!raw) return null;
    if (raw.status === 'Delivered' && !canViewDelivered) {
      return { raw, restricted: true as const };
    }
    return {
      raw,
      restricted: false as const,
      masked: maskEntryForRole(raw, perms, { isAdmin: false, serverToday }),
    };
  }, [selectedEntryId, entries, canViewDelivered, perms, serverToday]);

  const staffNavHistoryRef = useRef<StaffTab[]>([]);

  const safeNavigate = (next: StaffTab, pushHistory = true) => {
    const doNav = () => {
      if (pushHistory && activeTab !== next) {
        staffNavHistoryRef.current.push(activeTab);
        if (staffNavHistoryRef.current.length > 20) staffNavHistoryRef.current.shift();
        pushRealHistoryGuard();
      }
      setEntryDirty(false);
      setOpenNewEntryForm(next === 'entry');
      setEditTarget(null);
      setActiveTab(next);
    };
    if (activeTab === 'entry' && entryDirty && next !== 'entry') {
      pendingActionRef.current = doNav;
      setUnsavedConfirmOpen(true);
      return;
    }
    doNav();
  };

  const navigateBackFromLegal = () => {
    const prev = staffNavHistoryRef.current.pop();
    safeNavigate(prev && prev !== 'legal' ? prev : 'more', false);
  };

  const openEntryDetail = (entryId: string, withAddParts = false) => {
    pushRealHistoryGuard();
    setOpenAddPartsInitially(withAddParts);
    setSelectedEntryId(entryId);
  };

  const effectiveTab: StaffTab = (() => {
    if (activeTab === 'entry' && !canCreateEntry && !editTarget) return 'restricted';
    if (activeTab === 'search' && !canSearch) return 'restricted';
    if (activeTab === 'udhari' && !perms.pages.udhari) return 'restricted';
    if (activeTab === 'carBazar' && !(perms.pages.carBazar && perms.actions.carBazar.view)) return 'restricted';
    if (activeTab === 'parts' && !(perms.pages.parts && perms.actions.parts.view)) return 'restricted';
    if (activeTab === 'phoneBook' && !flags.canViewPhoneBook) return 'restricted';
    if (activeTab === 'more' && !hasMoreMenu) return 'workshop';
    return activeTab;
  })();

  // LIFO mobile Back stack: tab history -> entry detail modal -> unsaved entry confirm
  useBackHandler(effectiveTab !== 'workshop' && !unsavedConfirmOpen, () => {
    const history = staffNavHistoryRef.current;
    const prev = history[history.length - 1];
    const target: StaffTab = prev && prev !== effectiveTab ? prev : 'workshop';
    if (activeTab === 'entry' && entryDirty && target !== 'entry') {
      safeNavigate(target, false);
      return;
    }
    if (history.length > 0 && history[history.length - 1] === prev) {
      history.pop();
    }
    safeNavigate(target, false);
  });

  useBackHandler(Boolean(selectedEntryId), () => {
    setSelectedEntryId(null);
    setOpenAddPartsInitially(false);
  });

  useBackHandler(unsavedConfirmOpen, () => {
    setUnsavedConfirmOpen(false);
  });

  const displayGarageName = account?.garageName || profile.garageName || 'GK Auto Ledger';
  const staffName = userDisplayName?.trim() || account?.displayName?.trim() || userEmail.split('@')[0] || 'Staff';
  const anyFinancialAllowed = flags.canViewBillAmount || flags.canViewPaidAmount || flags.canViewDueAmount;

  return (
    <div className="min-h-[100dvh] flex flex-col bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100">
      {/* Lightweight Dedicated Staff Header — NO year switcher, NO backup/settings clutter */}
      <header className="sticky top-0 z-30 bg-[#0B1220] text-white border-b border-slate-800 px-3.5 sm:px-6 px-safe pt-[env(safe-area-inset-top)] min-h-14 flex items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={EMBLEM_IMG}
            alt="GK Auto Ledger"
            className="w-8 h-8 rounded-lg object-cover shrink-0 ring-1 ring-white/15"
          />
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight truncate">{displayGarageName}</div>
            <div className="flex items-center gap-1.5 text-[10px] leading-tight text-slate-300 mt-0.5 truncate">
              <span className="truncate font-medium">{staffName}</span>
              <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-bold tracking-wide shrink-0">
                {lang === 'hi' ? 'स्टाफ' : 'STAFF'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleLang}
            className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 inline-flex items-center gap-1 cursor-pointer"
            title={lang === 'hi' ? 'Switch to English' : 'हिंदी में बदलें'}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{lang === 'hi' ? 'EN' : 'हिं'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 flex items-center justify-center cursor-pointer"
            aria-label={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setLogoutConfirm(true)}
            className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-red-700/80 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            aria-label={lang === 'hi' ? 'लॉग आउट' : 'Logout'}
            title={lang === 'hi' ? 'लॉग आउट' : 'Logout'}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto p-3.5 sm:p-5 md:p-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] space-y-4 min-w-0">
        {effectiveTab === 'restricted' && (
          <AccessRestrictedView
            lang={lang}
            onBack={() => safeNavigate('workshop')}
            backLabel={lang === 'hi' ? 'वर्कशॉप गाड़ियां देखें' : 'Back to Workshop Cars'}
          />
        )}

        {/* TAB 1: Workshop Cars (Pending, In Repair, Ready; + Delivered only if enabled) */}
        {effectiveTab === 'workshop' && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>{lang === 'hi' ? 'वर्कशॉप में गाड़ियां' : 'Vehicles in Workshop'}</span>
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {canViewDelivered
                    ? lang === 'hi'
                      ? 'Pending, In Repair, Ready और Delivered गाड़ियां'
                      : 'Pending, In Repair, Ready & Delivered vehicles'
                    : lang === 'hi'
                    ? 'केवल Pending, In Repair और Ready गाड़ियां'
                    : 'Pending, In Repair & Ready vehicles only'}
                  {anyFinancialAllowed && flags.financialDateScope === 'today' && (
                    <span className="ml-1.5 font-semibold text-amber-700 dark:text-amber-400">
                      · {lang === 'hi' ? 'राशि: केवल आज की' : "Amounts: Today's only"}
                    </span>
                  )}
                </p>
              </div>
              {canCreateEntry && (
                <button
                  type="button"
                  onClick={() => safeNavigate('entry')}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>{lang === 'hi' ? 'नई एंट्री' : 'New Entry'}</span>
                </button>
              )}
            </div>

            {/* Compact Search Filter */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? 'गाड़ी नंबर, ग्राहक नाम, मोबाइल या बिल नंबर खोजें...'
                    : 'Search vehicle no., customer, phone, or bill #...'
                }
                className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] pl-9 pr-9 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {quickQuery && (
                <button
                  type="button"
                  onClick={() => setQuickQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Matching Filter Chips: All [allowed], Pending, In Repair, Ready (+ Delivered if allowed) */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  effectiveStatusFilter === 'ALL'
                    ? 'bg-blue-700 text-white'
                    : 'bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {lang === 'hi' ? 'सभी' : 'All'} ({maskedVisibleEntries.length})
              </button>
              {allowedStatuses.map((st) => {
                const active = effectiveStatusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-blue-700 text-white'
                        : 'bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {statusLabels[st][lang]} ({statusCounts[st]})
                  </button>
                );
              })}
            </div>

            {/* Vehicles in Workshop Cards — Matches DashboardView Drilldown Card Design */}
            {workshopFiltered.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-12 px-4 text-center space-y-2">
                <CarFront className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  {lang === 'hi' ? 'कोई गाड़ी नहीं मिली।' : 'No matching vehicles found.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {workshopFiltered.map(({ entry, showBill, showPaid, showDue }) => (
                  <div
                    key={entry.id}
                    onClick={() => openEntryDetail(entry.id, false)}
                    className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A26] hover:border-blue-400 dark:hover:border-blue-600 p-3.5 transition-colors cursor-pointer space-y-2"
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
                          <span className="font-medium">{entry.ownerName}</span>
                          {entry.vehicleName && (
                            <span className="font-semibold text-[#D35F5F] dark:text-[#E57373]">
                              {' '}· {entry.vehicleName}
                            </span>
                          )}
                        </div>
                        {entry.contactNumber && (
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                            {entry.contactNumber}
                          </div>
                        )}
                      </div>

                      {/* Right side: ONLY permitted amounts rendered (never dimmed or ₹0 placeholder) */}
                      {(showBill || showPaid || showDue) && (
                        <div className="text-right shrink-0 space-y-0.5 font-mono tabular-nums">
                          {showBill && (
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {lang === 'hi' ? 'बिल:' : 'Bill:'} {formatINR(entry.billAmount)}
                            </div>
                          )}
                          {showPaid && (
                            <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              {lang === 'hi' ? 'जमा:' : 'Paid:'} {formatINR(entry.totalPaid)}
                            </div>
                          )}
                          {showDue && (
                            <div
                              className={`text-[11px] font-bold ${
                                entry.dueAmount > 0
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {lang === 'hi' ? 'बकाया:' : 'Due:'} {formatINR(entry.dueAmount)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatDateDisplay(entry.entryDate)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                        <span className={`font-semibold ${getStatusTextClass(entry.status)}`}>
                          {statusLabels[entry.status][lang]}
                        </span>
                      </div>

                      {canAddParts && (
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            openEntryDetail(entry.id, true);
                          }}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-cyan-600/60 dark:border-cyan-500/60 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-900/50 text-[11px] font-semibold cursor-pointer shrink-0"
                        >
                          <PackagePlus className="w-3.5 h-3.5" />
                          <span>{lang === 'hi' ? '+ पार्ट्स' : '+ Parts'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: New Vehicle Entry */}
        {effectiveTab === 'entry' && (
          <EntryView
            lang={lang}
            uid={garageId}
            userEmail={userEmail}
            profile={profile}
            selectedYear={new Date().getFullYear()}
            entries={visibleEntriesOnly}
            carBazars={carBazars}
            partsCatalog={parts}
            serviceReminders={serviceReminders}
            staffMembers={staffMembers}
            openFormInitially={openNewEntryForm && canCreateEntry}
            editTarget={editTarget}
            canCreate={canCreateEntry}
            canEdit={canEditEntry}
            hideFinancials={!(flags.canViewBillAmount && flags.canViewPaidAmount && flags.canViewDueAmount)}
            onClearEditTarget={() => {
              setEditTarget(null);
              setOpenNewEntryForm(false);
              setActiveTab('workshop');
            }}
            onSelectEntry={(e) => openEntryDetail(e.id, false)}
            onDirtyChange={setEntryDirty}
            saveActionRef={entrySaveRef}
            onRequestCloseForm={(closeFn) => {
              pendingActionRef.current = closeFn;
              setUnsavedConfirmOpen(true);
            }}
            onToast={onToast}
          />
        )}

        {/* TAB 3: Quick Search */}
        {effectiveTab === 'search' && (
          <SearchView
            lang={lang}
            uid={garageId}
            allowDelivered={canViewDelivered}
            entries={visibleEntriesOnly}
            perms={perms}
            isAdmin={false}
            serverToday={serverToday}
            onSelectEntry={(e) => openEntryDetail(e.id, false)}
          />
        )}

        {/* TAB 4: Optional Menu List */}
        {effectiveTab === 'more' && (
          <div className="space-y-2.5">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {lang === 'hi' ? 'अन्य विकल्प' : 'More Tools'}
            </h2>
            <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {optionalMenuItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => safeNavigate(item.id)}
                  className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.desc}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Optional Enabled Views */}
        {effectiveTab === 'udhari' && (
          <UdhariView
            lang={lang}
            uid={garageId}
            userEmail={userEmail}
            profile={profile}
            entries={visibleEntriesOnly}
            payments={payments}
            carBazars={carBazars}
            canReceivePayment={perms.actions.payments.receivePayment}
            canExport={canPrintShare}
            onSelectEntry={(e) => openEntryDetail(e.id, false)}
            onOpenCarBazar={() => safeNavigate('carBazar')}
            onToast={onToast}
          />
        )}

        {effectiveTab === 'carBazar' && (
          <CarBazarView
            lang={lang}
            uid={garageId}
            userEmail={userEmail}
            profile={profile}
            carBazars={carBazars}
            entries={visibleEntriesOnly}
            payments={payments}
            canCreate={perms.actions.carBazar.create}
            canEdit={perms.actions.carBazar.edit}
            canDelete={perms.actions.carBazar.delete}
            canReceivePayment={perms.actions.payments.receivePayment}
            canExport={canPrintShare}
            onSelectEntry={(e) => openEntryDetail(e.id, false)}
            onClose={() => safeNavigate('more')}
            onToast={onToast}
          />
        )}

        {effectiveTab === 'parts' && (
          <PartsView
            lang={lang}
            uid={garageId}
            parts={parts}
            canCreate={perms.actions.parts.create}
            canEdit={perms.actions.parts.edit}
            canDelete={perms.actions.parts.delete}
            onToast={onToast}
          />
        )}

        {effectiveTab === 'phoneBook' && (
          <PhoneBookView
            lang={lang}
            entries={visibleEntriesOnly}
            carBazars={carBazars}
            onClose={() => safeNavigate('more')}
          />
        )}

        {effectiveTab === 'userGuide' && (
          <UserGuideView
            lang={lang}
            garageName={displayGarageName}
            onClose={() => safeNavigate('more', false)}
            onToast={onToast}
          />
        )}

        {effectiveTab === 'legal' && (
          <LegalCenterView
            lang={lang}
            onBack={navigateBackFromLegal}
            backLabel={lang === 'hi' ? 'वापस जाएं' : 'Back'}
            onToast={onToast}
            authUser={{
              uid: userUid,
              email: userEmail,
              displayName: userDisplayName,
              garageId,
              garageName: displayGarageName,
              role: 'user',
            }}
          />
        )}
      </main>

      {/* Bottom Navigation Bar — Clean, Gated to Only Enabled Sections */}
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-white dark:bg-[#131A26] border-t border-slate-200 dark:border-slate-800 px-2 pt-1.5 pb-safe no-print">
        <div className="max-w-4xl mx-auto flex items-center justify-around gap-1">
          <button
            type="button"
            onClick={() => safeNavigate('workshop')}
            className={`flex-1 min-w-0 py-1.5 rounded-lg flex flex-col items-center justify-center cursor-pointer transition-colors ${
              activeTab === 'workshop' ? 'text-blue-700 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Wrench className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-0.5 truncate max-w-full">
              {lang === 'hi' ? 'वर्कशॉप' : 'Workshop'}
            </span>
          </button>

          {canCreateEntry && (
            <button
              type="button"
              onClick={() => safeNavigate('entry')}
              className={`flex-1 min-w-0 py-1.5 rounded-lg flex flex-col items-center justify-center cursor-pointer transition-colors ${
                activeTab === 'entry' ? 'text-blue-700 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <FilePlus2 className="w-5 h-5" />
              <span className="text-[10px] font-semibold mt-0.5 truncate max-w-full">
                {lang === 'hi' ? 'नई एंट्री' : 'New Entry'}
              </span>
            </button>
          )}

          {canSearch && (
            <button
              type="button"
              onClick={() => safeNavigate('search')}
              className={`flex-1 min-w-0 py-1.5 rounded-lg flex flex-col items-center justify-center cursor-pointer transition-colors ${
                activeTab === 'search' ? 'text-blue-700 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Search className="w-5 h-5" />
              <span className="text-[10px] font-semibold mt-0.5 truncate max-w-full">
                {lang === 'hi' ? 'खोजें' : 'Search'}
              </span>
            </button>
          )}

          {hasMoreMenu && (
            <button
              type="button"
              onClick={() => safeNavigate('more')}
              className={`flex-1 min-w-0 py-1.5 rounded-lg flex flex-col items-center justify-center cursor-pointer transition-colors ${
                ['more', 'udhari', 'carBazar', 'parts', 'phoneBook', 'userGuide', 'legal'].includes(activeTab)
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Menu className="w-5 h-5" />
              <span className="text-[10px] font-semibold mt-0.5 truncate max-w-full">
                {lang === 'hi' ? 'अन्य' : 'More'}
              </span>
            </button>
          )}
        </div>
      </nav>

      {/* Entry Detail Modal — Single-Gate Masking + Inline "+ Parts" */}
      {selectedEntryMasked?.restricted ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 no-print">
          <div className="w-full max-w-md">
            <AccessRestrictedView
              lang={lang}
              title={lang === 'hi' ? 'Delivered गाड़ी प्रतिबंधित' : 'Delivered Vehicle Restricted'}
              message={
                lang === 'hi'
                  ? 'Admin ने आपके खाते के लिए Delivered गाड़ियों की अनुमति बंद रखी है।'
                  : 'Your Garage Admin has not enabled access to Delivered vehicles for your account.'
              }
              onBack={() => setSelectedEntryId(null)}
              backLabel={lang === 'hi' ? 'बंद करें' : 'Close'}
            />
          </div>
        </div>
      ) : (
        <EntryDetailModal
          entry={selectedEntryMasked?.masked.entry || null}
          payments={payments}
          editHistory={[]}
          profile={profile}
          lang={lang}
          uid={garageId}
          userEmail={userEmail}
          currentUserUid={userUid}
          currentUserName={staffName}
          currentUserRole="STAFF"
          perms={perms}
          isAdmin={false}
          serverToday={serverToday}
          openAddPartsInitially={openAddPartsInitially}
          canEdit={canEditEntry}
          canDelete={canDeleteEntry}
          canAddParts={canAddParts}
          canReceivePayment={perms.actions.payments.receivePayment}
          canReversePayment={perms.actions.payments.reversePayment}
          canExport={canPrintShare}
          canViewAuditLogs={flags.canViewAuditLogs}
          onClose={() => {
            setSelectedEntryId(null);
            setOpenAddPartsInitially(false);
          }}
          onEdit={(e) => {
            const raw = entries.find((item) => item.id === e.id && !item.isDeleted) || e;
            setEditTarget(raw);
            setOpenNewEntryForm(false);
            setActiveTab('entry');
          }}
          onToast={onToast}
        />
      )}

      {/* Unsaved Entry Confirm */}
      {unsavedConfirmOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 no-print">
          <div className="max-w-sm w-full rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {lang === 'hi' ? 'एंट्री सेव नहीं हुई है' : 'Unsaved Changes'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {lang === 'hi'
                ? 'क्या आप बाहर निकलने से पहले इस एंट्री को सेव करना चाहते हैं?'
                : 'Do you want to save this entry before leaving?'}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnsavedConfirmOpen(false)}
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {lang === 'hi' ? 'यहीं रुकें' : 'Stay'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setUnsavedConfirmOpen(false);
                  const fn = pendingActionRef.current;
                  pendingActionRef.current = null;
                  setEntryDirty(false);
                  fn?.();
                }}
                className="h-9 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'hi' ? 'छोड़कर जाएं' : 'Discard'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (entrySaveRef.current) {
                    const ok = await entrySaveRef.current();
                    if (ok) {
                      setUnsavedConfirmOpen(false);
                      const fn = pendingActionRef.current;
                      pendingActionRef.current = null;
                      setEntryDirty(false);
                      fn?.();
                    }
                  }
                }}
                className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'hi' ? 'सेव करें' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Logout Confirm */}
      <ConfirmModal
        open={logoutConfirm}
        danger
        title={lang === 'hi' ? 'लॉग आउट करें?' : 'Sign Out?'}
        message={
          lang === 'hi'
            ? 'क्या आप वाकई अपने खाते से लॉग आउट करना चाहते हैं?'
            : 'Are you sure you want to sign out of your account?'
        }
        confirmLabel={lang === 'hi' ? 'लॉग आउट' : 'Logout'}
        cancelLabel={lang === 'hi' ? 'रद्द करें' : 'Cancel'}
        onConfirm={() => {
          setLogoutConfirm(false);
          onSignOut();
        }}
        onCancel={() => setLogoutConfirm(false)}
      />

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[80] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shadow-lg max-w-[90vw] text-center no-print">
          {toast}
        </div>
      )}
    </div>
  );
};
