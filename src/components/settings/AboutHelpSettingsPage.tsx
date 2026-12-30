import React, { useState } from 'react';
import { ChevronRight, FileText, Info, Loader2, PhoneCall, RefreshCw, ShieldCheck } from 'lucide-react';
import type { Language, LegalSectionTab, NavTab } from '../../types/garage';
import { getStrings } from '../../lib/i18n';
import { ConfirmModal } from '../ConfirmModal';
import { SettingsCard, SettingsSubHeader, StatusBadge } from './SettingsPrimitives';

export const APP_DISPLAY_VERSION = 'v2.4.0';

interface AboutHelpSettingsPageProps {
  lang: Language;
  garageName: string;
  isSuperAdmin?: boolean;
  onNavigate?: (tab: NavTab) => void;
  onOpenLegal?: (tab: LegalSectionTab) => void;
  onToast: (msg: string) => void;
  onBack: () => void;
}

export const AboutHelpSettingsPage: React.FC<AboutHelpSettingsPageProps> = ({
  lang,
  garageName,
  isSuperAdmin = false,
  onNavigate,
  onOpenLegal,
  onToast,
  onBack,
}) => {
  const t = getStrings(lang);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefreshCache = async () => {
    setConfirmOpen(false);
    setRefreshing(true);
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      onToast(
        lang === 'hi'
          ? 'ऐप कैश साफ हो गया। पेज रीलोड हो रहा है...'
          : 'App cache cleared. Reloading...'
      );
      window.setTimeout(() => {
        window.location.reload();
      }, 350);
    } catch {
      window.location.reload();
    }
  };

  return (
    <div className="space-y-4 pb-6">
      <SettingsSubHeader
        title={t.settingsHub.categories.about.title}
        subtitle={t.settingsHub.categories.about.desc}
        backLabel={t.settingsHub.backToSettings}
        onBack={onBack}
        hideBackOnDesktop
      />

      <SettingsCard
        icon={Info}
        title={t.settingsHub.about.appInfoTitle}
        description={t.settingsHub.categories.about.desc}
        badge={<StatusBadge tone="blue">{APP_DISPLAY_VERSION}</StatusBadge>}
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-500 dark:text-slate-400 text-xs">
              {t.settingsHub.about.appNameLabel}
            </span>
            <span className="font-bold text-slate-900 dark:text-slate-100">GK Auto Ledger</span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-500 dark:text-slate-400 text-xs">
              {t.settingsHub.about.versionLabel}
            </span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {APP_DISPLAY_VERSION}
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-500 dark:text-slate-400 text-xs">
              {t.settingsHub.about.garageLabel}
            </span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 text-right truncate">
              {garageName || 'GK Auto Ledger'}
            </span>
          </div>
        </div>

        <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-3.5 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
              {t.settingsHub.about.privacyTitle}
            </div>
            <p className="text-xs text-emerald-800/90 dark:text-emerald-300/90 leading-relaxed">
              {t.settingsHub.about.privacyDesc}
            </p>
          </div>
        </div>
      </SettingsCard>

      {onNavigate && (
        <SettingsCard
          icon={PhoneCall}
          iconTone="emerald"
          title={lang === 'hi' ? 'सहायता और संपर्क' : 'Help & Support'}
          description={t.settingsHub.about.openContactDesc}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('userGuide')}
              className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100/70 dark:hover:bg-blue-950/70 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-blue-900 dark:text-blue-200">
                  {lang === 'hi' ? 'यूज़र गाइड (User Guide)' : 'User Guide'}
                </div>
                <div className="text-[11px] text-blue-700/80 dark:text-blue-300/80 line-clamp-1">
                  {lang === 'hi' ? 'ऐप और सेटिंग्स गाइड + PDF' : 'App & Settings guide + PDF'}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-blue-500 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('about')}
              className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.settingsHub.about.openAboutBtn}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                  {t.settingsHub.about.openAboutDesc}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.settingsHub.about.openContactBtn}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                  {t.settingsHub.about.openContactDesc}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </SettingsCard>
      )}

      {(onOpenLegal || onNavigate) && (
        <SettingsCard
          icon={FileText}
          iconTone="blue"
          title={lang === 'hi' ? 'नीतियाँ, डेटा सेफ्टी और अकाउंट डिलीट' : 'Legal, Data Safety & Account Deletion'}
          description={
            lang === 'hi'
              ? 'गोपनीयता नीति, नियम व शर्तें, Play Store डेटा सुरक्षा विवरण और अकाउंट डिलीट करने का अनुरोध।'
              : 'Privacy Policy, Terms & Conditions, Data Safety summary, and Account Deletion request.'
          }
        >
          <div className={`grid grid-cols-1 ${isSuperAdmin ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-2.5`}>
            {(
              [
                {
                  tab: 'privacy' as LegalSectionTab,
                  title: lang === 'hi' ? 'गोपनीयता नीति (Privacy Policy)' : 'Privacy Policy',
                  desc: lang === 'hi' ? 'Super Admin, Firebase, Drive और डिवाइस डेटा विवरण' : 'Data isolation & storage disclosure',
                  danger: false,
                },
                {
                  tab: 'terms' as LegalSectionTab,
                  title: lang === 'hi' ? 'नियम एवं शर्तें (T&C)' : 'Terms & Conditions',
                  desc: lang === 'hi' ? 'फ्री ट्रायल, पेमेंट, एक्टिवेशन व न्यायक्षेत्र नियम' : 'Trial, payment, activation & legal terms',
                  danger: false,
                },
                {
                  tab: 'dataSafety' as LegalSectionTab,
                  title: lang === 'hi' ? 'डेटा सेफ्टी (Data Safety)' : 'Data Safety Form',
                  desc: lang === 'hi' ? 'Google Play डेटा सुरक्षा घोषणा सारांश' : 'Play Console Data Safety disclosures',
                  danger: false,
                },
                ...(!isSuperAdmin
                  ? [
                      {
                        tab: 'deleteAccount' as LegalSectionTab,
                        title: lang === 'hi' ? 'अकाउंट और डेटा डिलीट करें' : 'Delete Account & Data',
                        desc: lang === 'hi' ? 'स्थायी रूप से खाता हटाने का अनुरोध भेजें' : 'Submit a permanent deletion request',
                        danger: true,
                      },
                    ]
                  : []),
              ] as const
            ).map((item) => (
              <button
                key={item.tab}
                type="button"
                onClick={() => {
                  if (onOpenLegal) onOpenLegal(item.tab);
                  else onNavigate?.('legal');
                }}
                className={`w-full min-h-[56px] px-4 py-3 rounded-xl border flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                  item.danger
                    ? 'border-red-200 dark:border-red-900/70 bg-red-50/60 dark:bg-red-950/25 hover:bg-red-100/60 dark:hover:bg-red-950/45'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="min-w-0">
                  <div
                    className={`text-sm font-semibold ${
                      item.danger
                        ? 'text-red-800 dark:text-red-200'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {item.title}
                  </div>
                  <div
                    className={`text-[11px] line-clamp-1 ${
                      item.danger
                        ? 'text-red-700/80 dark:text-red-300/80'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.desc}
                  </div>
                </div>
                <ChevronRight
                  className={`w-4 h-4 shrink-0 ${
                    item.danger ? 'text-red-400' : 'text-slate-400'
                  }`}
                />
              </button>
            ))}
          </div>
        </SettingsCard>
      )}

      <SettingsCard
        icon={RefreshCw}
        iconTone="slate"
        title={t.settingsHub.about.cacheTitle}
        description={t.settingsHub.about.cacheDesc}
      >
        <button
          type="button"
          disabled={refreshing}
          onClick={() => setConfirmOpen(true)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold cursor-pointer"
        >
          {refreshing ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <RefreshCw className="w-4 h-4" />
          )}
          {t.settingsHub.about.cacheBtn}
        </button>
      </SettingsCard>

      <ConfirmModal
        open={confirmOpen}
        title={t.settingsHub.about.cacheConfirmTitle}
        message={t.settingsHub.about.cacheConfirmMsg}
        confirmLabel={t.settingsHub.about.cacheBtn}
        cancelLabel={t.common.cancel}
        onConfirm={handleRefreshCache}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
