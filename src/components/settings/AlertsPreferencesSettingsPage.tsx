import React, { useState } from 'react';
import { Bell, CheckCircle2, Globe } from 'lucide-react';
import type { Language } from '../../types/garage';
import { getStrings } from '../../lib/i18n';
import { loadLocalPreferences, saveLocalPreferences } from '../../lib/preferences';
import { SettingsCard, SettingsSubHeader, SettingsToggle, StatusBadge } from './SettingsPrimitives';

interface AlertsPreferencesSettingsPageProps {
  lang: Language;
  onToast: (msg: string) => void;
  onBack: () => void;
}

export const AlertsPreferencesSettingsPage: React.FC<AlertsPreferencesSettingsPageProps> = ({
  lang,
  onToast,
  onBack,
}) => {
  const t = getStrings(lang);
  const [prefs, setPrefs] = useState(() => loadLocalPreferences(lang));
  const [savedNotice, setSavedNotice] = useState('');

  const updatePref = <K extends keyof typeof prefs>(key: K, value: (typeof prefs)[K]) => {
    const next = saveLocalPreferences({ [key]: value }, lang);
    setPrefs(next);
    setSavedNotice(t.settingsHub.preferences.savedToast);
    onToast(t.settingsHub.preferences.savedToast);
  };

  return (
    <div className="space-y-4 pb-6">
      <SettingsSubHeader
        title={t.settingsHub.categories.preferences.title}
        subtitle={t.settingsHub.categories.preferences.desc}
        backLabel={t.settingsHub.backToSettings}
        onBack={onBack}
        hideBackOnDesktop
      />

      <SettingsCard
        icon={Bell}
        iconTone="amber"
        title={t.settingsHub.preferences.title}
        description={t.settingsHub.preferences.subtitle}
        badge={<StatusBadge tone="slate">{t.settingsHub.badges.local}</StatusBadge>}
      >
        {/* Default WhatsApp Message Language */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.settingsHub.preferences.whatsappLangTitle}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.settingsHub.preferences.whatsappLangDesc}
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => updatePref('whatsappMessageLang', 'hi')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
                prefs.whatsappMessageLang === 'hi'
                  ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Globe className="w-3.5 h-3.5" /> हिंदी
            </button>
            <button
              type="button"
              onClick={() => updatePref('whatsappMessageLang', 'en')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
                prefs.whatsappMessageLang === 'en'
                  ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Globe className="w-3.5 h-3.5" /> English
            </button>
          </div>
        </div>

        {/* Duplicate Vehicle Number Warning */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.settingsHub.preferences.duplicateWarnTitle}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.settingsHub.preferences.duplicateWarnDesc}
            </p>
          </div>
          <SettingsToggle
            checked={prefs.duplicateVehicleWarning}
            onChange={(val) => updatePref('duplicateVehicleWarning', val)}
            ariaLabel={t.settingsHub.preferences.duplicateWarnTitle}
          />
        </div>

        {/* Confirm Before Recycle Bin */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.settingsHub.preferences.confirmDeleteTitle}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.settingsHub.preferences.confirmDeleteDesc}
            </p>
          </div>
          <SettingsToggle
            checked={prefs.confirmBeforeRecycleBin}
            onChange={(val) => updatePref('confirmBeforeRecycleBin', val)}
            ariaLabel={t.settingsHub.preferences.confirmDeleteTitle}
          />
        </div>

        {savedNotice && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}
      </SettingsCard>
    </div>
  );
};
