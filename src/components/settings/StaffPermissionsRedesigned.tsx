import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarOff,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Pause,
  Play,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { InfoButton } from '../InfoButton';
import type {
  AccessFlags,
  AppAccount,
  GarageAccessSchedule,
  GarageProfile,
  GarageRecord,
  Language,
  MemberAccessMode,
  MemberPermissionsDoc,
  MemberScheduleOverride,
  NavTab,
  PermissionPreset,
  StaffMember,
  UserPermissions,
  UserRole,
} from '../../types/garage';
import { getStrings } from '../../lib/i18n';
import { deleteStaffMember, saveStaffMember } from '../../lib/garageStore';
import {
  garageAdminDeleteStaffMember,
  garageAdminSetMemberApproval,
  rotateGarageJoinCode,
  saveMemberPermissions,
  updateMemberScheduleOverride,
} from '../../lib/accountStore';
import { ConfirmModal } from '../ConfirmModal';
import {
  DEFAULT_ACCESS_SCHEDULE,
  evaluateStaffAccess,
  formatDisplayDate,
  formatShortOvertimeUntil,
  formatTime12h,
  getEndOfTodayMs,
  normalizeAccessSchedule,
  saveAccessSchedule,
  WEEKDAY_LABELS,
} from '../../lib/accessControl';
import {
  clonePermissions,
  getAccessFlags,
  getPresetPermissions,
  normalizePermissions,
} from '../../lib/permissions';
import { inpClass, SettingsToggle } from './SettingsPrimitives';
import { FormLegend, OptionalTag, RequiredMark } from '../FormFieldHelpers';
export interface StaffPermissionsViewProps {
  lang: Language;
  uid: string;
  actorUid?: string;
  actorEmail?: string;
  profile: GarageProfile;
  staff: StaffMember[];
  activeRole: UserRole;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isRealGarageAdmin: boolean;
  garageRecord: GarageRecord | null;
  garageMembers: AppAccount[];
  memberPermsMap: Record<string, MemberPermissionsDoc>;
  onChangeRole?: (role: UserRole) => void;
  onRequestAdminUnlock?: () => void;
  onNavigate?: (tab: NavTab) => void;
  onToast: (msg: string) => void;
  onBack: () => void;
}

export interface StaffPermissionsRedesignedProps extends StaffPermissionsViewProps {
  accessSchedule?: GarageAccessSchedule;
  serverNowMs?: number;
}

type RedesignTab = 'team' | 'directory' | 'device';
type QuickTemplate = 'view_only' | 'data_entry' | 'workshop_editor' | 'manager';

function buildWorkshopEditorPerms(): UserPermissions {
  const base = getPresetPermissions('data_entry');
  return {
    ...base,
    pages: {
      ...base.pages,
      dashboard: false,
      entry: true,
      search: true,
    },
    actions: {
      ...base.actions,
      entries: { view: true, create: true, edit: true, delete: false },
    },
    access: {
      ...getAccessFlags(base),
      canAddParts: true,
      canViewDeliveredVehicles: false,
      canViewBillAmount: false,
      canViewPaidAmount: false,
      canViewDueAmount: false,
      financialDateScope: 'today',
      canPrintShareBill: false,
      canViewPhoneBook: false,
      canViewAuditLogs: false,
    },
  };
}

function getFinancialSummary(perms: UserPermissions, lang: Language): {
  level: 'hidden' | 'partial' | 'full';
  label: string;
  shortLabel: string;
  dateLabel: string;
} {
  const f = getAccessFlags(perms);
  const count = [f.canViewBillAmount, f.canViewPaidAmount, f.canViewDueAmount].filter(Boolean).length;
  const dateLabel =
    f.financialDateScope === 'today'
      ? lang === 'hi'
        ? 'आज की तारीख'
        : "Today's Only"
      : lang === 'hi'
      ? 'सभी तारीखें'
      : 'All Dates';

  if (count === 0) {
    return {
      level: 'hidden',
      label: lang === 'hi' ? 'पैसे / बिल राशि पूरी तरह छुपी है' : 'All amounts hidden',
      shortLabel: lang === 'hi' ? 'पैसे छुपे हैं' : 'Money Hidden',
      dateLabel,
    };
  }
  if (count === 3) {
    return {
      level: 'full',
      label:
        lang === 'hi'
          ? `बिल, जमा व बकाया राशि दिखती है (${dateLabel})`
          : `Bill, Paid & Due visible (${dateLabel})`,
      shortLabel: lang === 'hi' ? 'पूरी राशि दिखती है' : 'Full Money',
      dateLabel,
    };
  }
  const parts: string[] = [];
  if (f.canViewBillAmount) parts.push(lang === 'hi' ? 'बिल' : 'Bill');
  if (f.canViewPaidAmount) parts.push(lang === 'hi' ? 'जमा' : 'Paid');
  if (f.canViewDueAmount) parts.push(lang === 'hi' ? 'बकाया' : 'Due');
  return {
    level: 'partial',
    label: `${parts.join(', ')} (${dateLabel})`,
    shortLabel: `${parts.join(' / ')}`,
    dateLabel,
  };
}

function detectTemplate(role: 'staff' | 'manager', preset: PermissionPreset, perms: UserPermissions): QuickTemplate | 'custom' {
  if (role === 'manager' && preset === 'manager') return 'manager';
  if (role === 'staff' && preset === 'view_only') return 'view_only';
  if (role === 'staff' && preset === 'data_entry') return 'data_entry';
  const f = getAccessFlags(perms);
  if (
    role === 'staff' &&
    perms.actions.entries.edit &&
    perms.actions.entries.create &&
    !perms.actions.entries.delete &&
    !f.canViewBillAmount &&
    !f.canViewPaidAmount &&
    !f.canViewDueAmount &&
    !f.canViewDeliveredVehicles &&
    !perms.pages.reports &&
    !perms.pages.udhari
  ) {
    return 'workshop_editor';
  }
  return 'custom';
}

const DEFAULT_MEMBER_OVERRIDE: MemberScheduleOverride = {
  mode: 'follow_schedule',
  overtimeUntilMs: null,
  note: '',
};

function normalizeMemberOverride(raw?: MemberScheduleOverride | null): MemberScheduleOverride {
  if (!raw || (raw.mode !== 'follow_schedule' && raw.mode !== 'force_on' && raw.mode !== 'force_off')) {
    return { ...DEFAULT_MEMBER_OVERRIDE };
  }
  return {
    mode: raw.mode,
    overtimeUntilMs:
      raw.mode === 'force_on' && typeof raw.overtimeUntilMs === 'number' && Number.isFinite(raw.overtimeUntilMs)
        ? raw.overtimeUntilMs
        : null,
    note: (raw.note || '').trim().slice(0, 200),
  };
}

function serializeSnapshot(
  role: 'staff' | 'manager',
  preset: PermissionPreset,
  perms: UserPermissions,
  override: MemberScheduleOverride
): string {
  return JSON.stringify({ role, preset, perms, override: normalizeMemberOverride(override) });
}

function serializeScheduleDraft(s: GarageAccessSchedule): string {
  return JSON.stringify({
    masterEnabled: s.masterEnabled,
    scheduleEnabled: s.scheduleEnabled,
    startTime: s.startTime,
    endTime: s.endTime,
    weeklyOffDays: [...s.weeklyOffDays].sort((a, b) => a - b),
    holidays: [...s.holidays].sort(),
    offMessage: s.offMessage.trim(),
    timezone: s.timezone,
  });
}

interface ToggleRowProps {
  title: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  lang: Language;
  info?: { title: string; body: string; note?: string };
  children?: React.ReactNode;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  title,
  description,
  checked,
  onChange,
  disabled,
  lang,
  info,
  children,
}) => (
  <div className="py-3">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 leading-snug flex flex-wrap items-center gap-1.5">
          <span>{title}</span>
          {info && (
            <InfoButton
              lang={lang}
              title={info.title}
              body={info.body}
              note={info.note}
            />
          )}
        </div>
        {description && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">
            {description}
          </p>
        )}
      </div>
      <SettingsToggle
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        ariaLabel={title}
      />
    </div>
    {checked && children && <div className="mt-2.5 pl-0.5">{children}</div>}
  </div>
);

interface InlineCheckChipProps {
  label: string;
  checked: boolean;
  onToggle: () => void;
  danger?: boolean;
}

const InlineCheckChip: React.FC<InlineCheckChipProps> = ({
  label,
  checked,
  onToggle,
  danger,
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-pressed={checked}
    className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
      checked
        ? danger
          ? 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800 text-red-700 dark:text-red-300'
          : 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300'
        : 'bg-white dark:bg-[#0B0F19] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
    }`}
  >
    <span
      className={`w-3.5 h-3.5 rounded-[4px] flex items-center justify-center border shrink-0 ${
        checked
          ? danger
            ? 'bg-red-600 border-red-600 text-white'
            : 'bg-blue-700 border-blue-700 text-white'
          : 'border-slate-300 dark:border-slate-600'
      }`}
    >
      {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
    </span>
    <span>{label}</span>
  </button>
);

export const StaffPermissionsRedesigned: React.FC<StaffPermissionsRedesignedProps> = ({
  lang,
  uid,
  actorUid,
  actorEmail = '',
  profile,
  staff,
  activeRole,
  isAdmin,
  isSuperAdmin,
  isRealGarageAdmin,
  garageRecord,
  garageMembers,
  memberPermsMap,
  accessSchedule,
  serverNowMs,
  onChangeRole,
  onRequestAdminUnlock,
  onNavigate,
  onToast,
}) => {
  const t = getStrings(lang);
  const effectiveNowMs = serverNowMs && Number.isFinite(serverNowMs) ? serverNowMs : Date.now();
  const [activeTab, setActiveTab] = useState<RedesignTab>(isRealGarageAdmin ? 'team' : 'device');

  // Linked login members (real RBAC)
  const linkedMembers = useMemo(
    () => garageMembers.filter((m) => m.role === 'user'),
    [garageMembers]
  );

  // Global Garage Access Schedule state
  const normalizedServerSchedule = useMemo(
    () => normalizeAccessSchedule(accessSchedule || DEFAULT_ACCESS_SCHEDULE),
    [accessSchedule]
  );
  const [scheduleDraft, setScheduleDraft] = useState<GarageAccessSchedule>(normalizedServerSchedule);
  const [scheduleExpanded, setScheduleExpanded] = useState<boolean>(
    () => normalizedServerSchedule.scheduleEnabled || !normalizedServerSchedule.masterEnabled
  );
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [masterToggling, setMasterToggling] = useState(false);
  const [newHolidayDate, setNewHolidayDate] = useState('');

  useEffect(() => {
    setScheduleDraft(normalizedServerSchedule);
  }, [normalizedServerSchedule]);

  const scheduleDirty =
    serializeScheduleDraft(scheduleDraft) !== serializeScheduleDraft(normalizedServerSchedule);

  const liveGarageEval = useMemo(
    () =>
      evaluateStaffAccess({
        isRealGarageAdmin: false,
        isSuperAdmin: false,
        schedule: normalizedServerSchedule,
        override: null,
        nowMs: effectiveNowMs,
      }),
    [normalizedServerSchedule, effectiveNowMs]
  );

  const [selectedUid, setSelectedUid] = useState<string>('');
  const [draftRole, setDraftRole] = useState<'staff' | 'manager'>('staff');
  const [draftPreset, setDraftPreset] = useState<PermissionPreset>('view_only');
  const [draftPerms, setDraftPerms] = useState<UserPermissions>(() => getPresetPermissions('view_only'));
  const [draftOverride, setDraftOverride] = useState<MemberScheduleOverride>({ ...DEFAULT_MEMBER_OVERRIDE });
  const [overrideSaving, setOverrideSaving] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [showAdminTools, setShowAdminTools] = useState<boolean>(false);
  const [copySourceUid, setCopySourceUid] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [approvalBusyUid, setApprovalBusyUid] = useState<string>('');
  const [deleteTargetUid, setDeleteTargetUid] = useState<string>('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingStaff, setDeletingStaff] = useState(false);

  // Legacy Staff Directory form state
  const [stName, setStName] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [stRole, setStRole] = useState<UserRole>('Employee');
  const [dirBusyId, setDirBusyId] = useState<string>('');

  useEffect(() => {
    if (!selectedUid && linkedMembers.length > 0) {
      setSelectedUid(linkedMembers[0].uid);
    } else if (selectedUid && linkedMembers.length > 0 && !linkedMembers.some((m) => m.uid === selectedUid)) {
      setSelectedUid(linkedMembers[0].uid);
    }
  }, [linkedMembers, selectedUid]);

  useEffect(() => {
    if (!selectedUid) return;
    const saved = memberPermsMap[selectedUid];
    if (saved) {
      const resolvedRole: 'staff' | 'manager' =
        saved.memberRole || (saved.preset === 'manager' ? 'manager' : 'staff');
      const normalized = normalizePermissions(saved.permissions);
      const preset = saved.preset || 'custom';
      const ov = normalizeMemberOverride(saved.scheduleOverride);
      setDraftRole(resolvedRole);
      setDraftPreset(preset);
      setDraftPerms(normalized);
      setDraftOverride(ov);
      setSavedSnapshot(serializeSnapshot(resolvedRole, preset, normalized, ov));
      setShowAdminTools(resolvedRole === 'manager');
    } else {
      const defaults = getPresetPermissions('view_only');
      const ov = { ...DEFAULT_MEMBER_OVERRIDE };
      setDraftRole('staff');
      setDraftPreset('view_only');
      setDraftPerms(defaults);
      setDraftOverride(ov);
      setSavedSnapshot(serializeSnapshot('staff', 'view_only', defaults, ov));
      setShowAdminTools(false);
    }
    setCopySourceUid('');
  }, [selectedUid, memberPermsMap]);

  const selectedMember = linkedMembers.find((m) => m.uid === selectedUid) || null;
  const otherMembers = linkedMembers.filter((m) => m.uid !== selectedUid);
  const flags = getAccessFlags(draftPerms);
  const finSummary = getFinancialSummary(draftPerms, lang);
  const activeTemplate = detectTemplate(draftRole, draftPreset, draftPerms);
  const isDirty =
    Boolean(selectedMember) &&
    serializeSnapshot(draftRole, draftPreset, draftPerms, draftOverride) !== savedSnapshot;
  const savedOverrideForSelected = normalizeMemberOverride(
    selectedMember ? memberPermsMap[selectedMember.uid]?.scheduleOverride : undefined
  );
  const overrideDirty =
    Boolean(selectedMember) &&
    JSON.stringify(normalizeMemberOverride(draftOverride)) !== JSON.stringify(savedOverrideForSelected);

  const updatePerms = (mutate: (next: UserPermissions, f: AccessFlags) => void, markCustom = true) => {
    setDraftPerms((prev) => {
      const next = clonePermissions(prev);
      const nextFlags = getAccessFlags(next);
      mutate(next, nextFlags);
      next.access = nextFlags;
      return next;
    });
    if (markCustom) setDraftPreset('custom');
  };

  const applyTemplate = (tpl: QuickTemplate) => {
    if (tpl === 'view_only') {
      setDraftRole('staff');
      setDraftPreset('view_only');
      setDraftPerms(getPresetPermissions('view_only'));
      setShowAdminTools(false);
    } else if (tpl === 'data_entry') {
      setDraftRole('staff');
      setDraftPreset('data_entry');
      setDraftPerms(getPresetPermissions('data_entry'));
      setShowAdminTools(false);
    } else if (tpl === 'workshop_editor') {
      setDraftRole('staff');
      setDraftPreset('custom');
      setDraftPerms(buildWorkshopEditorPerms());
      setShowAdminTools(false);
    } else if (tpl === 'manager') {
      setDraftRole('manager');
      setDraftPreset('manager');
      setDraftPerms(getPresetPermissions('manager'));
      setShowAdminTools(true);
    }
  };

  const handleWorkspaceRoleChange = (nextRole: 'staff' | 'manager') => {
    setDraftRole(nextRole);
    if (nextRole === 'manager') {
      setShowAdminTools(true);
      if (draftPreset !== 'manager' && draftPreset !== 'custom') {
        setDraftPreset('manager');
        setDraftPerms(getPresetPermissions('manager'));
      }
    } else {
      setShowAdminTools(false);
      // Keep Staff Workspace clean: disable Delivered and hide full dashboard by default if switching down from preset Manager
      if (draftPreset === 'manager') {
        setDraftPreset('data_entry');
        setDraftPerms(getPresetPermissions('data_entry'));
      }
    }
  };

  const handleCopyFromMember = (sourceUid: string) => {
    setCopySourceUid(sourceUid);
    if (!sourceUid) return;
    const src = memberPermsMap[sourceUid];
    if (!src) {
      onToast(lang === 'hi' ? 'उस यूज़र की कोई सेव्ड सेटिंग नहीं मिली।' : 'No saved permissions for that member.');
      return;
    }
    const resolvedRole: 'staff' | 'manager' =
      src.memberRole || (src.preset === 'manager' ? 'manager' : 'staff');
    setDraftRole(resolvedRole);
    setDraftPreset('custom');
    setDraftPerms(normalizePermissions(src.permissions));
    setShowAdminTools(resolvedRole === 'manager');
    const srcMember = linkedMembers.find((m) => m.uid === sourceUid);
    onToast(
      lang === 'hi'
        ? `${srcMember?.displayName || 'यूज़र'} से अधिकार कॉपी हुए। अब Save करें।`
        : `Copied from ${srcMember?.displayName || 'member'}. Tap Save to apply.`
    );
  };

  const handleMasterToggle = async (nextEnabled: boolean) => {
    setMasterToggling(true);
    try {
      const updated = await saveAccessSchedule({
        garageId: uid,
        schedule: {
          ...normalizedServerSchedule,
          ...scheduleDraft,
          masterEnabled: nextEnabled,
        },
        updatedByUid: actorUid || uid,
        updatedByEmail: actorEmail || profile.email,
      });
      setScheduleDraft(updated);
      onToast(
        nextEnabled
          ? lang === 'hi'
            ? 'सभी स्टाफ व मैनेजर का एक्सेस चालू कर दिया गया।'
            : 'Staff & Manager access turned ON.'
          : lang === 'hi'
          ? 'सभी स्टाफ व मैनेजर का एक्सेस बंद (LOCK) कर दिया गया।'
          : 'Staff & Manager access turned OFF.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update master switch.');
    } finally {
      setMasterToggling(false);
    }
  };

  const handleSaveSchedule = async () => {
    setScheduleSaving(true);
    try {
      const updated = await saveAccessSchedule({
        garageId: uid,
        schedule: scheduleDraft,
        updatedByUid: actorUid || uid,
        updatedByEmail: actorEmail || profile.email,
      });
      setScheduleDraft(updated);
      onToast(
        lang === 'hi'
          ? 'गैराज समय और छुट्टी की सेटिंग सेव हो गई!'
          : 'Access schedule saved.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save schedule.');
    } finally {
      setScheduleSaving(false);
    }
  };

  const handleToggleOffDay = (day: number) => {
    setScheduleDraft((prev) => {
      const has = prev.weeklyOffDays.includes(day);
      const next = has
        ? prev.weeklyOffDays.filter((d) => d !== day)
        : [...prev.weeklyOffDays, day].sort((a, b) => a - b);
      return { ...prev, weeklyOffDays: next };
    });
  };

  const handleAddHoliday = () => {
    const val = newHolidayDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return;
    setScheduleDraft((prev) => {
      if (prev.holidays.includes(val)) return prev;
      return { ...prev, holidays: [...prev.holidays, val].sort().slice(0, 60) };
    });
    setNewHolidayDate('');
  };

  const handleRemoveHoliday = (dateIso: string) => {
    setScheduleDraft((prev) => ({
      ...prev,
      holidays: prev.holidays.filter((d) => d !== dateIso),
    }));
  };

  const handleQuickSaveOverride = async () => {
    if (!selectedMember) return;
    setOverrideSaving(true);
    try {
      const cleanOverride = normalizeMemberOverride(draftOverride);
      await updateMemberScheduleOverride({
        garageId: uid,
        memberUid: selectedMember.uid,
        memberRole: draftRole,
        preset: draftPreset,
        fallbackPermissions: draftPerms,
        scheduleOverride: cleanOverride,
        updatedByUid: actorUid || uid,
        updatedByEmail: actorEmail || profile.email,
      });
      setSavedSnapshot(serializeSnapshot(draftRole, draftPreset, draftPerms, cleanOverride));
      onToast(
        cleanOverride.mode === 'force_on'
          ? lang === 'hi'
            ? `${selectedMember.displayName || 'स्टाफ'} का ओवरटाइम एक्सेस चालू हो गया!`
            : `Overtime ON for ${selectedMember.displayName || 'member'}.`
          : cleanOverride.mode === 'force_off'
          ? lang === 'hi'
            ? `${selectedMember.displayName || 'स्टाफ'} का एक्सेस लॉक कर दिया गया।`
            : `Access locked OFF for ${selectedMember.displayName || 'member'}.`
          : lang === 'hi'
          ? `${selectedMember.displayName || 'स्टाफ'} अब गैराज समय का पालन करेगा।`
          : `${selectedMember.displayName || 'Member'} now follows garage hours.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update member access.');
    } finally {
      setOverrideSaving(false);
    }
  };

  const handleReset = () => {
    if (!selectedUid) return;
    const saved = memberPermsMap[selectedUid];
    if (saved) {
      const resolvedRole: 'staff' | 'manager' =
        saved.memberRole || (saved.preset === 'manager' ? 'manager' : 'staff');
      setDraftRole(resolvedRole);
      setDraftPreset(saved.preset || 'custom');
      setDraftPerms(normalizePermissions(saved.permissions));
      setDraftOverride(normalizeMemberOverride(saved.scheduleOverride));
    } else {
      setDraftRole('staff');
      setDraftPreset('view_only');
      setDraftPerms(getPresetPermissions('view_only'));
      setDraftOverride({ ...DEFAULT_MEMBER_OVERRIDE });
    }
    setCopySourceUid('');
  };

  const handleSave = async () => {
    if (!selectedMember) return;
    setSaving(true);
    try {
      const cleanOverride = normalizeMemberOverride(draftOverride);
      await saveMemberPermissions({
        garageId: uid,
        memberUid: selectedMember.uid,
        memberRole: draftRole,
        preset: draftPreset,
        permissions: draftPerms,
        scheduleOverride: cleanOverride,
        updatedByUid: actorUid || uid,
        updatedByEmail: actorEmail || profile.email,
      });
      setSavedSnapshot(serializeSnapshot(draftRole, draftPreset, draftPerms, cleanOverride));
      onToast(
        lang === 'hi'
          ? `${selectedMember.displayName || 'स्टाफ'} के अधिकार सेव हो गए!`
          : `Saved permissions for ${selectedMember.displayName || 'member'}.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save permissions.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleApproval = async (memberUid: string, nextApproved: boolean, currentStatus: 'pending' | 'active' | 'blocked' | 'rejected') => {
    setApprovalBusyUid(memberUid);
    try {
      await garageAdminSetMemberApproval(memberUid, nextApproved, currentStatus);
      onToast(
        nextApproved
          ? currentStatus === 'pending'
            ? lang === 'hi'
              ? 'खाता मंज़ूर (Active) कर दिया गया।'
              : 'Member access approved.'
            : lang === 'hi'
            ? 'स्टाफ का एक्सेस फिर से चालू (Resume) कर दिया गया।'
            : 'Staff access resumed.'
          : lang === 'hi'
          ? 'स्टाफ का एक्सेस अस्थायी रूप से पॉज़ (Pause) कर दिया गया। डेटा व अधिकार सुरक्षित हैं।'
          : 'Staff access paused. Permissions and data stay safe — resume anytime.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update approval.');
    } finally {
      setApprovalBusyUid('');
    }
  };

  const handleToggleDirectoryActive = async (st: StaffMember) => {
    const nextActive = st.isActive === false ? true : false;
    setDirBusyId(st.id);
    try {
      await saveStaffMember(
        uid,
        {
          name: st.name,
          phone: st.phone,
          email: st.email,
          role: st.role,
          isActive: nextActive,
        },
        st,
        actorEmail || profile.email
      );
      onToast(
        nextActive
          ? lang === 'hi'
            ? `${st.name} को फिर से चालू (Active) किया गया।`
            : `${st.name} resumed.`
          : lang === 'hi'
          ? `${st.name} को अस्थायी रूप से पॉज़ किया गया।`
          : `${st.name} paused.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update staff status.');
    } finally {
      setDirBusyId('');
    }
  };

  const deleteTargetMember = linkedMembers.find((m) => m.uid === deleteTargetUid) || null;

  const handleConfirmDeleteStaff = async () => {
    if (!deleteTargetMember) {
      setConfirmDeleteOpen(false);
      return;
    }
    setDeletingStaff(true);
    try {
      await garageAdminDeleteStaffMember({
        garageId: uid,
        member: deleteTargetMember,
        actorEmail: actorEmail || profile.email,
      });
      const removedName = deleteTargetMember.displayName || deleteTargetMember.email || 'Staff';
      setConfirmDeleteOpen(false);
      setDeleteTargetUid('');
      if (selectedUid === deleteTargetMember.uid) {
        setSelectedUid('');
      }
      onToast(
        lang === 'hi'
          ? `${removedName} को गैराज से हटा दिया गया। उनका सारा डेटा सुरक्षित है।`
          : `${removedName} removed from garage. All their entries are safely preserved.`
      );
    } catch (err) {
      setConfirmDeleteOpen(false);
      onToast(
        err instanceof Error
          ? err.message
          : lang === 'hi'
          ? 'स्टाफ हटाने में समस्या आई।'
          : 'Failed to remove staff member.'
      );
    } finally {
      setDeletingStaff(false);
    }
  };

  const handleCopyJoinCode = async () => {
    if (!garageRecord?.joinCode) return;
    try {
      await navigator.clipboard.writeText(garageRecord.joinCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      onToast(lang === 'hi' ? 'Join Code कॉपी हो गया!' : 'Join Code copied!');
    } catch {
      onToast(garageRecord.joinCode);
    }
  };

  const handleRotateCode = async () => {
    if (!garageRecord) return;
    setRotating(true);
    try {
      const code = await rotateGarageJoinCode(garageRecord);
      onToast(
        lang === 'hi' ? `नया Join Code तैयार: ${code}` : `New Join Code: ${code}`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to rotate code.');
    } finally {
      setRotating(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      onRequestAdminUnlock?.();
      return;
    }
    if (!stName.trim()) return;
    try {
      await saveStaffMember(
        uid,
        {
          name: stName.trim(),
          phone: stPhone.trim(),
          email: '',
          role: stRole,
          isActive: true,
        },
        undefined,
        profile.email
      );
      setStName('');
      setStPhone('');
      setStRole('Employee');
      onToast(lang === 'hi' ? 'स्टाफ सूची में जोड़ा गया।' : 'Added to staff directory.');
    } catch (err) {
      onToast((err as Error).message);
    }
  };

  const roleLockDesc =
    activeRole === 'Admin'
      ? t.settingsHub.staff.roleAdminDesc
      : activeRole === 'Manager'
      ? t.settingsHub.staff.roleManagerDesc
      : t.settingsHub.staff.roleEmployeeDesc;

  // Live plain-language summary items
  const canSummaryParts: string[] = [];
  if (draftPerms.pages.entry && draftPerms.actions.entries.create) {
    canSummaryParts.push(lang === 'hi' ? 'नई एंट्री' : 'New Entry');
  }
  if (draftPerms.actions.entries.edit) {
    canSummaryParts.push(lang === 'hi' ? 'एडिट' : 'Edit');
  }
  if (draftPerms.actions.entries.delete) {
    canSummaryParts.push(lang === 'hi' ? 'डिलीट' : 'Delete');
  }
  if (flags.canAddParts || draftPerms.actions.entries.edit) {
    canSummaryParts.push(lang === 'hi' ? '+ पार्ट्स' : '+ Parts');
  }
  if (flags.canViewDeliveredVehicles) {
    canSummaryParts.push(lang === 'hi' ? 'Delivered गाड़ियां' : 'Delivered Cars');
  }

  return (
    <div className="space-y-4">
      {/* Admin Lock Safety Prompt if phone is currently locked in Employee/Manager mode */}
      {!isAdmin && onRequestAdminUnlock && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 px-3.5 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <p className="text-xs text-amber-900 dark:text-amber-200 leading-snug">
              {lang === 'hi'
                ? `यह फ़ोन अभी "${activeRole}" मोड में लॉक है। बदलाव के लिए Admin अनलॉक करें।`
                : `This device is in "${activeRole}" mode. Unlock Admin mode to make changes.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onRequestAdminUnlock}
            className="h-9 px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shrink-0 whitespace-nowrap cursor-pointer"
          >
            {lang === 'hi' ? 'अनलॉक' : 'Unlock'}
          </button>
        </div>
      )}

      {/* Clean 3-Tab Sub-Navigation (Replaces 4 stacked cluttered cards) */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
        {[
          {
            id: 'team' as RedesignTab,
            label: lang === 'hi' ? 'टीम व अधिकार' : 'Team & Access',
            count: isRealGarageAdmin ? linkedMembers.length : undefined,
          },
          {
            id: 'directory' as RedesignTab,
            label: lang === 'hi' ? 'स्टाफ सूची' : 'Staff List',
            count: staff.length,
          },
          {
            id: 'device' as RedesignTab,
            label: lang === 'hi' ? 'डिवाइस मोड' : 'Device Mode',
          },
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative min-h-[44px] px-3.5 text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                active
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <span className="font-mono tabular-nums text-[11px] opacity-75">
                  ({tab.count})
                </span>
              )}
              {active && (
                <span className="absolute bottom-0 inset-x-2 h-0.5 rounded-full bg-blue-700 dark:bg-blue-400" />
              )}
            </button>
          );
        })}
      </div>

      {/* ================= TAB 1: TEAM & ACCESS ================= */}
      {activeTab === 'team' && (
        <div className="space-y-4">
          {!isRealGarageAdmin ? (
            <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 text-center space-y-2">
              <ShieldCheck className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {lang === 'hi' ? 'केवल Garage Admin के लिए' : 'Garage Admin Only'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                {lang === 'hi'
                  ? 'स्टाफ और मैनेजर के लॉगिन अधिकार केवल मुख्य Admin अकाउंट से बदले जा सकते हैं।'
                  : 'Login permissions for Staff and Managers can only be managed by the primary Garage Admin account.'}
              </p>
            </div>
          ) : (
            <>
              {/* === COMPLETE STAFF & MANAGER ACCESS ON/OFF & WORKING HOURS === */}
              <div
                className={`rounded-xl border overflow-hidden ${
                  !normalizedServerSchedule.masterEnabled
                    ? 'bg-red-50/70 dark:bg-red-950/25 border-red-200 dark:border-red-900/60'
                    : 'bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Header Row with Instant Master Kill Switch */}
                <div className="px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        !normalizedServerSchedule.masterEnabled
                          ? 'bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-400'
                          : liveGarageEval.allowed
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                          : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      <Power className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="text-[13px] font-bold text-slate-900 dark:text-slate-100">
                          {lang === 'hi'
                            ? 'स्टाफ व मैनेजर एक्सेस लॉक (ON / OFF)'
                            : 'Staff & Manager Access Lock'}
                        </span>
                        <InfoButton
                          lang={lang}
                          title={
                            lang === 'hi'
                              ? 'मास्टर एक्सेस लॉक (ON / OFF)'
                              : 'Master Access Lock (ON / OFF)'
                          }
                          body={
                            lang === 'hi'
                              ? 'इस स्विच को OFF करते ही सभी स्टाफ और मैनेजर के मोबाइल/कंप्यूटर में तुरंत "Access Off" स्क्रीन दिखने लगेगी — वे घर से या छुट्टी में डेटा नहीं देख पाएंगे।'
                              : 'Turning this OFF immediately locks out all Staff & Managers on every device with an "Access Off" screen.'
                          }
                          note={
                            lang === 'hi'
                              ? 'Admin का खाता कभी लॉक नहीं होता। किसी एक व्यक्ति को ओवरटाइम देने के लिए नीचे उसका "ओवरटाइम ON" विकल्प उपयोग करें।'
                              : 'The Admin account is never locked out. Use individual "Overtime ON" below for exceptions.'
                          }
                        />
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                            !normalizedServerSchedule.masterEnabled
                              ? 'bg-red-200/80 dark:bg-red-900/60 text-red-900 dark:text-red-200'
                              : liveGarageEval.allowed
                              ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300'
                              : 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {!normalizedServerSchedule.masterEnabled
                            ? lang === 'hi'
                              ? 'अभी बंद है'
                              : 'CLOSED NOW'
                            : liveGarageEval.allowed
                            ? lang === 'hi'
                              ? 'अभी चालू'
                              : 'OPEN NOW'
                            : lang === 'hi'
                            ? 'समय बंद'
                            : 'SCHEDULE CLOSED'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {!normalizedServerSchedule.masterEnabled
                          ? lang === 'hi'
                            ? 'सभी स्टाफ व मैनेजर के लिए ऐप बंद है। एडमिन पर कोई रोक नहीं।'
                            : 'All Staff & Managers are locked out. Admin is never locked out.'
                          : normalizedServerSchedule.scheduleEnabled
                          ? `${formatTime12h(normalizedServerSchedule.startTime)} – ${formatTime12h(normalizedServerSchedule.endTime)}${
                              normalizedServerSchedule.weeklyOffDays.length > 0
                                ? ` · ${normalizedServerSchedule.weeklyOffDays
                                    .map((d) =>
                                      lang === 'hi'
                                        ? WEEKDAY_LABELS[d]?.shortHi
                                        : WEEKDAY_LABELS[d]?.shortEn
                                    )
                                    .filter(Boolean)
                                    .join(', ')} ${lang === 'hi' ? 'बंद' : 'off'}`
                                : ''
                            }`
                          : lang === 'hi'
                          ? 'अभी समय सीमा बंद है — स्टाफ 24×7 खोल सकते हैं। (एडमिन कभी लॉक नहीं होता)'
                          : 'No time restriction set — open anytime. (Admin is never locked out)'}
                      </p>
                    </div>
                  </div>
                  <SettingsToggle
                    checked={normalizedServerSchedule.masterEnabled}
                    disabled={masterToggling}
                    onChange={handleMasterToggle}
                    ariaLabel={lang === 'hi' ? 'मास्टर एक्सेस चालू/बंद' : 'Master Staff & Manager Access'}
                  />
                </div>

                {/* Expand/Collapse Working Hours & Holidays Bar */}
                <button
                  type="button"
                  onClick={() => setScheduleExpanded((s) => !s)}
                  className="w-full px-3.5 py-2 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0F1522] flex items-center justify-between gap-2 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'hi'
                        ? 'समय सीमा, साप्ताहिक छुट्टी व अवकाश सेटिंग'
                        : 'Working Hours, Weekly Off & Holidays'}
                    </span>
                    {scheduleDirty && (
                      <span className="text-amber-600 dark:text-amber-400">●</span>
                    )}
                  </span>
                  {scheduleExpanded ? (
                    <ChevronUp className="w-4 h-4 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  )}
                </button>

                {scheduleExpanded && (
                  <div className="p-3.5 sm:p-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
                    {/* Auto Schedule Toggle */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <span>
                            {lang === 'hi'
                              ? 'रोज़ का समय व छुट्टी ऑटो-लॉक चालू करें'
                              : 'Auto-Lock by Working Hours & Days'}
                          </span>
                          <InfoButton
                            lang={lang}
                            title={
                              lang === 'hi'
                                ? 'रोज़ का समय व छुट्टी ऑटो-लॉक'
                                : 'Auto-Lock by Working Hours'
                            }
                            body={
                              lang === 'hi'
                                ? 'चालू रखने पर ऐप इंटरनेट समय (IST) के हिसाब से तय समय से पहले और बाद में अपने-आप बंद हो जाता है। बार-बार हाथ से ON/OFF करने की ज़रूरत नहीं पड़ती।'
                                : 'Automatically locks and unlocks Staff & Manager access daily using network time (IST) without manual toggling.'
                            }
                          />
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {lang === 'hi'
                            ? 'उदाहरण: सुबह 10 बजे चालू, रात 8 बजे बंद, रविवार बंद।'
                            : 'Example: Open 10:00 AM, close 8:00 PM, closed on Sundays.'}
                        </p>
                      </div>
                      <SettingsToggle
                        checked={scheduleDraft.scheduleEnabled}
                        onChange={(v) =>
                          setScheduleDraft((prev) => ({ ...prev, scheduleEnabled: v }))
                        }
                        ariaLabel={lang === 'hi' ? 'ऑटो शेड्यूल लॉक' : 'Auto schedule lock'}
                      />
                    </div>

                    {/* Time Inputs */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          {lang === 'hi' ? 'एक्सेस चालू समय (ON)' : 'Access ON Time'}
                        </label>
                        <input
                          type="time"
                          value={scheduleDraft.startTime}
                          onChange={(e) =>
                            setScheduleDraft((prev) => ({ ...prev, startTime: e.target.value }))
                          }
                          className={`${inpClass} font-mono`}
                        />
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {formatTime12h(scheduleDraft.startTime)}
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          {lang === 'hi' ? 'एक्सेस बंद समय (OFF)' : 'Access OFF Time'}
                        </label>
                        <input
                          type="time"
                          value={scheduleDraft.endTime}
                          onChange={(e) =>
                            setScheduleDraft((prev) => ({ ...prev, endTime: e.target.value }))
                          }
                          className={`${inpClass} font-mono`}
                        />
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {formatTime12h(scheduleDraft.endTime)}
                        </div>
                      </div>
                    </div>

                    {/* Weekly Off Days */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                        <span>
                          {lang === 'hi'
                            ? 'साप्ताहिक छुट्टी के दिन (उस दिन पूरा बंद)'
                            : 'Weekly Off Days (Closed All Day)'}
                        </span>
                        <InfoButton
                          lang={lang}
                          title={
                            lang === 'hi' ? 'साप्ताहिक छुट्टी के दिन' : 'Weekly Off Days'
                          }
                          body={
                            lang === 'hi'
                              ? 'जिन दिनों को आप लाल चुनेंगे (जैसे रविवार), उन दिनों पूरे 24 घंटे स्टाफ व मैनेजर के लिए ऐप बंद रहेगा — भले ही समय सीमा सेट हो।'
                              : 'Selected days (e.g., Sunday) stay completely locked for all 24 hours regardless of working hours.'
                          }
                        />
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {WEEKDAY_LABELS.map((item) => {
                          const isOff = scheduleDraft.weeklyOffDays.includes(item.day);
                          return (
                            <button
                              key={item.day}
                              type="button"
                              onClick={() => handleToggleOffDay(item.day)}
                              aria-pressed={isOff}
                              className={`min-h-[38px] rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                                isOff
                                  ? 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-800 text-red-700 dark:text-red-300'
                                  : 'bg-slate-50 dark:bg-[#0B0F19] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                              }`}
                            >
                              {lang === 'hi' ? item.shortHi : item.shortEn}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Custom Holiday Dates */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                        <CalendarOff className="w-3.5 h-3.5 text-slate-500" />
                        <span>
                          {lang === 'hi'
                            ? 'त्यौहार / विशेष छुट्टी की तारीखें (Holidays)'
                            : 'Festival / Holiday Dates'}
                        </span>
                        <InfoButton
                          lang={lang}
                          title={
                            lang === 'hi' ? 'विशेष छुट्टी की तारीखें' : 'Holiday Dates'
                          }
                          body={
                            lang === 'hi'
                              ? 'यहाँ दिवाली, ईद, होली जैसी खास तारीखें जोड़ दें। उन तारीखों पर पूरे दिन स्टाफ/मैनेजर ऐप एक्सेस नहीं कर पाएंगे।'
                              : 'Add specific festival or closure dates. Staff and Managers stay locked out for the entire day on those dates.'
                          }
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="date"
                          value={newHolidayDate}
                          onChange={(e) => setNewHolidayDate(e.target.value)}
                          className={`${inpClass} flex-1 font-mono`}
                        />
                        <button
                          type="button"
                          onClick={handleAddHoliday}
                          disabled={!newHolidayDate}
                          className="h-[44px] px-3.5 rounded-xl bg-slate-900 dark:bg-slate-100 hover:opacity-90 disabled:opacity-40 text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{lang === 'hi' ? 'जोड़ें' : 'Add'}</span>
                        </button>
                      </div>
                      {scheduleDraft.holidays.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {scheduleDraft.holidays.map((dateIso) => (
                            <span
                              key={dateIso}
                              className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-[11px] font-mono font-semibold text-red-800 dark:text-red-300"
                            >
                              <span>{formatDisplayDate(dateIso)}</span>
                              <button
                                type="button"
                                aria-label={`Remove ${dateIso}`}
                                onClick={() => handleRemoveHoliday(dateIso)}
                                className="w-4 h-4 rounded-full hover:bg-red-200/70 dark:hover:bg-red-900/70 inline-flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Optional Custom Off Message */}
                    <div>
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        <span>
                          {lang === 'hi'
                            ? 'बंद रहने पर दिखने वाला संदेश (वैकल्पिक)'
                            : 'Custom Message Shown When Closed (Optional)'}
                        </span>
                        <InfoButton
                          lang={lang}
                          title={
                            lang === 'hi' ? 'कस्टम बंद संदेश' : 'Custom Closed Message'
                          }
                          body={
                            lang === 'hi'
                              ? 'जब एक्सेस बंद होगा, तब स्टाफ और मैनेजर की स्क्रीन पर यही संदेश दिखेगा। खाली छोड़ने पर डिफ़ॉल्ट संदेश दिखता है।'
                              : 'Displayed on the Access Off screen when locked. Leave blank to show the default message.'
                          }
                        />
                      </label>
                      <input
                        type="text"
                        maxLength={300}
                        value={scheduleDraft.offMessage}
                        onChange={(e) =>
                          setScheduleDraft((prev) => ({ ...prev, offMessage: e.target.value }))
                        }
                        placeholder={
                          lang === 'hi'
                            ? 'जैसे: आज दुकान बंद है, ज़रूरी काम के लिए Admin से बात करें।'
                            : 'e.g., Shop closed today. Contact Admin for urgent work.'
                        }
                        className={inpClass}
                      />
                    </div>

                    {/* Save / Reset Schedule Footer */}
                    <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {scheduleDirty
                          ? lang === 'hi'
                            ? '● बदलाव सेव नहीं हुए'
                            : '● Unsaved schedule changes'
                          : lang === 'hi'
                          ? 'नेटवर्क समय (IST) लागू होगा'
                          : 'Uses network time (IST)'}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {scheduleDirty && (
                          <button
                            type="button"
                            onClick={() => setScheduleDraft(normalizedServerSchedule)}
                            className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            {lang === 'hi' ? 'रीसेट' : 'Reset'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={scheduleSaving || !scheduleDirty}
                          onClick={handleSaveSchedule}
                          className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {scheduleSaving
                              ? lang === 'hi'
                                ? 'सेव हो रहा...'
                                : 'Saving...'
                              : lang === 'hi'
                              ? 'शेड्यूल सेव करें'
                              : 'Save Schedule'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Compact Single-Row Join Code Strip */}
              <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <KeyRound className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {lang === 'hi' ? 'स्टाफ Join Code:' : 'Staff Join Code:'}
                      </span>
                      <span className="font-mono font-bold text-sm tracking-wider text-slate-900 dark:text-slate-100 select-all">
                        {garageRecord?.joinCode || '—'}
                      </span>
                      <InfoButton
                        lang={lang}
                        title={
                          lang === 'hi' ? 'स्टाफ Join Code का उपयोग' : 'How Staff Join Code Works'
                        }
                        body={
                          lang === 'hi'
                            ? 'नए स्टाफ या मैनेजर को अपने ऐप से जोड़ने के लिए यह कोड कॉपी करके उन्हें दें। वे साइन-अप करते समय "User (स्टाफ)" चुनकर यह कोड डालेंगे।'
                            : 'Copy and share this code with a new Staff or Manager so they can register under your garage as a User.'
                        }
                        note={
                          lang === 'hi'
                            ? 'सुरक्षा नियम: 1 कोड सिर्फ 1 व्यक्ति के लिए मान्य है। उपयोग होते ही अपने-आप नया कोड बन जाता है। आप चाहें तो "नया कोड" दबाकर पुराना कोड तुरंत रद्द कर सकते हैं।'
                            : 'Security: 1 code works for 1 signup only and auto-refreshes after use. Tap "New" anytime to revoke an unused code.'
                        }
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {lang === 'hi'
                        ? '1 कोड = 1 नया स्टाफ। जुड़ते ही कोड अपने-आप बदल जाता है।'
                        : '1 code = 1 new staff account. Auto-refreshes after use.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyJoinCode}
                    disabled={!garageRecord?.joinCode}
                    className="h-9 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? (lang === 'hi' ? 'कॉपी' : 'Copied') : lang === 'hi' ? 'कॉपी' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRotateCode}
                    disabled={rotating || !garageRecord}
                    aria-label={lang === 'hi' ? 'नया कोड बनाएं' : 'New code'}
                    className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">{lang === 'hi' ? 'नया कोड' : 'New'}</span>
                  </button>
                </div>
              </div>

              {/* Linked Team List (Unboxed Flat Rows + Clean Status Line) */}
              {linkedMembers.length === 0 ? (
                <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-10 px-4 text-center space-y-1.5">
                  <Users className="w-7 h-7 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {lang === 'hi' ? 'अभी कोई स्टाफ लॉगिन जुड़ा नहीं है' : 'No staff accounts linked yet'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                    {lang === 'hi'
                      ? 'ऊपर दिया गया Join Code अपने स्टाफ को दें। साइन-अप करते ही उनका नाम यहाँ दिखेगा।'
                      : 'Share the Join Code above with your staff. Once they sign up, they will appear here.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Member List Card (Single elevation, hairline dividers) */}
                  <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {linkedMembers.map((m) => {
                      const savedDoc = memberPermsMap[m.uid];
                      const mRole: 'staff' | 'manager' =
                        savedDoc?.memberRole || (savedDoc?.preset === 'manager' ? 'manager' : 'staff');
                      const mPerms = savedDoc?.permissions
                        ? normalizePermissions(savedDoc.permissions)
                        : getPresetPermissions('view_only');
                      const mFin = getFinancialSummary(mPerms, lang);
                      const isSelected = m.uid === selectedUid;
                      const isApproved = m.garageApproved === true && m.status === 'active';

                      return (
                        <div
                          key={m.uid}
                          onClick={() => setSelectedUid(m.uid)}
                          className={`px-3.5 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-blue-50/70 dark:bg-blue-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                {m.displayName || m.email.split('@')[0]}
                              </span>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                              <span
                                className={`text-xs font-semibold shrink-0 ${
                                  mRole === 'manager'
                                    ? 'text-purple-700 dark:text-purple-400'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {mRole === 'manager'
                                  ? lang === 'hi'
                                    ? 'मैनेजर'
                                    : 'Manager'
                                  : lang === 'hi'
                                  ? 'स्टाफ'
                                  : 'Staff'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {m.email}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-1 text-[11px] font-medium">
                              <span
                                className={
                                  mFin.level === 'hidden'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : mFin.level === 'full'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-blue-700 dark:text-blue-400'
                                }
                              >
                                {mFin.shortLabel}
                              </span>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                              <span className="text-slate-500 dark:text-slate-400">{mFin.dateLabel}</span>
                              {(() => {
                                const ov = normalizeMemberOverride(savedDoc?.scheduleOverride);
                                const ovActive =
                                  ov.mode === 'force_on' &&
                                  (!ov.overtimeUntilMs || effectiveNowMs < ov.overtimeUntilMs);
                                if (ov.mode === 'force_off') {
                                  return (
                                    <>
                                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                                      <span className="text-red-600 dark:text-red-400 font-semibold">
                                        {lang === 'hi' ? 'लॉक बंद' : 'Access OFF'}
                                      </span>
                                    </>
                                  );
                                }
                                if (ovActive) {
                                  return (
                                    <>
                                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                                      <span className="text-blue-700 dark:text-blue-400 font-semibold">
                                        {lang === 'hi' ? 'ओवरटाइम ON' : 'Overtime ON'}
                                        {ov.overtimeUntilMs
                                          ? ` (${formatShortOvertimeUntil(ov.overtimeUntilMs, lang, normalizedServerSchedule.timezone)})`
                                          : ''}
                                      </span>
                                    </>
                                  );
                                }
                                return null;
                              })()}
                              {!isApproved ? (
                                <>
                                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                                  <span
                                    className={`font-semibold ${
                                      m.status === 'pending'
                                        ? 'text-red-600 dark:text-red-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                    }`}
                                  >
                                    {m.status === 'pending'
                                      ? lang === 'hi'
                                        ? 'मंज़ूरी बाकी'
                                        : 'Pending'
                                      : lang === 'hi'
                                      ? 'पॉज़ है'
                                      : 'Paused'}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                    {lang === 'hi' ? 'चालू' : 'Active'}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={approvalBusyUid === m.uid}
                            title={
                              isApproved
                                ? lang === 'hi'
                                  ? 'अस्थायी रूप से पॉज़ करें (डिलीट नहीं होगा)'
                                  : 'Pause access temporarily (keeps permissions)'
                                : m.status === 'pending'
                                ? lang === 'hi'
                                  ? 'खाता मंज़ूर करें'
                                  : 'Approve member'
                                : lang === 'hi'
                                ? 'एक्सेस फिर से चालू करें'
                                : 'Resume access'
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleApproval(m.uid, !isApproved, m.status);
                            }}
                            className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50 ${
                              isApproved
                                ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                                : m.status === 'pending'
                                ? 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
                                : 'border-emerald-300 dark:border-emerald-800 bg-emerald-600 text-white hover:bg-emerald-700'
                            }`}
                          >
                            {isApproved ? (
                              <>
                                <Pause className="w-3.5 h-3.5" />
                                <span>{lang === 'hi' ? 'पॉज़ करें' : 'Pause'}</span>
                              </>
                            ) : m.status === 'pending' ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>{lang === 'hi' ? 'मंज़ूर करें' : 'Approve'}</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5" />
                                <span>{lang === 'hi' ? 'चालू करें' : 'Resume'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Selected Member Permissions Panel — Flat, Clean, Hairline Dividers */}
                  {selectedMember && (
                    <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
                      {/* Panel Header */}
                      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {selectedMember.displayName || selectedMember.email.split('@')[0]}
                          </h4>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {selectedMember.email}
                          </p>
                        </div>

                        {otherMembers.length > 0 && (
                          <select
                            aria-label={lang === 'hi' ? 'दूसरे स्टाफ से कॉपी करें' : 'Copy permissions from'}
                            value={copySourceUid}
                            onChange={(e) => handleCopyFromMember(e.target.value)}
                            className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] px-2.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600 max-w-[200px]"
                          >
                            <option value="">
                              {lang === 'hi' ? 'कॉपी करें...' : 'Copy from...'}
                            </option>
                            {otherMembers.map((om) => (
                              <option key={om.uid} value={om.uid}>
                                {om.displayName || om.email}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      {/* Plain-Language Live Access Summary */}
                      <div
                        className={`px-4 py-2.5 border-b text-xs leading-relaxed flex items-start gap-2 ${
                          finSummary.level === 'hidden'
                            ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900/50 text-emerald-900 dark:text-emerald-200'
                            : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-100 dark:border-amber-900/50 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        {finSummary.level === 'hidden' ? (
                          <EyeOff className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" />
                        ) : (
                          <Eye className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                        )}
                        <div className="min-w-0">
                          <span className="font-semibold">{finSummary.label}</span>
                          <span className="mx-1.5 opacity-50">·</span>
                          <span>
                            {draftRole === 'staff'
                              ? lang === 'hi'
                                ? 'अलग स्टाफ वर्कस्पेस'
                                : 'Separate Staff Workspace'
                              : lang === 'hi'
                              ? 'फुल मैनेजर ऐप'
                              : 'Full Manager App'}
                          </span>
                          {canSummaryParts.length > 0 && (
                            <>
                              <span className="mx-1.5 opacity-50">·</span>
                              <span>{canSummaryParts.join(', ')}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="p-4 space-y-6">
                        {/* INDIVIDUAL ACCESS OVERRIDE (Overtime ON / Instant Lock OFF) */}
                        <section className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                                <span>
                                  {lang === 'hi'
                                    ? 'व्यक्तिगत एक्सेस समय (ओवरटाइम / लॉक)'
                                    : 'Individual Access (Overtime / Lock)'}
                                </span>
                                <InfoButton
                                  lang={lang}
                                  title={
                                    lang === 'hi'
                                      ? 'व्यक्तिगत एक्सेस (ओवरटाइम / लॉक)'
                                      : 'Individual Access Override'
                                  }
                                  body={
                                    lang === 'hi'
                                      ? 'यहाँ से आप केवल इसी एक व्यक्ति के लिए नियम बदल सकते हैं — जैसे बाकी सबको बंद रखकर सिर्फ इसे "ओवरटाइम ON" देना, या बाकी सबको चालू रखकर सिर्फ इसे "लॉक बंद" करना।'
                                      : 'Override global garage hours for this single person — grant temporary Overtime ON while others are locked, or Lock OFF only this user.'
                                  }
                                  note={
                                    lang === 'hi'
                                      ? 'बदलाव चुनने के बाद "तुरंत लागू करें" बटन दबाना न भूलें।'
                                      : 'Remember to tap "Apply Now" after switching the mode.'
                                  }
                                />
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                {lang === 'hi'
                                  ? 'ओवरटाइम या छुट्टी के दिन केवल इस एक व्यक्ति के लिए चालू/बंद करें।'
                                  : 'Allow overtime or block this specific person independent of garage hours.'}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={overrideSaving || !overrideDirty}
                              onClick={handleQuickSaveOverride}
                              className="h-8 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-45 text-white text-[11px] font-bold shrink-0 cursor-pointer whitespace-nowrap"
                            >
                              {overrideSaving
                                ? lang === 'hi'
                                  ? 'सेव...'
                                  : 'Saving...'
                                : lang === 'hi'
                                ? 'तुरंत लागू करें'
                                : 'Apply Now'}
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
                            {(
                              [
                                {
                                  id: 'follow_schedule' as MemberAccessMode,
                                  label: lang === 'hi' ? 'गैराज समय' : 'Follow Hours',
                                },
                                {
                                  id: 'force_on' as MemberAccessMode,
                                  label: lang === 'hi' ? 'ओवरटाइम ON' : 'Overtime ON',
                                },
                                {
                                  id: 'force_off' as MemberAccessMode,
                                  label: lang === 'hi' ? 'लॉक बंद' : 'Lock OFF',
                                },
                              ]
                            ).map((opt) => {
                              const active = draftOverride.mode === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    setDraftOverride((prev) => ({
                                      ...prev,
                                      mode: opt.id,
                                      overtimeUntilMs:
                                        opt.id === 'force_on' ? prev.overtimeUntilMs ?? null : null,
                                    }))
                                  }
                                  className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                                    active
                                      ? opt.id === 'force_on'
                                        ? 'bg-emerald-600 text-white shadow-xs'
                                        : opt.id === 'force_off'
                                        ? 'bg-red-600 text-white shadow-xs'
                                        : 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>

                          {draftOverride.mode === 'force_on' && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-1">
                                <span>
                                  {lang === 'hi' ? 'ओवरटाइम अवधि:' : 'Overtime Duration:'}
                                </span>
                                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                  {formatShortOvertimeUntil(
                                    draftOverride.overtimeUntilMs,
                                    lang,
                                    normalizedServerSchedule.timezone
                                  )}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {[
                                  {
                                    label: lang === 'hi' ? '+2 घंटे' : '+2 Hours',
                                    ms: effectiveNowMs + 2 * 60 * 60 * 1000,
                                  },
                                  {
                                    label: lang === 'hi' ? '+4 घंटे' : '+4 Hours',
                                    ms: effectiveNowMs + 4 * 60 * 60 * 1000,
                                  },
                                  {
                                    label: lang === 'hi' ? 'आज रात तक' : 'End of Today',
                                    ms: getEndOfTodayMs(
                                      effectiveNowMs,
                                      normalizedServerSchedule.timezone
                                    ),
                                  },
                                  {
                                    label: lang === 'hi' ? 'कोई सीमा नहीं' : 'No Limit',
                                    ms: null,
                                  },
                                ].map((chip) => {
                                  const selected =
                                    chip.ms === null
                                      ? !draftOverride.overtimeUntilMs
                                      : Boolean(
                                          draftOverride.overtimeUntilMs &&
                                            Math.abs(draftOverride.overtimeUntilMs - chip.ms) <
                                              5 * 60 * 1000
                                        );
                                  return (
                                    <button
                                      key={chip.label}
                                      type="button"
                                      onClick={() =>
                                        setDraftOverride((prev) => ({
                                          ...prev,
                                          overtimeUntilMs: chip.ms,
                                        }))
                                      }
                                      className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                        selected
                                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
                                          : 'bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                      }`}
                                    >
                                      {chip.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <input
                            type="text"
                            maxLength={200}
                            value={draftOverride.note || ''}
                            onChange={(e) =>
                              setDraftOverride((prev) => ({ ...prev, note: e.target.value }))
                            }
                            placeholder={
                              lang === 'hi'
                                ? 'नोट (वैकल्पिक): जैसे आज डिलीवरी ओवरटाइम'
                                : 'Optional note: e.g., Today delivery overtime'
                            }
                            className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] px-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </section>

                        {/* SECTION 1: Workspace Role & Smart Templates */}
                        <section className="space-y-3">
                          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            <span>
                              {lang === 'hi' ? '1. भूमिका और रेडी टेम्पलेट' : '1. Role & Quick Setup'}
                            </span>
                            <InfoButton
                              lang={lang}
                              title={
                                lang === 'hi'
                                  ? 'भूमिका (Staff बनाम Manager) व टेम्पलेट'
                                  : 'Role & Quick Templates'
                              }
                              body={
                                lang === 'hi'
                                  ? 'स्टाफ वर्कस्पेस में हल्की स्क्रीन दिखती है (सिर्फ गाड़ी देखना/काम)। मैनेजर में पूरा डैशबोर्ड व रिपोर्ट खुलते हैं। रेडी टेम्पलेट से एक क्लिक में सभी सही स्विच सेट हो जाते हैं।'
                                  : 'Staff Workspace gives a simple shop-floor view, while Manager unlocks the full app layout. Quick templates apply recommended switches in one tap.'
                              }
                            />
                          </div>

                          {/* 2-way Workspace Role Toggle */}
                          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                            <button
                              type="button"
                              onClick={() => handleWorkspaceRoleChange('staff')}
                              className={`min-h-[42px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                                draftRole === 'staff'
                                  ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {lang === 'hi' ? 'स्टाफ वर्कस्पेस' : 'Staff Workspace'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleWorkspaceRoleChange('manager')}
                              className={`min-h-[42px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                                draftRole === 'manager'
                                  ? 'bg-white dark:bg-[#131A26] text-purple-700 dark:text-purple-400 shadow-xs'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {lang === 'hi' ? 'मैनेजर (Full App)' : 'Manager (Full App)'}
                            </button>
                          </div>

                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                            {draftRole === 'staff'
                              ? lang === 'hi'
                                ? 'हल्की स्क्रीन: डिफ़ॉल्ट रूप से केवल Pending, In Repair और Ready गाड़ियां दिखती हैं। नीचे से आप Edit व अन्य अधिकार दे सकते हैं।'
                                : 'Lightweight screen: shows Pending, In Repair & Ready vehicles by default. You can still allow Edit or other tasks below.'
                              : lang === 'hi'
                              ? 'बड़ा डैशबोर्ड: रिपोर्ट्स, बिलिंग और पेमेंट्स जैसी सुविधाएं — लेकिन हर चीज़ आपके नीचे दिए स्विच से कंट्रोल होती है।'
                              : 'Full app workspace for trusted Managers — still strictly controlled by every switch below.'}
                          </p>

                          {/* Quick Smart Templates */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {(
                              [
                                {
                                  id: 'view_only' as QuickTemplate,
                                  label: lang === 'hi' ? 'सिर्फ देखें' : 'View Only',
                                  sub: lang === 'hi' ? 'पैसे बंद' : 'No Money',
                                },
                                {
                                  id: 'data_entry' as QuickTemplate,
                                  label: lang === 'hi' ? 'एंट्री + पार्ट्स' : 'Entry + Parts',
                                  sub: lang === 'hi' ? 'पैसे बंद' : 'No Money',
                                },
                                {
                                  id: 'workshop_editor' as QuickTemplate,
                                  label: lang === 'hi' ? 'एडिट स्टाफ' : 'Workshop Editor',
                                  sub: lang === 'hi' ? 'पैसे बंद · एडिट चालू' : 'Edit On · No Money',
                                },
                                {
                                  id: 'manager' as QuickTemplate,
                                  label: lang === 'hi' ? 'मैनेजर' : 'Manager',
                                  sub: lang === 'hi' ? 'बिलिंग + रिपोर्ट' : 'Billing + Reports',
                                },
                              ] as const
                            ).map((tpl) => {
                              const selected = activeTemplate === tpl.id;
                              return (
                                <button
                                  key={tpl.id}
                                  type="button"
                                  onClick={() => applyTemplate(tpl.id)}
                                  className={`min-h-[52px] px-2.5 py-2 rounded-xl border text-left cursor-pointer transition-colors ${
                                    selected
                                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200'
                                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  <div className="text-xs font-semibold leading-tight">{tpl.label}</div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
                                    {tpl.sub}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </section>

                        <hr className="border-slate-100 dark:border-slate-800" />

                        {/* SECTION 2: Financial Privacy (Front & Center — User's #1 Goal) */}
                        <section className="space-y-1">
                          <div className="flex items-center justify-between gap-2 pb-1">
                            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                              <span>
                                {lang === 'hi' ? '2. पैसे और बिल सुरक्षा (Financial Privacy)' : '2. Financial Privacy'}
                              </span>
                              <InfoButton
                                lang={lang}
                                title={
                                  lang === 'hi' ? 'पैसे और बिल सुरक्षा' : 'Financial Privacy Controls'
                                }
                                body={
                                  lang === 'hi'
                                    ? 'ये स्विच तय करते हैं कि इस स्टाफ या मैनेजर को गैराज की कमाई, बिल राशि, जमा पैसा और बकाया दिखे या पूरी तरह छुप जाए।'
                                    : 'Controls whether this member can see bill totals, received payments, balances, or download/share customer bills.'
                                }
                              />
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  updatePerms((_, f) => {
                                    f.canViewBillAmount = false;
                                    f.canViewPaidAmount = false;
                                    f.canViewDueAmount = false;
                                    f.canPrintShareBill = false;
                                    f.financialDateScope = 'today';
                                  })
                                }
                                className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer whitespace-nowrap"
                              >
                                {lang === 'hi' ? 'सब छुपाएं' : 'Hide All'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updatePerms((_, f) => {
                                    f.canViewBillAmount = true;
                                    f.canViewPaidAmount = true;
                                    f.canViewDueAmount = true;
                                    f.canPrintShareBill = true;
                                  })
                                }
                                className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                              >
                                {lang === 'hi' ? 'सब दिखाएं' : 'Show All'}
                              </button>
                            </div>
                          </div>

                          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? 'बिल राशि देखें (Bill Amount)' : 'View Bill Amount'}
                              description={
                                lang === 'hi'
                                  ? 'कुल बिल, पार्ट्स रेट, लेबर और GST राशि'
                                  : 'Total bill, parts/labour rates, and GST'
                              }
                              info={{
                                title: lang === 'hi' ? 'बिल राशि (Bill Amount)' : 'View Bill Amount',
                                body:
                                  lang === 'hi'
                                    ? 'बंद रखने पर स्टाफ सिर्फ गाड़ी व काम के नाम देख पाएंगे — किसी भी पार्ट का रेट, लेबर चार्ज या कुल बिल राशि नहीं दिखेगी।'
                                    : 'When OFF, staff can view vehicle/job details without seeing part prices, labour rates, GST, or bill totals.',
                              }}
                              checked={flags.canViewBillAmount}
                              onChange={(v) =>
                                updatePerms((_, f) => {
                                  f.canViewBillAmount = v;
                                })
                              }
                            />
                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? 'जमा राशि देखें (Paid Amount)' : 'View Paid Amount'}
                              description={
                                lang === 'hi'
                                  ? 'एडवांस और प्राप्त पेमेंट्स'
                                  : 'Advance and received payments'
                              }
                              info={{
                                title: lang === 'hi' ? 'जमा राशि (Paid Amount)' : 'View Paid Amount',
                                body:
                                  lang === 'hi'
                                    ? 'बंद रखने पर स्टाफ को यह नहीं दिखेगा कि ग्राहक ने कितना एडवांस या पेमेंट जमा किया है।'
                                    : 'Hides all advance and received payment amounts when turned OFF.',
                              }}
                              checked={flags.canViewPaidAmount}
                              onChange={(v) =>
                                updatePerms((_, f) => {
                                  f.canViewPaidAmount = v;
                                })
                              }
                            />
                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? 'बकाया राशि देखें (Due Amount)' : 'View Due / Balance'}
                              info={{
                                title: lang === 'hi' ? 'बकाया राशि (Due / Balance)' : 'View Due / Balance',
                                body:
                                  lang === 'hi'
                                    ? 'बंद रखने पर ग्राहक पर कितना पैसा बाकी (उधारी) है, यह छुपा रहेगा।'
                                    : 'Hides remaining customer balance / pending due amounts when turned OFF.',
                              }}
                              checked={flags.canViewDueAmount}
                              onChange={(v) =>
                                updatePerms((_, f) => {
                                  f.canViewDueAmount = v;
                                })
                              }
                            />
                            <ToggleRow
                              lang={lang}
                              title={
                                lang === 'hi'
                                  ? 'PDF डाउनलोड / प्रिंट / WhatsApp बिल'
                                  : 'Download PDF / Print / WhatsApp Bill'
                              }
                              info={{
                                title:
                                  lang === 'hi'
                                    ? 'PDF / प्रिंट / WhatsApp बिल'
                                    : 'Print, PDF & WhatsApp Bill',
                                body:
                                  lang === 'hi'
                                    ? 'बंद रखने पर स्टाफ बिल का PDF डाउनलोड, प्रिंट या ग्राहक को WhatsApp पर शेयर नहीं कर सकता।'
                                    : 'Prevents downloading PDF bills, printing invoices, or sharing bill details on WhatsApp.',
                              }}
                              checked={flags.canPrintShareBill}
                              onChange={(v) =>
                                updatePerms((_, f) => {
                                  f.canPrintShareBill = v;
                                })
                              }
                            />
                            <ToggleRow
                              lang={lang}
                              title={
                                lang === 'hi'
                                  ? 'पेमेंट लॉकर अनलॉक अनुमति (Payment Locker Access)'
                                  : 'Payment Locker Unlock Access'
                              }
                              info={{
                                title:
                                  lang === 'hi'
                                    ? 'पेमेंट लॉकर अनलॉक अनुमति'
                                    : 'Payment Locker Unlock Access',
                                body:
                                  lang === 'hi'
                                    ? 'चालू रहने पर यह स्टाफ/मैनेजर केवल Admin द्वारा सेट किए गए PIN से ही पेमेंट लॉकर अनलॉक कर सकता है। स्टाफ अपना निजी PIN या फिंगरप्रिंट सेट नहीं कर सकता।'
                                    : 'When ON, this staff/manager can unlock the Payment Locker using the Admin-configured PIN only. They cannot set a personal PIN or fingerprint.',
                              }}
                              checked={Boolean(flags.canUnlockLocker)}
                              onChange={(v) =>
                                updatePerms((_, f) => {
                                  f.canUnlockLocker = v;
                                })
                              }
                            />

                            {/* Clean Full-Width 2-Option Date Scope (Fixes old 3-col empty gap bug!) */}
                            <div className="py-3 space-y-2">
                              <div>
                                <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                                  <span>
                                    {lang === 'hi'
                                      ? 'कौनसी तारीख की राशि दिखे? (Date Limit)'
                                      : 'Which dates can show amounts?'}
                                  </span>
                                  <InfoButton
                                    lang={lang}
                                    title={
                                      lang === 'hi'
                                        ? 'तारीख सीमा (Date Limit)'
                                        : 'Financial Date Limit'
                                    }
                                    body={
                                      lang === 'hi'
                                        ? '"केवल आज की" चुनने पर स्टाफ सिर्फ आज की गाड़ियों की अनुमति प्राप्त राशि देख पाएगा — पुरानी तारीखों की कमाई सुरक्षित छुप जाएगी। फोन की तारीख बदलने से भी यह नियम टूटता नहीं है।'
                                        : '"Today\'s Only" uses verified network date so earlier days\' amounts stay hidden even if the device clock is changed.'
                                    }
                                  />
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  {lang === 'hi'
                                    ? 'इंटरनेट तारीख के अनुसार पुरानी गाड़ियों की राशि अपने-आप छुप जाएगी।'
                                    : 'Uses network date to automatically hide amounts on earlier entries.'}
                                </p>
                              </div>
                              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updatePerms((_, f) => {
                                      f.financialDateScope = 'today';
                                    })
                                  }
                                  className={`min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                                    flags.financialDateScope === 'today'
                                      ? 'bg-white dark:bg-[#131A26] text-emerald-700 dark:text-emerald-400 shadow-xs'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {lang === 'hi' ? 'केवल आज की' : "Today's Only"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updatePerms((_, f) => {
                                      f.financialDateScope = 'all';
                                    })
                                  }
                                  className={`min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                                    flags.financialDateScope === 'all'
                                      ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {lang === 'hi' ? 'सभी तारीखें' : 'All Entries'}
                                </button>
                              </div>
                            </div>
                          </div>
                        </section>

                        <hr className="border-slate-100 dark:border-slate-800" />

                        {/* SECTION 3: Workshop & Vehicle Entries (Unified — Zero Duplicates!) */}
                        <section className="space-y-1">
                          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 pb-1 flex items-center gap-1.5">
                            <Wrench className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'hi' ? '3. वर्कशॉप व गाड़ी एंट्री' : '3. Workshop & Vehicle Work'}
                            </span>
                            <InfoButton
                              lang={lang}
                              title={
                                lang === 'hi' ? 'वर्कशॉप व गाड़ी एंट्री अधिकार' : 'Workshop & Vehicle Permissions'
                              }
                              body={
                                lang === 'hi'
                                  ? 'तय करें कि यह सदस्य नई गाड़ी जोड़ सकता है, जानकारी बदल सकता है, पार्ट्स जोड़ सकता है, पुरानी Delivered गाड़ियां देख सकता है या डिलीट कर सकता है।'
                                  : 'Controls creating, editing, deleting vehicle entries, adding parts, searching, delivered history, and phonebook visibility.'
                              }
                            />
                          </div>

                          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? 'नई गाड़ी एंट्री बनाएं' : 'Create New Vehicle Entry'}
                              info={{
                                title: lang === 'hi' ? 'नई गाड़ी एंट्री' : 'Create New Vehicle Entry',
                                body:
                                  lang === 'hi'
                                    ? 'चालू होने पर यह स्टाफ वर्कशॉप में आई नई गाड़ी का जॉब कार्ड बना सकता है।'
                                    : 'Allows adding new vehicle job cards to your workshop ledger.',
                              }}
                              checked={draftPerms.pages.entry && draftPerms.actions.entries.create}
                              onChange={(v) =>
                                updatePerms((n) => {
                                  n.pages.entry = v;
                                  n.actions.entries.create = v;
                                  if (v) n.actions.entries.view = true;
                                })
                              }
                            />
                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? 'गाड़ी की जानकारी एडिट करें' : 'Edit Vehicle Details'}
                              description={
                                lang === 'hi'
                                  ? 'चालू होने पर स्टाफ गाड़ी का विवरण व स्टेटस बदल सकता है (पैसे ऊपर की सेटिंग से ही दिखेंगे)।'
                                  : 'Lets staff update vehicle info and status while financial visibility stays controlled above.'
                              }
                              info={{
                                title: lang === 'hi' ? 'गाड़ी विवरण एडिट करें' : 'Edit Vehicle Details',
                                body:
                                  lang === 'hi'
                                    ? 'स्टाफ गाड़ी का नाम, मीटर, समस्या या स्टेटस (Pending / In Repair / Ready) बदल पाएगा। पैसे फिर भी सेक्शन 2 के नियमों से ही दिखेंगे।'
                                    : 'Lets staff update vehicle info and repair status. Pricing visibility still obeys Section 2.',
                              }}
                              checked={draftPerms.actions.entries.edit}
                              onChange={(v) =>
                                updatePerms((n) => {
                                  n.actions.entries.edit = v;
                                  if (v) n.actions.entries.view = true;
                                })
                              }
                            />
                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? 'गाड़ी एंट्री डिलीट करें' : 'Delete Vehicle Entry'}
                              info={{
                                title: lang === 'hi' ? 'गाड़ी एंट्री डिलीट करें' : 'Delete Vehicle Entry',
                                body:
                                  lang === 'hi'
                                    ? 'सुरक्षा के लिए सामान्य स्टाफ के लिए इसे OFF ही रखें। चालू होने पर वह गाड़ी रिकॉर्ड को रीसायकल बिन में भेज सकता है।'
                                    : 'Keep OFF for regular staff. When ON, this member can move vehicle records to Recycle Bin.',
                              }}
                              checked={draftPerms.actions.entries.delete}
                              onChange={(v) =>
                                updatePerms((n) => {
                                  n.actions.entries.delete = v;
                                })
                              }
                            />
                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? '+ पार्ट्स जोड़ें (Quick Add Parts)' : 'Add Parts (+ Parts)'}
                              description={
                                draftPerms.actions.entries.edit
                                  ? lang === 'hi'
                                    ? 'एडिट अधिकार चालू होने पर पार्ट्स जोड़ना अपने-आप चालू रहता है।'
                                    : 'Included automatically while Edit Vehicle Details is enabled.'
                                  : undefined
                              }
                              info={{
                                title: lang === 'hi' ? '+ पार्ट्स जोड़ें' : 'Quick Add Parts',
                                body:
                                  lang === 'hi'
                                    ? 'मैकेनिक या स्टाफ चालू गाड़ी में बदले गए पार्ट्स/काम का नाम जोड़ सकता है, बिना पूरा बिल एडिट किए।'
                                    : 'Lets staff append used parts or work items to active vehicles without full edit rights.',
                              }}
                              checked={flags.canAddParts || draftPerms.actions.entries.edit}
                              disabled={draftPerms.actions.entries.edit}
                              onChange={(v) =>
                                updatePerms((_, f) => {
                                  f.canAddParts = v;
                                })
                              }
                            />
                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? 'गाड़ी खोजें (Search)' : 'Search Vehicles'}
                              info={{
                                title: lang === 'hi' ? 'गाड़ी खोजें (Search)' : 'Search Vehicles',
                                body:
                                  lang === 'hi'
                                    ? 'गाड़ी नंबर या ग्राहक नाम से रिकॉर्ड खोजने का पेज दिखाता/छुपाता है।'
                                    : 'Shows or hides the vehicle search screen.',
                              }}
                              checked={draftPerms.pages.search}
                              onChange={(v) =>
                                updatePerms((n) => {
                                  n.pages.search = v;
                                })
                              }
                            />
                            <ToggleRow
                              lang={lang}
                              title={
                                lang === 'hi'
                                  ? 'Delivered गाड़ियां दिखाएं'
                                  : 'View Delivered Vehicles'
                              }
                              description={
                                lang === 'hi'
                                  ? 'बंद रहने पर केवल Pending, In Repair और Ready गाड़ियां दिखेंगी।'
                                  : 'When OFF, only Pending, In Repair & Ready vehicles are visible.'
                              }
                              info={{
                                title: lang === 'hi' ? 'Delivered गाड़ियां दिखाएं' : 'View Delivered Vehicles',
                                body:
                                  lang === 'hi'
                                    ? 'बंद रखने से पुराना हिसाब व जा चुकी गाड़ियों का इतिहास स्टाफ को नहीं दिखता — सिर्फ अभी गैराज में खड़ी गाड़ियां दिखेंगी।'
                                    : 'Keeps completed/delivered job history private so staff only focus on vehicles currently in the workshop.',
                              }}
                              checked={flags.canViewDeliveredVehicles}
                              onChange={(v) =>
                                updatePerms((_, f) => {
                                  f.canViewDeliveredVehicles = v;
                                })
                              }
                            />
                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? 'फोनबुक (Contacts)' : 'Phonebook'}
                              info={{
                                title: lang === 'hi' ? 'फोनबुक (Contacts)' : 'Phonebook Access',
                                body:
                                  lang === 'hi'
                                    ? 'बंद रखने पर ग्राहकों के मोबाइल नंबरों की पूरी डायरेक्टरी स्टाफ को नहीं दिखेगी।'
                                    : 'Controls access to the full customer contact directory.',
                              }}
                              checked={flags.canViewPhoneBook}
                              onChange={(v) =>
                                updatePerms((_, f) => {
                                  f.canViewPhoneBook = v;
                                })
                              }
                            />
                          </div>
                        </section>

                        <hr className="border-slate-100 dark:border-slate-800" />

                        {/* SECTION 4: Payments, Dealers & Parts (Unified — Zero Duplicates!) */}
                        <section className="space-y-1">
                          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 pb-1 flex items-center gap-1.5">
                            <span>
                              {lang === 'hi' ? '4. भुगतान, डीलर व पार्ट्स मेन्यू' : '4. Payments, Dealers & Parts'}
                            </span>
                            <InfoButton
                              lang={lang}
                              title={
                                lang === 'hi' ? 'भुगतान, डीलर व पार्ट्स' : 'Payments, Dealers & Parts'
                              }
                              body={
                                lang === 'hi'
                                  ? 'यहाँ से बकाया पेमेंट (उधारी), कार बाज़ार डीलर खाते और स्पेयर पार्ट्स इन्वेंटरी के मुख्य मेन्यू व उनके जोड़ने/एडिट/डिलीट अधिकार तय करें।'
                                  : 'Control access and Create/Edit/Delete actions for Due Payments, Car Bazar dealer accounts, and Parts Inventory.'
                              }
                            />
                          </div>

                          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? 'बकाया भुगतान (Due Payment)' : 'Due Payment'}
                              info={{
                                title: lang === 'hi' ? 'बकाया भुगतान (Due Payment)' : 'Due Payment',
                                body:
                                  lang === 'hi'
                                    ? 'उधारी खाता देखने, पेमेंट जमा करने या गलती से हुई पेमेंट वापस (Reverse) करने की अनुमति देता है।'
                                    : 'Lets this member view pending balances, receive payments, or reverse mistaken payments.',
                              }}
                              checked={draftPerms.pages.udhari}
                              onChange={(v) =>
                                updatePerms((n) => {
                                  n.pages.udhari = v;
                                  if (!v) {
                                    n.actions.payments.receivePayment = false;
                                    n.actions.payments.reversePayment = false;
                                  }
                                })
                              }
                            >
                              <div className="flex flex-wrap gap-2">
                                <InlineCheckChip
                                  label={lang === 'hi' ? 'पेमेंट लें' : 'Receive Payment'}
                                  checked={draftPerms.actions.payments.receivePayment}
                                  onToggle={() =>
                                    updatePerms((n) => {
                                      n.actions.payments.receivePayment = !n.actions.payments.receivePayment;
                                    })
                                  }
                                />
                                <InlineCheckChip
                                  label={lang === 'hi' ? 'पेमेंट वापस करें' : 'Reverse Payment'}
                                  checked={draftPerms.actions.payments.reversePayment}
                                  danger
                                  onToggle={() =>
                                    updatePerms((n) => {
                                      n.actions.payments.reversePayment = !n.actions.payments.reversePayment;
                                    })
                                  }
                                />
                              </div>
                            </ToggleRow>

                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? 'डीलर खाता (Car Bazar)' : 'Dealer A/C (Car Bazar)'}
                              info={{
                                title: lang === 'hi' ? 'डीलर खाता (Car Bazar)' : 'Dealer Accounts',
                                body:
                                  lang === 'hi'
                                    ? 'डीलर/कार बाज़ार के अलग खातों को देखने और उन्हें जोड़ने, बदलने या हटाने के अधिकार नियंत्रित करता है।'
                                    : 'Controls access to Car Bazar / dealer ledger accounts and Create/Edit/Delete actions.',
                              }}
                              checked={draftPerms.pages.carBazar}
                              onChange={(v) =>
                                updatePerms((n) => {
                                  n.pages.carBazar = v;
                                  n.actions.carBazar.view = v;
                                  if (!v) {
                                    n.actions.carBazar.create = false;
                                    n.actions.carBazar.edit = false;
                                    n.actions.carBazar.delete = false;
                                  }
                                })
                              }
                            >
                              <div className="flex flex-wrap gap-2">
                                <InlineCheckChip
                                  label={lang === 'hi' ? 'जोड़ें' : 'Create'}
                                  checked={draftPerms.actions.carBazar.create}
                                  onToggle={() =>
                                    updatePerms((n) => {
                                      n.actions.carBazar.create = !n.actions.carBazar.create;
                                    })
                                  }
                                />
                                <InlineCheckChip
                                  label={lang === 'hi' ? 'एडिट' : 'Edit'}
                                  checked={draftPerms.actions.carBazar.edit}
                                  onToggle={() =>
                                    updatePerms((n) => {
                                      n.actions.carBazar.edit = !n.actions.carBazar.edit;
                                    })
                                  }
                                />
                                <InlineCheckChip
                                  label={lang === 'hi' ? 'डिलीट' : 'Delete'}
                                  checked={draftPerms.actions.carBazar.delete}
                                  danger
                                  onToggle={() =>
                                    updatePerms((n) => {
                                      n.actions.carBazar.delete = !n.actions.carBazar.delete;
                                    })
                                  }
                                />
                              </div>
                            </ToggleRow>

                            <ToggleRow
                              lang={lang}
                              title={lang === 'hi' ? 'पार्ट्स / बारकोड (Inventory)' : 'Parts / Barcode'}
                              info={{
                                title: lang === 'hi' ? 'पार्ट्स व बारकोड स्टॉक' : 'Parts / Barcode Inventory',
                                body:
                                  lang === 'hi'
                                    ? 'स्पेयर पार्ट्स स्टॉक सूची और बारकोड स्कैन/मैनेजमेंट तक पहुँच तय करता है।'
                                    : 'Controls access to the spare parts catalog, stock, and barcode tools.',
                              }}
                              checked={draftPerms.pages.parts}
                              onChange={(v) =>
                                updatePerms((n) => {
                                  n.pages.parts = v;
                                  n.actions.parts.view = v;
                                  if (!v) {
                                    n.actions.parts.create = false;
                                    n.actions.parts.edit = false;
                                    n.actions.parts.delete = false;
                                  }
                                })
                              }
                            >
                              <div className="flex flex-wrap gap-2">
                                <InlineCheckChip
                                  label={lang === 'hi' ? 'जोड़ें' : 'Create'}
                                  checked={draftPerms.actions.parts.create}
                                  onToggle={() =>
                                    updatePerms((n) => {
                                      n.actions.parts.create = !n.actions.parts.create;
                                    })
                                  }
                                />
                                <InlineCheckChip
                                  label={lang === 'hi' ? 'एडिट' : 'Edit'}
                                  checked={draftPerms.actions.parts.edit}
                                  onToggle={() =>
                                    updatePerms((n) => {
                                      n.actions.parts.edit = !n.actions.parts.edit;
                                    })
                                  }
                                />
                                <InlineCheckChip
                                  label={lang === 'hi' ? 'डिलीट' : 'Delete'}
                                  checked={draftPerms.actions.parts.delete}
                                  danger
                                  onToggle={() =>
                                    updatePerms((n) => {
                                      n.actions.parts.delete = !n.actions.parts.delete;
                                    })
                                  }
                                />
                              </div>
                            </ToggleRow>
                          </div>
                        </section>

                        <hr className="border-slate-100 dark:border-slate-800" />

                        {/* SECTION 5: Reports & Admin Tools (Collapsible to keep Staff screen minimal) */}
                        <section className="space-y-2">
                          <div className="w-full min-h-[40px] flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-expanded={showAdminTools}
                                  onClick={() => setShowAdminTools((s) => !s)}
                                  className="text-left cursor-pointer hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                                >
                                  {lang === 'hi' ? '5. रिपोर्ट व एडमिन टूल्स' : '5. Reports & Admin Tools'}
                                </button>
                                <InfoButton
                                  lang={lang}
                                  title={
                                    lang === 'hi' ? 'रिपोर्ट व एडमिन टूल्स' : 'Reports & Admin Tools'
                                  }
                                  body={
                                    lang === 'hi'
                                      ? 'ये संवेदनशील विकल्प हैं — आम तौर पर इन्हें सिर्फ भरोसेमंद मैनेजर को ही चालू करके देना चाहिए।'
                                      : 'High-trust controls. Enable these only for trusted Managers.'
                                  }
                                />
                              </div>
                              <button
                                type="button"
                                aria-expanded={showAdminTools}
                                onClick={() => setShowAdminTools((s) => !s)}
                                className="block w-full text-left text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 cursor-pointer"
                              >
                                {lang === 'hi'
                                  ? 'रिपोर्ट्स, डैशबोर्ड, रीसायकल बिन, बैकअप, सेटिंग्स, ऑडिट लॉग'
                                  : 'Reports, Dashboard, Recycle Bin, Backup, Settings, Audit Logs'}
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-label={
                                showAdminTools
                                  ? lang === 'hi'
                                    ? 'छुपाएं'
                                    : 'Collapse section'
                                  : lang === 'hi'
                                  ? 'दिखाएं'
                                  : 'Expand section'
                              }
                              aria-expanded={showAdminTools}
                              onClick={() => setShowAdminTools((s) => !s)}
                              className="w-9 h-9 inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 shrink-0 cursor-pointer"
                            >
                              {showAdminTools ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>

                          {showAdminTools && (
                            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 pt-1">
                              <ToggleRow
                                lang={lang}
                                title={lang === 'hi' ? 'फुल डैशबोर्ड (Full Dashboard)' : 'Full Dashboard'}
                                info={{
                                  title: lang === 'hi' ? 'फुल डैशबोर्ड' : 'Full Dashboard',
                                  body:
                                    lang === 'hi'
                                      ? 'गाड़ी संख्या और दिन/महीने की कुल समरी दिखाने वाला मुख्य डैशबोर्ड।'
                                      : 'Summary KPI cards and overview dashboard.',
                                }}
                                checked={draftPerms.pages.dashboard}
                                onChange={(v) =>
                                  updatePerms((n) => {
                                    n.pages.dashboard = v;
                                  })
                                }
                              />
                              <ToggleRow
                                lang={lang}
                                title={lang === 'hi' ? 'रिपोर्ट्स व एक्सपोर्ट (Reports)' : 'Reports & Exports'}
                                info={{
                                  title: lang === 'hi' ? 'रिपोर्ट्स व एक्सपोर्ट' : 'Reports & Exports',
                                  body:
                                    lang === 'hi'
                                      ? 'कमाई और बिलिंग की रिपोर्ट देखने व PDF/Excel फ़ाइल डाउनलोड करने की अनुमति देता है।'
                                      : 'Grants access to business reports and PDF/Excel downloads.',
                                }}
                                checked={draftPerms.pages.reports}
                                onChange={(v) =>
                                  updatePerms((n) => {
                                    n.pages.reports = v;
                                    n.actions.reports.viewReports = v;
                                    if (!v) n.actions.reports.exportPdfExcel = false;
                                  })
                                }
                              >
                                <div className="flex flex-wrap gap-2">
                                  <InlineCheckChip
                                    label="PDF / Excel"
                                    checked={draftPerms.actions.reports.exportPdfExcel}
                                    onToggle={() =>
                                      updatePerms((n) => {
                                        n.actions.reports.exportPdfExcel = !n.actions.reports.exportPdfExcel;
                                      })
                                    }
                                  />
                                </div>
                              </ToggleRow>
                              <ToggleRow
                                lang={lang}
                                title={lang === 'hi' ? 'रीसायकल बिन (Recycle Bin)' : 'Recycle Bin'}
                                info={{
                                  title: lang === 'hi' ? 'रीसायकल बिन' : 'Recycle Bin',
                                  body:
                                    lang === 'hi'
                                      ? 'डिलीट की गई गाड़ियों को वापस लाने (Restore) या हमेशा के लिए मिटाने की अनुमति देता है।'
                                      : 'Allows restoring deleted items or permanently erasing them.',
                                  note:
                                    lang === 'hi'
                                      ? '"हमेशा डिलीट" अधिकार केवल मुख्य Admin के पास रखना सबसे सुरक्षित है।'
                                      : 'Keeping "Perm Delete" OFF for staff/managers is recommended.',
                                }}
                                checked={draftPerms.pages.recycleBin}
                                onChange={(v) =>
                                  updatePerms((n) => {
                                    n.pages.recycleBin = v;
                                    if (!v) {
                                      n.actions.recycleBin.restore = false;
                                      n.actions.recycleBin.permanentDelete = false;
                                    }
                                  })
                                }
                              >
                                <div className="flex flex-wrap gap-2">
                                  <InlineCheckChip
                                    label={lang === 'hi' ? 'वापस लाएं (Restore)' : 'Restore'}
                                    checked={draftPerms.actions.recycleBin.restore}
                                    onToggle={() =>
                                      updatePerms((n) => {
                                        n.actions.recycleBin.restore = !n.actions.recycleBin.restore;
                                      })
                                    }
                                  />
                                  <InlineCheckChip
                                    label={lang === 'hi' ? 'हमेशा डिलीट' : 'Perm Delete'}
                                    checked={draftPerms.actions.recycleBin.permanentDelete}
                                    danger
                                    onToggle={() =>
                                      updatePerms((n) => {
                                        n.actions.recycleBin.permanentDelete = !n.actions.recycleBin.permanentDelete;
                                      })
                                    }
                                  />
                                </div>
                              </ToggleRow>
                              <ToggleRow
                                lang={lang}
                                title={lang === 'hi' ? 'ड्राइव बैकअप (Drive Backup)' : 'Drive Backup'}
                                info={{
                                  title: lang === 'hi' ? 'ड्राइव बैकअप' : 'Drive Backup',
                                  body:
                                    lang === 'hi'
                                      ? 'Google Drive पर डेटा बैकअप लेने, वापस लाने या बैकअप फ़ाइल हटाने की अनुमति।'
                                      : 'Controls creating, restoring, or deleting Google Drive backup files.',
                                }}
                                checked={draftPerms.pages.backup}
                                onChange={(v) =>
                                  updatePerms((n) => {
                                    n.pages.backup = v;
                                    if (!v) {
                                      n.actions.backup.backupDrive = false;
                                      n.actions.backup.restoreDrive = false;
                                      n.actions.backup.deleteDriveFile = false;
                                    }
                                  })
                                }
                              >
                                <div className="flex flex-wrap gap-2">
                                  <InlineCheckChip
                                    label="Backup"
                                    checked={draftPerms.actions.backup.backupDrive}
                                    onToggle={() =>
                                      updatePerms((n) => {
                                        n.actions.backup.backupDrive = !n.actions.backup.backupDrive;
                                      })
                                    }
                                  />
                                  <InlineCheckChip
                                    label="Restore"
                                    checked={draftPerms.actions.backup.restoreDrive}
                                    onToggle={() =>
                                      updatePerms((n) => {
                                        n.actions.backup.restoreDrive = !n.actions.backup.restoreDrive;
                                      })
                                    }
                                  />
                                  <InlineCheckChip
                                    label={lang === 'hi' ? 'फ़ाइल डिलीट' : 'Del File'}
                                    checked={draftPerms.actions.backup.deleteDriveFile}
                                    danger
                                    onToggle={() =>
                                      updatePerms((n) => {
                                        n.actions.backup.deleteDriveFile = !n.actions.backup.deleteDriveFile;
                                      })
                                    }
                                  />
                                </div>
                              </ToggleRow>
                              <ToggleRow
                                lang={lang}
                                title={lang === 'hi' ? 'गैराज सेटिंग्स बदलें' : 'Manage Garage Settings'}
                                info={{
                                  title: lang === 'hi' ? 'गैराज सेटिंग्स' : 'Manage Garage Settings',
                                  body:
                                    lang === 'hi'
                                      ? 'चालू होने पर यह सदस्य ऐप की सामान्य सेटिंग्स (जैसे भाषा, थीम, अलर्ट आदि) खोल और बदल पाएगा।'
                                      : 'Allows opening and changing general garage preferences.',
                                }}
                                checked={draftPerms.pages.settings || draftPerms.actions.settings.manageGarageSettings}
                                onChange={(v) =>
                                  updatePerms((n) => {
                                    n.pages.settings = v;
                                    n.actions.settings.manageGarageSettings = v;
                                  })
                                }
                              />
                              <ToggleRow
                                lang={lang}
                                title={lang === 'hi' ? 'एडिट इतिहास (Audit Logs) देखें' : 'View Audit Logs'}
                                info={{
                                  title: lang === 'hi' ? 'एडिट इतिहास (Audit Logs)' : 'View Audit Logs',
                                  body:
                                    lang === 'hi'
                                      ? 'किसने, कब, कौनसा बिल या एंट्री बदली/डिलीट की — इसका पूरा रिकॉर्ड देखने की अनुमति।'
                                      : 'Lets this member inspect who edited or deleted records and when.',
                                }}
                                checked={flags.canViewAuditLogs}
                                onChange={(v) =>
                                  updatePerms((_, f) => {
                                    f.canViewAuditLogs = v;
                                  })
                                }
                              />
                            </div>
                          )}
                        </section>
                      </div>

                      {/* Clean Sticky Save Bar */}
                      <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0F1522] flex flex-wrap items-center justify-between gap-2.5">
                        <div className="text-xs font-medium min-w-0">
                          {isDirty ? (
                            <span className="text-amber-700 dark:text-amber-400">
                              {lang === 'hi' ? '● बदलाव सेव नहीं हुए हैं' : '● Unsaved changes'}
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">
                              {lang === 'hi' ? 'सभी सेटिंग्स सेव हैं' : 'All changes saved'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {isDirty && (
                            <button
                              type="button"
                              onClick={handleReset}
                              className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{lang === 'hi' ? 'रीसेट' : 'Reset'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={saving || !isDirty}
                            onClick={handleSave}
                            className="h-10 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              {saving
                                ? lang === 'hi'
                                  ? 'सेव हो रहा...'
                                  : 'Saving...'
                                : lang === 'hi'
                                ? 'अधिकार सेव करें'
                                : 'Save Permissions'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* === PAUSE OR DELETE STAFF FIELD (Pause/Resume + Delete Warning Modal, Data Preserved) === */}
                  <div className="rounded-xl bg-red-50/50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/60 p-4 space-y-3">
                    <div>
                      <div className="text-sm font-bold text-red-800 dark:text-red-300 flex items-center gap-2">
                        <Pause className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <span>
                          {lang === 'hi'
                            ? 'स्टाफ पॉज़ या डिलीट करें (Pause / Delete Staff)'
                            : 'Pause or Delete Staff'}
                        </span>
                        <InfoButton
                          lang={lang}
                          title={
                            lang === 'hi'
                              ? 'पॉज़ और डिलीट में अंतर'
                              : 'Pause vs Delete Staff'
                          }
                          body={
                            lang === 'hi'
                              ? 'पॉज़ करने पर स्टाफ का लॉगिन अस्थायी रूप से रुक जाता है लेकिन उसके अधिकार और जुड़ाव सुरक्षित रहते हैं — आप एक टैप में फिर से चालू कर सकते हैं। डिलीट करने पर लॉगिन हमेशा के लिए हट जाता है और वापस जोड़ने के लिए नया Join Code देना होगा।'
                              : 'Pausing temporarily locks login while keeping permissions linked so you can Resume anytime in 1 tap. Deleting permanently unlinks the account and requires a new Join Code to rejoin.'
                          }
                          note={
                            lang === 'hi'
                              ? 'आपका पूरा डेटा सुरक्षित है: दोनों ही स्थिति में गाड़ी एंट्री, बिल या पेमेंट कभी डिलीट नहीं होती।'
                              : 'Your data stays 100% safe: entries, bills, and payments added by that staff member are never deleted in either case.'
                          }
                        />
                      </div>
                      <p className="text-[11px] text-red-700/90 dark:text-red-300/80 mt-1 leading-relaxed">
                        {lang === 'hi'
                          ? 'अस्थायी रूप से रोकना हो तो "पॉज़ करें" चुनें (नया Join Code नहीं लगेगा)। हमेशा के लिए हटाना हो तो "डिलीट करें" चुनें — सारा डेटा सुरक्षित रहेगा।'
                          : 'Use "Pause Staff" to temporarily stop access (no new Join Code needed to resume), or "Delete Staff" to permanently remove login. All entries stay 100% safe.'}
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <select
                        aria-label={lang === 'hi' ? 'पॉज़ या हटाने के लिए स्टाफ चुनें' : 'Select staff to pause or delete'}
                        value={deleteTargetUid}
                        onChange={(e) => setDeleteTargetUid(e.target.value)}
                        className={`${inpClass} flex-1 border-red-200 dark:border-red-900/70 focus:ring-red-600`}
                      >
                        <option value="">
                          {lang === 'hi'
                            ? `स्टाफ चुनें... (कुल ${linkedMembers.length})`
                            : `Select staff... (${linkedMembers.length} total)`}
                        </option>
                        {linkedMembers.map((m) => {
                          const savedDoc = memberPermsMap[m.uid];
                          const mRole =
                            savedDoc?.memberRole || (savedDoc?.preset === 'manager' ? 'manager' : 'staff');
                          const roleText =
                            mRole === 'manager'
                              ? lang === 'hi'
                                ? 'मैनेजर'
                                : 'Manager'
                              : lang === 'hi'
                              ? 'स्टाफ'
                              : 'Staff';
                          const statusTag =
                            m.garageApproved && m.status === 'active'
                              ? ''
                              : m.status === 'pending'
                              ? lang === 'hi'
                                ? ' · मंज़ूरी बाकी'
                                : ' · Pending'
                              : lang === 'hi'
                              ? ' · पॉज़'
                              : ' · Paused';
                          const contact = m.email || m.phone || '';
                          return (
                            <option key={m.uid} value={m.uid}>
                              {m.displayName || contact || 'Staff'}
                              {contact && m.displayName ? ` — ${contact}` : ''} ({roleText}{statusTag})
                            </option>
                          );
                        })}
                      </select>
                      <div className="flex gap-2 shrink-0">
                        {(() => {
                          const targetApproved =
                            deleteTargetMember?.garageApproved === true &&
                            deleteTargetMember?.status === 'active';
                          const targetBusy =
                            deleteTargetMember !== null &&
                            approvalBusyUid === deleteTargetMember.uid;
                          return (
                            <button
                              type="button"
                              disabled={!deleteTargetMember || targetBusy || deletingStaff}
                              onClick={() => {
                                if (!deleteTargetMember) return;
                                void handleToggleApproval(
                                  deleteTargetMember.uid,
                                  !targetApproved,
                                  deleteTargetMember.status
                                );
                              }}
                              className={`min-h-[44px] flex-1 sm:flex-initial px-4 rounded-xl text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-45 ${
                                !deleteTargetMember || targetApproved
                                  ? 'bg-amber-600 hover:bg-amber-700'
                                  : 'bg-emerald-600 hover:bg-emerald-700'
                              }`}
                            >
                              {!deleteTargetMember || targetApproved ? (
                                <>
                                  <Pause className="w-4 h-4" />
                                  <span>
                                    {targetBusy
                                      ? lang === 'hi'
                                        ? 'रुक रहे...'
                                        : 'Pausing...'
                                      : lang === 'hi'
                                      ? 'पॉज़ करें'
                                      : 'Pause Staff'}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Play className="w-4 h-4" />
                                  <span>
                                    {targetBusy
                                      ? lang === 'hi'
                                        ? 'चालू हो रहा...'
                                        : 'Resuming...'
                                      : lang === 'hi'
                                      ? 'चालू करें'
                                      : 'Resume Staff'}
                                  </span>
                                </>
                              )}
                            </button>
                          );
                        })()}
                        <button
                          type="button"
                          disabled={!deleteTargetMember || deletingStaff}
                          onClick={() => setConfirmDeleteOpen(true)}
                          className="min-h-[44px] flex-1 sm:flex-initial px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-45 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>
                            {deletingStaff
                              ? lang === 'hi'
                                ? 'हटा रहे हैं...'
                                : 'Deleting...'
                              : lang === 'hi'
                              ? 'डिलीट करें'
                              : 'Delete Staff'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ================= TAB 2: STAFF DIRECTORY (NO LOGIN) ================= */}
      {activeTab === 'directory' && (
        <div className="space-y-4">
          <div className="flex items-start gap-2">
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed flex-1">
              {lang === 'hi'
                ? 'यह केवल नाम व मोबाइल नंबर की सूची है (बिना लॉगिन वाले मैकेनिक/स्टाफ के लिए)। लॉगिन अधिकार "टीम व अधिकार" टैब से सेट करें।'
                : 'Name and phone directory only (for mechanics without app login). Configure login permissions in the "Team & Access" tab.'}
            </p>
            <InfoButton
              lang={lang}
              title={lang === 'hi' ? 'स्टाफ डायरेक्टरी (बिना लॉगिन)' : 'Staff Directory (No Login)'}
              body={
                lang === 'hi'
                  ? 'यह लिस्ट उन कारीगरों/मैकेनिकों के नाम और नंबर रखने के लिए है जो खुद ऐप लॉगिन नहीं करते — इससे उन्हें आपका डेटा देखने की कोई अनुमति नहीं मिलती।'
                  : 'Just a contact list for mechanics who do not log in to the app. Adding someone here gives zero app access.'
              }
            />
          </div>

          {isAdmin && (
            <form
              onSubmit={handleAddStaff}
              className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
            >
              <FormLegend lang={lang} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'hi' ? 'स्टाफ का नाम' : 'Staff Name'}<RequiredMark />
                  </label>
                  <input
                    type="text"
                    required
                    value={stName}
                    onChange={(e) => setStName(e.target.value)}
                    placeholder={lang === 'hi' ? 'नाम लिखें' : 'Enter name'}
                    className={inpClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'hi' ? 'मोबाइल नंबर' : 'Phone Number'}<OptionalTag lang={lang} />
                  </label>
                  <input
                    type="tel"
                    value={stPhone}
                    onChange={(e) => setStPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className={`${inpClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'hi' ? 'पद (Role)' : 'Role'}
                  </label>
                  <select
                    value={stRole}
                    onChange={(e) => setStRole(e.target.value as UserRole)}
                    className={inpClass}
                  >
                    <option value="Employee">Employee</option>
                    <option value="Manager">Manager</option>
                    <option value="Admin">Admin</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold px-4 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t.common.add}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {staff.length > 0 ? (
            <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {staff.map((st) => {
                const isDirActive = st.isActive !== false;
                const isBusy = dirBusyId === st.id;
                return (
                  <div
                    key={st.id}
                    className={`px-4 py-3 flex items-center justify-between gap-2 text-xs transition-colors ${
                      isDirActive ? '' : 'bg-slate-50/70 dark:bg-[#0B0F19]/60 opacity-80'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate flex flex-wrap items-center gap-1.5">
                        <span className={isDirActive ? '' : 'line-through decoration-slate-400'}>
                          {st.name}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-600 dark:text-slate-400 font-normal">
                          {st.role}
                        </span>
                        {!isDirActive && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                            {lang === 'hi' ? 'पॉज़ है' : 'Paused'}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-500 font-mono truncate mt-0.5">
                        {st.phone || st.email || '—'}
                      </div>
                    </div>
                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-label={
                            isDirActive
                              ? lang === 'hi'
                                ? 'पॉज़ करें'
                                : 'Pause'
                              : lang === 'hi'
                              ? 'चालू करें'
                              : 'Resume'
                          }
                          title={
                            isDirActive
                              ? lang === 'hi'
                                ? 'अस्थायी रूप से पॉज़ करें'
                                : 'Pause staff'
                              : lang === 'hi'
                              ? 'फिर से चालू करें'
                              : 'Resume staff'
                          }
                          onClick={() => void handleToggleDirectoryActive(st)}
                          className={`h-9 px-2.5 inline-flex items-center gap-1 rounded-lg border text-[11px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                            isDirActive
                              ? 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                              : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                          }`}
                        >
                          {isDirActive ? (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              <span>{lang === 'hi' ? 'पॉज़' : 'Pause'}</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" />
                              <span>{lang === 'hi' ? 'चालू' : 'Resume'}</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={t.common.delete}
                          onClick={async () => {
                            await deleteStaffMember(uid, st.id);
                            onToast(lang === 'hi' ? 'स्टाफ हटाया गया।' : 'Staff removed.');
                          }}
                          className="w-9 h-9 inline-flex items-center justify-center text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
              {lang === 'hi' ? 'अभी कोई नाम जोड़ा नहीं गया है।' : 'No directory entries added yet.'}
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 3: DEVICE MODE & SUPER ADMIN ================= */}
      {activeTab === 'device' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <span>{t.settingsHub.staff.modeTitle}</span>
                <InfoButton
                  lang={lang}
                  title={lang === 'hi' ? 'डिवाइस रोल मोड क्या है?' : 'What is Device Role Mode?'}
                  body={
                    lang === 'hi'
                      ? 'यह सिर्फ इसी एक मोबाइल/कंप्यूटर की स्क्रीन पर Admin, Manager या Employee मोड बदलने के लिए है (जैसे दुकान का काउंटर फोन किसी स्टाफ को देते समय)।'
                      : 'Temporarily switches view mode on this single device (helpful when handing the counter phone to staff).'
                  }
                />
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {t.settingsHub.staff.modeDesc}
              </p>
            </div>

            {onChangeRole ? (
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                {(['Admin', 'Manager', 'Employee'] as UserRole[]).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      if (role === 'Admin' && activeRole !== 'Admin' && profile.adminPinHash) {
                        onRequestAdminUnlock?.();
                        return;
                      }
                      onChangeRole(role);
                    }}
                    className={`min-h-[42px] px-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                      activeRole === role
                        ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {role}
                  </button>
                ))}
              </div>
            ) : null}

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {roleLockDesc}
            </p>
          </div>

          {isSuperAdmin && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('superAdmin')}
              className="w-full min-h-[52px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.settingsHub.staff.openSuperAdminBtn}</span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          )}
        </div>
      )}
      <ConfirmModal
        open={confirmDeleteOpen && Boolean(deleteTargetMember)}
        danger
        title={
          lang === 'hi'
            ? 'क्या आप इस स्टाफ को डिलीट करना चाहते हैं?'
            : 'Remove this staff member?'
        }
        message={
          deleteTargetMember
            ? lang === 'hi'
              ? `"${deleteTargetMember.displayName || deleteTargetMember.email}" (${deleteTargetMember.email || deleteTargetMember.phone || 'Staff'}) का गैराज एक्सेस और अधिकार हमेशा के लिए हटा दिए जाएंगे। दोबारा जुड़ने के लिए उसे नया Join Code देना होगा। निश्चिंत रहें — इस स्टाफ द्वारा डाली गई सभी गाड़ी एंट्री, बिल और पेमेंट आपके डेटाबेस में 100% सुरक्षित रहेंगी।`
              : `"${deleteTargetMember.displayName || deleteTargetMember.email}" (${deleteTargetMember.email || deleteTargetMember.phone || 'Staff'}) will permanently lose access to your garage and would need a fresh Join Code to rejoin. Don't worry — all vehicle entries, bills, and payments created by this staff member will remain 100% safe in your database.`
            : ''
        }
        confirmLabel={
          deletingStaff
            ? lang === 'hi'
              ? 'हटा रहे हैं...'
              : 'Removing...'
            : lang === 'hi'
            ? 'हाँ, स्टाफ डिलीट करें'
            : 'Yes, Delete Staff'
        }
        cancelLabel={lang === 'hi' ? 'रद्द करें' : 'Cancel'}
        onConfirm={() => void handleConfirmDeleteStaff()}
        onCancel={() => {
          if (!deletingStaff) setConfirmDeleteOpen(false);
        }}
      />
    </div>
  );
};
