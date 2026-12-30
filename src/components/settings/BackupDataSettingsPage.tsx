import React, { useState } from 'react';
import {
  ChevronRight,
  CloudUpload,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { GarageProfile, Language, NavTab } from '../../types/garage';
import { formatDateDisplay, getStrings } from '../../lib/i18n';
import { updateGarageProfile } from '../../lib/garageStore';
import { SettingsCard, SettingsSubHeader, SettingsToggle, StatusBadge } from './SettingsPrimitives';

interface BackupDataSettingsPageProps {
  lang: Language;
  uid: string;
  profile: GarageProfile;
  driveConnected: boolean;
  isAdmin: boolean;
  needsEmailVerification: boolean;
  onRequestAdminUnlock?: () => void;
  onNavigate?: (tab: NavTab) => void;
  onToast: (msg: string) => void;
  onBack: () => void;
}

export const BackupDataSettingsPage: React.FC<BackupDataSettingsPageProps> = ({
  lang,
  uid,
  profile,
  driveConnected,
  isAdmin,
  needsEmailVerification,
  onRequestAdminUnlock,
  onNavigate,
  onToast,
  onBack,
}) => {
  const t = getStrings(lang);
  const [savingToggle, setSavingToggle] = useState<'auto' | 'sync' | null>(null);

  const lastBackupText = profile.lastDriveBackupAt
    ? `${formatDateDisplay(profile.lastDriveBackupAt.slice(0, 10))} · ${new Date(
        profile.lastDriveBackupAt
      ).toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      })}`
    : t.settingsHub.backup.neverBackedUp;

  const handleToggle = async (field: 'autoBackupEnabled' | 'syncOnNewEntry', value: boolean) => {
    if (needsEmailVerification) {
      onToast(t.settingsHub.garage.verifyBeforeSave);
      return;
    }
    if (!isAdmin) {
      onToast(t.settingsHub.garage.adminOnlyBanner);
      onRequestAdminUnlock?.();
      return;
    }
    setSavingToggle(field === 'autoBackupEnabled' ? 'auto' : 'sync');
    try {
      await updateGarageProfile(uid, { [field]: value });
      onToast(t.settingsHub.backup.toggleSaved);
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setSavingToggle(null);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      <SettingsSubHeader
        title={t.settingsHub.categories.backup.title}
        subtitle={t.settingsHub.categories.backup.desc}
        backLabel={t.settingsHub.backToSettings}
        onBack={onBack}
        hideBackOnDesktop
      />

      <SettingsCard
        icon={CloudUpload}
        iconTone={driveConnected ? 'emerald' : 'amber'}
        title={t.settingsHub.backup.summaryTitle}
        description={
          driveConnected
            ? t.settingsHub.backup.driveConnectedDesc
            : t.settingsHub.backup.driveDisconnectedDesc
        }
        badge={
          <StatusBadge tone={driveConnected ? 'green' : 'amber'}>
            {driveConnected
              ? t.settingsHub.badges.connected
              : t.settingsHub.badges.notConnected}
          </StatusBadge>
        }
      >
        <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            {t.settingsHub.backup.lastBackup}
          </span>
          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
            {lastBackupText}
          </span>
        </div>

        {/* Auto-backup Daily Toggle */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.settingsHub.backup.autoBackupTitle}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.settingsHub.backup.autoBackupDesc}
            </p>
          </div>
          <SettingsToggle
            checked={Boolean(profile.autoBackupEnabled)}
            disabled={savingToggle === 'auto'}
            onChange={(next) => handleToggle('autoBackupEnabled', next)}
            ariaLabel={t.settingsHub.backup.autoBackupTitle}
          />
        </div>

        {/* Sync on New Entry Toggle */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.settingsHub.backup.syncOnEntryTitle}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.settingsHub.backup.syncOnEntryDesc}
            </p>
          </div>
          <SettingsToggle
            checked={Boolean(profile.syncOnNewEntry)}
            disabled={savingToggle === 'sync'}
            onChange={(next) => handleToggle('syncOnNewEntry', next)}
            ariaLabel={t.settingsHub.backup.syncOnEntryTitle}
          />
        </div>

        {/* Cloud Safety Note */}
        <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-3.5 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
            {t.settingsHub.backup.cloudSafeNote}
          </p>
        </div>
      </SettingsCard>

      {onNavigate && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('backup')}
            className="w-full min-h-[68px] p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A26] hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center justify-between gap-3 text-left cursor-pointer shadow-xs transition-colors"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                <CloudUpload className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {t.settingsHub.backup.openBackupBtn}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                  {t.settingsHub.backup.openBackupDesc}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('recycleBin')}
            className="w-full min-h-[68px] p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A26] hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center justify-between gap-3 text-left cursor-pointer shadow-xs transition-colors"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {t.settingsHub.backup.openRecycleBtn}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                  {t.settingsHub.backup.openRecycleDesc}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      )}
    </div>
  );
};
