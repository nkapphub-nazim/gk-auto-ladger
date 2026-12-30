import React, { useMemo, useState } from 'react';
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  FilePlus2,
  MessageCircle,
  PauseCircle,
  Phone,
  PlayCircle,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  EntryVehiclePrefill,
  GarageProfile,
  Language,
  ServiceReminder,
} from '../types/garage';
import { formatDateDisplay, getStrings, todayISO } from '../lib/i18n';
import {
  addMonthsSafeISO,
  buildServiceReminderWhatsAppUrl,
  getDaysDeltaFromDue,
  getEffectiveDueDate,
  getReminderLiveState,
  isCurrentMonthAlert,
} from '../lib/serviceReminder';
import {
  deleteServiceReminder,
  pauseOrOffServiceReminder,
  recordReminderSent,
  resetServiceReminderCycle,
  resumeServiceReminder,
  snoozeServiceReminder,
} from '../lib/garageStore';
import { normalizeIndianPhone } from '../lib/exportService';
import { ConfirmModal } from './ConfirmModal';
import { WhatsAppConfirmModal } from './WhatsAppConfirmModal';
import { FormLegend, OptionalTag, RequiredMark } from './FormFieldHelpers';
import { useBackHandler } from '../lib/backStack';

interface ServiceReminderViewProps {
  lang: Language;
  uid: string;
  profile: GarageProfile;
  reminders: ServiceReminder[];
  canCreateEntry?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onOpenNewEntryWithVehicle: (prefill: EntryVehiclePrefill) => void;
  onClose?: () => void;
  onToast: (msg: string) => void;
}

type ReminderTab = 'due_alert' | 'this_month' | 'upcoming' | 'paused_off';
type ReasonFilter = 'ALL' | 'km' | 'time' | 'snoozed';

const PAUSE_REASONS_HI = [
  'बाद में सर्विस कराएंगे',
  'ग्राहक शहर से बाहर शिफ्ट',
  'गाड़ी बिक गई',
  'बाहर सर्विस करा ली',
  'ग्राहक रिस्पॉन्स नहीं दे रहे',
  'गलत नंबर',
  'अन्य',
];

const PAUSE_REASONS_EN = [
  'Will service later',
  'Customer shifted',
  'Car sold',
  'Serviced elsewhere',
  'Customer not responding',
  'Wrong number',
  'Other',
];

export const ServiceReminderView: React.FC<ServiceReminderViewProps> = ({
  lang,
  uid,
  profile,
  reminders,
  canCreateEntry = true,
  canEdit = true,
  canDelete = true,
  onOpenNewEntryWithVehicle,
  onClose,
  onToast,
}) => {
  const t = getStrings(lang);
  const sr = t.serviceReminder;
  const today = todayISO();

  const [activeTab, setActiveTab] = useState<ReminderTab>('due_alert');
  const [reasonFilter, setReasonFilter] = useState<ReasonFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal states
  const [snoozeTarget, setSnoozeTarget] = useState<ServiceReminder | null>(null);
  const [snoozeDate, setSnoozeDate] = useState('');
  const [snoozeNote, setSnoozeNote] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const [resetTarget, setResetTarget] = useState<ServiceReminder | null>(null);
  const [resetSource, setResetSource] = useState<'garage' | 'elsewhere'>('garage');
  const [resetDate, setResetDate] = useState(today);
  const [resetKm, setResetKm] = useState('');
  const [resetNotes, setResetNotes] = useState('');

  const [pauseTarget, setPauseTarget] = useState<ServiceReminder | null>(null);
  const [pauseMode, setPauseMode] = useState<'paused' | 'off'>('paused');
  const [pauseReason, setPauseReason] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<ServiceReminder | null>(null);
  const [waConfirm, setWaConfirm] = useState<{
    reminder: ServiceReminder;
    url: string;
  } | null>(null);

  useBackHandler(Boolean(snoozeTarget), () => {
    if (!busyAction) setSnoozeTarget(null);
  });
  useBackHandler(Boolean(resetTarget), () => {
    if (!busyAction) setResetTarget(null);
  });
  useBackHandler(Boolean(pauseTarget), () => {
    if (!busyAction) setPauseTarget(null);
  });

  const categorized = useMemo(() => {
    const dueAlert: ServiceReminder[] = [];
    const thisMonth: ServiceReminder[] = [];
    const upcoming: ServiceReminder[] = [];
    const pausedOff: ServiceReminder[] = [];
    let overdueCount = 0;

    for (const r of reminders) {
      const live = getReminderLiveState(r, today);
      if (live === 'paused' || live === 'off') {
        pausedOff.push(r);
        continue;
      }
      if (live === 'overdue') {
        overdueCount++;
        dueAlert.push(r);
      } else if (live === 'due_soon') {
        dueAlert.push(r);
      } else {
        upcoming.push(r);
      }
      if (isCurrentMonthAlert(r, today)) {
        thisMonth.push(r);
      }
    }

    const byDueAsc = (a: ServiceReminder, b: ServiceReminder) =>
      getEffectiveDueDate(a).localeCompare(getEffectiveDueDate(b));
    const byUpdatedDesc = (a: ServiceReminder, b: ServiceReminder) =>
      (b.inactiveAt || b.updatedAt || '').localeCompare(a.inactiveAt || a.updatedAt || '');

    dueAlert.sort(byDueAsc);
    thisMonth.sort(byDueAsc);
    upcoming.sort(byDueAsc);
    pausedOff.sort(byUpdatedDesc);

    return { dueAlert, thisMonth, upcoming, pausedOff, overdueCount };
  }, [reminders, today]);

  const visibleList = useMemo(() => {
    const base =
      activeTab === 'due_alert'
        ? categorized.dueAlert
        : activeTab === 'this_month'
        ? categorized.thisMonth
        : activeTab === 'upcoming'
        ? categorized.upcoming
        : categorized.pausedOff;

    const q = searchQuery.trim().toLowerCase();
    return base.filter((r) => {
      if (activeTab !== 'paused_off' && reasonFilter !== 'ALL') {
        if (reasonFilter === 'snoozed') {
          if (r.status !== 'snoozed') return false;
        } else if (reasonFilter === 'km') {
          if (r.dueReason !== 'km' && r.dueReason !== 'both') return false;
        } else if (reasonFilter === 'time') {
          if (r.dueReason !== 'time' && r.dueReason !== 'both') return false;
        }
      }
      if (!q) return true;
      return (
        r.registrationNumber.toLowerCase().includes(q) ||
        r.normalizedRegNo.toLowerCase().includes(q) ||
        r.ownerName.toLowerCase().includes(q) ||
        r.contactNumber.toLowerCase().includes(q) ||
        r.alternateContactNumber.toLowerCase().includes(q) ||
        r.vehicleName.toLowerCase().includes(q) ||
        r.vehicleCompany.toLowerCase().includes(q) ||
        r.address.toLowerCase().includes(q)
      );
    });
  }, [activeTab, categorized, reasonFilter, searchQuery]);

  const handleLogWhatsAppSent = async (r: ServiceReminder) => {
    if (!canEdit) return;
    try {
      await recordReminderSent(uid, r);
    } catch {
      // Do not interrupt opening WhatsApp if logging hits an offline hiccup
    }
  };

  const openSnoozeModal = (r: ServiceReminder) => {
    const baseDate = getEffectiveDueDate(r) > today ? getEffectiveDueDate(r) : today;
    setSnoozeDate(addMonthsSafeISO(baseDate, 1));
    setSnoozeNote(r.snoozeNote || '');
    setSnoozeTarget(r);
  };

  const handleConfirmSnooze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snoozeTarget || !snoozeDate) return;
    setBusyAction(true);
    try {
      await snoozeServiceReminder(uid, snoozeTarget, snoozeDate, snoozeNote.trim());
      onToast(sr.snoozedToast);
      setSnoozeTarget(null);
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  };

  const openResetModal = (r: ServiceReminder) => {
    setResetSource('garage');
    setResetDate(today);
    setResetKm(String(Math.max(r.latestOdometerKm || 0, r.lastServiceKm || 0)));
    setResetNotes(r.serviceNotes || '');
    setResetTarget(r);
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || !resetDate) return;
    setBusyAction(true);
    try {
      const prefix =
        resetSource === 'elsewhere'
          ? lang === 'hi'
            ? '[बाहर सर्विस]'
            : '[Serviced elsewhere]'
          : lang === 'hi'
          ? '[गैराज सर्विस]'
          : '[Garage service]';
      const noteText = resetNotes.trim() ? `${prefix} ${resetNotes.trim()}` : prefix;
      await resetServiceReminderCycle(uid, resetTarget, {
        serviceDate: resetDate,
        serviceKm: Math.max(0, Number(resetKm) || 0),
        serviceNotes: noteText,
      });
      onToast(sr.cycleResetToast);
      setResetTarget(null);
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  };

  const openPauseModal = (r: ServiceReminder) => {
    setPauseMode('paused');
    setPauseReason('');
    setPauseTarget(r);
  };

  const handleConfirmPause = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pauseTarget) return;
    if (!pauseReason.trim()) {
      onToast(sr.reasonRequired);
      return;
    }
    setBusyAction(true);
    try {
      await pauseOrOffServiceReminder(uid, pauseTarget, pauseMode, pauseReason.trim());
      onToast(sr.pausedToast);
      setPauseTarget(null);
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleResume = async (r: ServiceReminder) => {
    setBusyAction(true);
    try {
      await resumeServiceReminder(uid, r);
      onToast(sr.reactivatedToast);
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyAction(true);
    try {
      await deleteServiceReminder(uid, deleteTarget.id);
      onToast(sr.deletedToast);
      setDeleteTarget(null);
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  };

  const reasonLabel = (r: ServiceReminder) => {
    if (r.dueReason === 'snoozed') return sr.dueBySnoozed;
    if (r.dueReason === 'both') return sr.dueByBoth;
    if (r.dueReason === 'km') return sr.dueByKm;
    return sr.dueByTime;
  };

  const sourceLabel = (src: ServiceReminder['avgSource']) => {
    if (src === 'blended') return sr.blendedTag;
    if (src === 'observed') return sr.observedTag;
    return sr.manualTag;
  };

  const pauseChips = lang === 'hi' ? PAUSE_REASONS_HI : PAUSE_REASONS_EN;

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <BellRing className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>{sr.title}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{sr.subtitle}</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            title={t.common.close}
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('this_month')}
          className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
            activeTab === 'this_month'
              ? 'bg-blue-700 text-white border-blue-700'
              : 'bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-800 hover:border-blue-400'
          }`}
        >
          <div className={`text-[11px] font-medium ${activeTab === 'this_month' ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
            {sr.kpiThisMonth}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{categorized.thisMonth.length}</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('due_alert')}
          className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
            activeTab === 'due_alert'
              ? 'bg-red-600 text-white border-red-600'
              : 'bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-800 hover:border-red-400'
          }`}
        >
          <div className={`text-[11px] font-medium ${activeTab === 'due_alert' ? 'text-red-100' : 'text-slate-500 dark:text-slate-400'}`}>
            {sr.kpiOverdue}
          </div>
          <div className={`text-2xl font-bold font-mono tabular-nums mt-1 ${activeTab === 'due_alert' ? 'text-white' : 'text-red-600 dark:text-red-400'}`}>
            {categorized.overdueCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('upcoming')}
          className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
            activeTab === 'upcoming'
              ? 'bg-emerald-700 text-white border-emerald-700'
              : 'bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-800 hover:border-emerald-400'
          }`}
        >
          <div className={`text-[11px] font-medium ${activeTab === 'upcoming' ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'}`}>
            {sr.kpiUpcoming}
          </div>
          <div className={`text-2xl font-bold font-mono tabular-nums mt-1 ${activeTab === 'upcoming' ? 'text-white' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {categorized.upcoming.length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('paused_off')}
          className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
            activeTab === 'paused_off'
              ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-800'
              : 'bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-800 hover:border-slate-400'
          }`}
        >
          <div className={`text-[11px] font-medium ${activeTab === 'paused_off' ? 'text-slate-300 dark:text-slate-600' : 'text-slate-500 dark:text-slate-400'}`}>
            {sr.kpiPausedOff}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{categorized.pausedOff.length}</div>
        </button>
      </div>

      {/* Tabs + Search + Reason Chips */}
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'due_alert', label: `${sr.tabDueAlert} (${categorized.dueAlert.length})` },
              { id: 'this_month', label: `${sr.tabThisMonth} (${categorized.thisMonth.length})` },
              { id: 'upcoming', label: `${sr.tabUpcoming} (${categorized.upcoming.length})` },
              { id: 'paused_off', label: `${sr.tabPausedOff} (${categorized.pausedOff.length})` },
            ] as const
          ).map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setActiveTab(tabItem.id)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === tabItem.id
                  ? 'bg-blue-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={sr.searchPlaceholder}
              className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] pl-9 pr-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {activeTab !== 'paused_off' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: sr.filterAll },
                  { id: 'km', label: sr.filterKm },
                  { id: 'time', label: sr.filterTime },
                  { id: 'snoozed', label: sr.filterSnoozed },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setReasonFilter(chip.id)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    reasonFilter === chip.id
                      ? 'bg-purple-100 dark:bg-purple-950/60 border-purple-400 dark:border-purple-600 text-purple-900 dark:text-purple-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Cards List */}
      {visibleList.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-14 px-6 text-center">
          <CalendarClock className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
            {activeTab === 'paused_off' ? sr.noPaused : sr.noReminders}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {visibleList.map((r) => {
            const live = getReminderLiveState(r, today);
            const effectiveDue = getEffectiveDueDate(r);
            const delta = getDaysDeltaFromDue(r, today);
            const remainingKm = Math.max(0, r.nextDueKm - r.latestOdometerKm);
            const driven = Math.max(0, r.latestOdometerKm - r.lastServiceKm);
            const pct = r.intervalKm > 0 ? Math.min(100, Math.round((driven / r.intervalKm) * 100)) : 0;
            const phoneNorm = normalizeIndianPhone(r.contactNumber);
            const waUrl = phoneNorm ? buildServiceReminderWhatsAppUrl(r, profile, lang, today) : '';

            if (activeTab === 'paused_off') {
              return (
                <div
                  key={r.id}
                  className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-base text-slate-900 dark:text-slate-100">
                          {r.registrationNumber}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            r.status === 'paused'
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {r.status === 'paused' ? sr.statusPaused : sr.statusOff}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {r.vehicleCompany ? `${r.vehicleCompany} ` : ''}{r.vehicleName} · {r.ownerName}
                      </div>
                      {r.contactNumber && (
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {r.contactNumber}
                          {r.alternateContactNumber ? ` / ${r.alternateContactNumber}` : ''}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-3 space-y-1 text-xs">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {lang === 'hi' ? 'कारण:' : 'Reason:'}{' '}
                      <span className="font-normal text-slate-600 dark:text-slate-300">
                        {r.inactiveReason || '—'}
                      </span>
                    </div>
                    {r.inactiveAt && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {sr.inactiveOn}: {formatDateDisplay(r.inactiveAt.slice(0, 10))}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                      {sr.lastService}: {formatDateDisplay(r.lastServiceDate)} ({r.lastServiceKm.toLocaleString('en-IN')} KM)
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {canEdit && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleResume(r)}
                        className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                      >
                        <PlayCircle className="w-4 h-4" />
                        {sr.resumeBtn}
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => setDeleteTarget(r)}
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        {sr.deleteBtn}
                      </button>
                    )}
                  </div>
                </div>
              );
            }

            const countdownText =
              delta < 0
                ? lang === 'hi'
                  ? `${Math.abs(delta)} ${sr.overdueBy}`
                  : `${Math.abs(delta)} ${sr.overdueBy}`
                : delta === 0
                ? sr.dueToday
                : live === 'due_soon'
                ? `${delta} ${sr.dueIn}`
                : `${delta} ${sr.daysLeft}`;

            const countdownCls =
              live === 'overdue'
                ? 'bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                : live === 'due_soon'
                ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';

            const approxMonthlyKm = Math.round(r.avgKmPerDayEffective * 30);

            return (
              <div
                key={r.id}
                className={`rounded-2xl bg-white dark:bg-[#131A26] border p-4 space-y-3 ${
                  live === 'overdue'
                    ? 'border-red-300 dark:border-red-800'
                    : live === 'due_soon'
                    ? 'border-amber-300 dark:border-amber-800'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Top header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-base text-slate-900 dark:text-slate-100">
                        {r.registrationNumber}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                        {r.customerType === 'CarBazar'
                          ? r.carBazarName || (lang === 'hi' ? 'डीलर खाता' : 'Dealer Account')
                          : 'General'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                        {reasonLabel(r)}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-200 mt-0.5 truncate">
                      {r.vehicleCompany ? `${r.vehicleCompany} ` : ''}{r.vehicleName}
                    </div>
                  </div>
                  <span className={`px-2 py-1 rounded-lg border text-[11px] font-bold whitespace-nowrap shrink-0 tabular-nums ${countdownCls}`}>
                    {countdownText}
                  </span>
                </div>

                {/* Owner info */}
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{r.ownerName}</div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {r.contactNumber && <span>{r.contactNumber}</span>}
                    {r.alternateContactNumber && <span>Alt: {r.alternateContactNumber}</span>}
                  </div>
                  {r.address && <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{r.address}</div>}
                </div>

                {/* Dates & KM Grid */}
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-slate-50 dark:bg-[#0B0F19] p-2.5 border border-slate-100 dark:border-slate-800">
                    <div className="text-slate-500 dark:text-slate-400">{sr.lastService}</div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                      {formatDateDisplay(r.lastServiceDate)}
                    </div>
                    <div className="font-mono text-slate-500 tabular-nums">
                      {r.lastServiceKm.toLocaleString('en-IN')} KM
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-50 dark:bg-[#0B0F19] p-2.5 border border-slate-100 dark:border-slate-800">
                    <div className="text-slate-500 dark:text-slate-400">{sr.nextDueDate}</div>
                    <div className="font-bold text-blue-700 dark:text-blue-400 tabular-nums mt-0.5">
                      {formatDateDisplay(effectiveDue)}
                    </div>
                    {r.status === 'snoozed' && r.nextDueDate && r.nextDueDate !== effectiveDue && (
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {sr.originalDue}: {formatDateDisplay(r.nextDueDate)}
                      </div>
                    )}
                    {r.avgKmPerDayEffective <= 0 && remainingKm > 0 && (
                      <div className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">
                        {sr.addAvgHint}
                      </div>
                    )}
                  </div>
                </div>

                {/* Progress bar for KM */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">
                      {sr.latestMeter}: <strong className="font-mono text-slate-800 dark:text-slate-200">{r.latestOdometerKm.toLocaleString('en-IN')} KM</strong>
                    </span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {sr.nextDueKm}: {r.nextDueKm.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        pct >= 100 ? 'bg-red-600' : pct >= 85 ? 'bg-amber-500' : 'bg-blue-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                    <span className="tabular-nums">
                      {sr.remainingKm}: <strong className="font-mono">{remainingKm.toLocaleString('en-IN')} KM</strong>
                    </span>
                    <span className="tabular-nums">
                      {sr.avgUsage}: <strong className="font-mono">{r.avgKmPerDayEffective}</strong> km/d (~{approxMonthlyKm}/m) ·{' '}
                      <span className="text-purple-700 dark:text-purple-400 font-semibold">{sourceLabel(r.avgSource)}</span>
                    </span>
                  </div>
                </div>

                {/* Notes / Sent Badge */}
                {(r.serviceNotes || r.snoozeNote || r.lastReminderCount > 0) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                      {r.snoozeNote || r.serviceNotes}
                    </span>
                    {r.lastReminderCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold tabular-nums">
                        {sr.sentBadge}: {r.lastReminderCount} {sr.times}
                        {r.lastReminderSentAt ? ` (${formatDateDisplay(r.lastReminderSentAt.slice(0, 10))})` : ''}
                      </span>
                    )}
                  </div>
                )}

                {/* Primary Actions: WhatsApp & Call */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {waUrl ? (
                    <button
                      type="button"
                      onClick={() => setWaConfirm({ reminder: r, url: waUrl })}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      {sr.whatsappBtn}
                    </button>
                  ) : (
                    <span className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 text-xs font-semibold">
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      No Mobile
                    </span>
                  )}

                  {r.contactNumber ? (
                    <a
                      href={`tel:${r.contactNumber.replace(/[^+\d]/g, '')}`}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-xs font-semibold transition-colors"
                    >
                      <Phone className="w-4 h-4 shrink-0" />
                      {sr.callBtn}
                    </a>
                  ) : (
                    <span className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 text-xs font-semibold">
                      <Phone className="w-4 h-4 shrink-0" />
                      —
                    </span>
                  )}
                </div>

                {/* Secondary Actions */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => openSnoozeModal(r)}
                        className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold cursor-pointer"
                      >
                        <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{sr.snoozeBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openResetModal(r)}
                        className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-[11px] font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{sr.resetCycleBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openPauseModal(r)}
                        className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-[11px] font-semibold cursor-pointer"
                      >
                        <PauseCircle className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{sr.pauseOffBtn}</span>
                      </button>
                    </>
                  )}
                  {canCreateEntry && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenNewEntryWithVehicle({
                          customerType: r.customerType,
                          carBazarId: r.carBazarId || undefined,
                          ownerName: r.ownerName,
                          contactNumber: r.contactNumber,
                          alternateContactNumber: r.alternateContactNumber,
                          address: r.address,
                          registrationNumber: r.registrationNumber,
                          vehicleName: r.vehicleName,
                          vehicleCompany: r.vehicleCompany,
                          meterReading: r.latestOdometerKm || undefined,
                        })
                      }
                      className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 hover:bg-purple-100 text-[11px] font-semibold cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{sr.newEntryBtn}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Snooze Modal */}
      {snoozeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 no-print" onClick={() => setSnoozeTarget(null)}>
          <form
            onSubmit={handleConfirmSnooze}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{sr.snoozeModalTitle}</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">{snoozeTarget.registrationNumber} · {snoozeTarget.ownerName}</p>
              </div>
              <button type="button" onClick={() => setSnoozeTarget(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <FormLegend lang={lang} />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const base = getEffectiveDueDate(snoozeTarget) > today ? getEffectiveDueDate(snoozeTarget) : today;
                  setSnoozeDate(addMonthsSafeISO(base, 1));
                }}
                className="h-10 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold cursor-pointer"
              >
                {sr.snoozePlus1}
              </button>
              <button
                type="button"
                onClick={() => {
                  const base = getEffectiveDueDate(snoozeTarget) > today ? getEffectiveDueDate(snoozeTarget) : today;
                  setSnoozeDate(addMonthsSafeISO(base, 2));
                }}
                className="h-10 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold cursor-pointer"
              >
                {sr.snoozePlus2}
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {sr.snoozeDate}<RequiredMark />
              </label>
              <input
                type="date"
                required
                value={snoozeDate}
                onChange={(e) => setSnoozeDate(e.target.value)}
                className={modalInputCls}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {sr.snoozeNote}<OptionalTag lang={lang} />
              </label>
              <input
                type="text"
                maxLength={280}
                value={snoozeNote}
                onChange={(e) => setSnoozeNote(e.target.value)}
                className={modalInputCls}
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setSnoozeTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer">
                {t.common.cancel}
              </button>
              <button type="submit" disabled={busyAction} className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer">
                {t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset / Serviced Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 no-print" onClick={() => setResetTarget(null)}>
          <form
            onSubmit={handleConfirmReset}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{sr.resetModalTitle}</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">{resetTarget.registrationNumber} · {resetTarget.ownerName}</p>
              </div>
              <button type="button" onClick={() => setResetTarget(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <FormLegend lang={lang} />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setResetSource('garage')}
                className={`h-10 rounded-lg border text-xs font-semibold cursor-pointer ${
                  resetSource === 'garage'
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {sr.servicedAtGarage}
              </button>
              <button
                type="button"
                onClick={() => setResetSource('elsewhere')}
                className={`h-10 rounded-lg border text-xs font-semibold cursor-pointer ${
                  resetSource === 'elsewhere'
                    ? 'bg-blue-700 border-blue-700 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {sr.servicedElsewhere}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {sr.serviceDate}<RequiredMark />
                </label>
                <input type="date" required value={resetDate} onChange={(e) => setResetDate(e.target.value)} className={modalInputCls} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {sr.serviceMeterKm}<RequiredMark />
                </label>
                <input type="number" min={0} required value={resetKm} onChange={(e) => setResetKm(e.target.value)} className={`${modalInputCls} font-mono`} />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {sr.serviceNotes}<OptionalTag lang={lang} />
              </label>
              <input type="text" maxLength={500} value={resetNotes} onChange={(e) => setResetNotes(e.target.value)} className={modalInputCls} />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer">
                {t.common.cancel}
              </button>
              <button type="submit" disabled={busyAction} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer">
                <CheckCircle2 className="w-4 h-4" />
                {t.common.confirm}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pause / Turn Off Modal */}
      {pauseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 no-print" onClick={() => setPauseTarget(null)}>
          <form
            onSubmit={handleConfirmPause}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{sr.pauseModalTitle}</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">{pauseTarget.registrationNumber} · {pauseTarget.ownerName}</p>
              </div>
              <button type="button" onClick={() => setPauseTarget(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPauseMode('paused')}
                className={`h-10 rounded-lg border text-xs font-semibold cursor-pointer ${
                  pauseMode === 'paused'
                    ? 'bg-amber-600 border-amber-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {sr.actionPause}
              </button>
              <button
                type="button"
                onClick={() => setPauseMode('off')}
                className={`h-10 rounded-lg border text-xs font-semibold cursor-pointer ${
                  pauseMode === 'off'
                    ? 'bg-slate-800 border-slate-800 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {sr.actionOff}
              </button>
            </div>

            <FormLegend lang={lang} />

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                {sr.reasonRequired}<RequiredMark />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {pauseChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setPauseReason(chip)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      pauseReason === chip
                        ? 'bg-amber-100 dark:bg-amber-950/60 border-amber-400 text-amber-900 dark:text-amber-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                required
                maxLength={280}
                value={pauseReason}
                onChange={(e) => setPauseReason(e.target.value)}
                placeholder={sr.reasonRequired}
                className={modalInputCls}
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setPauseTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer">
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={busyAction || !pauseReason.trim()}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {t.common.confirm}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={sr.deleteConfirmTitle}
        message={
          deleteTarget
            ? `${sr.deleteConfirmMsg} (${deleteTarget.registrationNumber} — ${deleteTarget.ownerName})`
            : sr.deleteConfirmMsg
        }
        confirmLabel={sr.deleteBtn}
        cancelLabel={t.common.cancel}
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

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
            void handleLogWhatsAppSent(target);
          }
        }}
      />
    </div>
  );
};

const modalInputCls =
  'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600';
