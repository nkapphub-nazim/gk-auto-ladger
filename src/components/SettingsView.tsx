import React, { useMemo, useState } from 'react';
import {
  Bell,
  ChevronRight,
  CloudUpload,
  Info,
  Lock,
  Palette,
  Shield,
  Store,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import type {
  AppAccount,
  BillingAccount,
  GarageAccessSchedule,
  GarageProfile,
  GarageRecord,
  Language,
  LegalSectionTab,
  MemberPermissionsDoc,
  NavTab,
  PaymentLockerConfig,
  StaffMember,
  ThemeMode,
  UserRole,
} from '../types/garage';
import { getStrings } from '../lib/i18n';
import { auth, getEnrolledMfaFactors } from '../lib/firebase';
import { ENABLE_2FA, ENABLE_MOBILE_OTP_LOGIN } from '../lib/featureFlags';
import type { ThemeOverlayLevel } from '../lib/themeWallpaper';
import { ProfileSettingsPage } from './settings/ProfileSettingsPage';
import { GeneralSettingsPage } from './settings/GeneralSettingsPage';
import { GarageBillingSettingsPage } from './settings/GarageBillingSettingsPage';
import { SecuritySettingsPage } from './settings/SecuritySettingsPage';
import { PaymentLockerSettingsPage } from './settings/PaymentLockerSettingsPage';
import { StaffPermissionsSettingsPage } from './settings/StaffPermissionsSettingsPage';
import { BackupDataSettingsPage } from './settings/BackupDataSettingsPage';
import { AlertsPreferencesSettingsPage } from './settings/AlertsPreferencesSettingsPage';
import { AboutHelpSettingsPage, APP_DISPLAY_VERSION } from './settings/AboutHelpSettingsPage';
import { StatusBadge, type SettingsSubPage } from './settings/SettingsPrimitives';

export type { SettingsSubPage };

interface SettingsViewProps {
  lang: Language;
  theme: ThemeMode;
  uid: string;
  actorUid?: string;
  actorEmail?: string;
  profile: GarageProfile;
  staff?: StaffMember[];
  activeRole?: UserRole;
  onChangeRole?: (role: UserRole) => void;
  onRequestAdminUnlock?: () => void;
  isEmailProvider: boolean;
  emailVerified: boolean;
  isSuperAdmin?: boolean;
  isRealGarageAdmin?: boolean;
  canManageGarageSettings?: boolean;
  canAccessGarageSettingsPage?: boolean;
  account?: AppAccount | null;
  roleLabel?: string;
  accountStatusLabel?: string;
  garageRecord?: GarageRecord | null;
  garageMembers?: AppAccount[];
  memberPermsMap?: Record<string, MemberPermissionsDoc>;
  accessSchedule?: GarageAccessSchedule;
  themeWallpaper: string;
  themeOverlay: ThemeOverlayLevel;
  driveConnected?: boolean;
  activeSubPage?: SettingsSubPage | null;
  onSubPageChange?: (page: SettingsSubPage | null) => void;
  onNavigate?: (tab: NavTab) => void;
  onOpenLegal?: (tab: LegalSectionTab) => void;
  onClose?: () => void;
  onSignOut?: () => void;
  onRefreshAuthUser?: () => Promise<void>;
  onResendVerification?: () => Promise<void>;
  onSaveAppSettings: (settings: {
    lang: Language;
    theme: ThemeMode;
    wallpaper: string;
    overlay: ThemeOverlayLevel;
  }) => Promise<{ ok: boolean; error?: string }>;
  onToast: (msg: string) => void;
  billingAccount?: BillingAccount | null;
  serverNowMs?: number;
  onOpenPayment?: () => void;
  paymentLocker?: PaymentLockerConfig;
  lockerUnlocked?: boolean;
  onLockLocker?: () => void;
  onUnlockLocker?: () => void;
  onLockerConfigUpdated?: (next: PaymentLockerConfig) => void;
}

interface HubCardMeta {
  id: SettingsSubPage;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  iconCls: string;
  badgeTone: 'green' | 'amber' | 'blue' | 'slate';
  badgeText: string;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  lang,
  theme,
  uid,
  actorUid,
  actorEmail = '',
  profile,
  staff = [],
  activeRole = 'Admin',
  onChangeRole,
  onRequestAdminUnlock,
  isEmailProvider,
  emailVerified,
  isSuperAdmin = false,
  isRealGarageAdmin = true,
  canManageGarageSettings = true,
  canAccessGarageSettingsPage = true,
  account = null,
  roleLabel = 'USER',
  accountStatusLabel = 'Active Account',
  garageRecord = null,
  garageMembers = [],
  memberPermsMap = {},
  accessSchedule,
  themeWallpaper,
  themeOverlay,
  driveConnected = false,
  activeSubPage: controlledSubPage,
  onSubPageChange,
  onNavigate,
  onOpenLegal,
  onClose,
  onSignOut,
  onRefreshAuthUser,
  onResendVerification,
  onSaveAppSettings,
  onToast,
  billingAccount = null,
  serverNowMs,
  onOpenPayment,
  paymentLocker,
  lockerUnlocked = false,
  onLockLocker,
  onUnlockLocker,
  onLockerConfigUpdated,
}) => {
  const t = getStrings(lang);
  const [internalSubPage, setInternalSubPage] = useState<SettingsSubPage | null>(null);
  const activeSubPage = controlledSubPage !== undefined ? controlledSubPage : internalSubPage;

  const setSubPage = (next: SettingsSubPage | null) => {
    if (onSubPageChange) onSubPageChange(next);
    else setInternalSubPage(next);
    if (next) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  };

  const needsEmailVerification = isEmailProvider && !emailVerified;
  const isAdmin = activeRole === 'Admin' && canManageGarageSettings;
  const hasMfa = getEnrolledMfaFactors(auth.currentUser).length > 0;
  const hasLinkedPhone = Boolean(auth.currentUser?.phoneNumber);

  const canSeeAdminCards = isSuperAdmin || isRealGarageAdmin || canAccessGarageSettingsPage;

  const cards = useMemo<HubCardMeta[]>(() => {
    const all: HubCardMeta[] = [
      {
        id: 'profile',
        title: lang === 'hi' ? 'प्रोफ़ाइल सेटिंग (Profile Setting)' : 'Profile Setting',
        desc:
          lang === 'hi'
            ? 'अपनी व्यक्तिगत प्रोफ़ाइल, पासवर्ड और खाता प्राथमिकताएं प्रबंधित करें।'
            : 'Manage your personal profile, password and account preferences.',
        icon: UserCircle,
        iconCls: 'bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300',
        badgeTone: 'blue',
        badgeText: roleLabel,
      },
      {
        id: 'general',
        title: t.settingsHub.categories.general.title,
        desc: t.settingsHub.categories.general.desc,
        icon: Palette,
        iconCls: 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300',
        badgeTone: 'blue',
        badgeText: `${lang === 'hi' ? 'हिंदी' : 'EN'} · ${
          theme === 'dark' ? t.settings.dark : t.settings.light
        }`,
      },
      {
        id: 'garage',
        title: t.settingsHub.categories.garage.title,
        desc: t.settingsHub.categories.garage.desc,
        icon: Store,
        iconCls: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300',
        badgeTone: needsEmailVerification ? 'amber' : 'slate',
        badgeText: profile.invoicePrefix
          ? `${profile.invoicePrefix}${profile.nextBillNumber || 1}`
          : `#${profile.nextBillNumber || 1}`,
      },
      {
        id: 'security',
        title: t.settingsHub.categories.security.title,
        desc:
          ENABLE_2FA || ENABLE_MOBILE_OTP_LOGIN
            ? t.settingsHub.categories.security.desc
            : lang === 'hi'
            ? 'ईमेल वेरिफिकेशन, पासवर्ड और PIN।'
            : 'Email verification, password, and PIN.',
        icon: Shield,
        iconCls:
          emailVerified && ((ENABLE_2FA && hasMfa) || (ENABLE_MOBILE_OTP_LOGIN && hasLinkedPhone))
            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
            : needsEmailVerification
            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
            : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300',
        badgeTone: needsEmailVerification ? 'amber' : (ENABLE_2FA && hasMfa) || emailVerified ? 'green' : 'slate',
        badgeText: needsEmailVerification
          ? t.settingsHub.badges.notVerified
          : ENABLE_2FA && hasMfa
          ? `2FA ${t.settingsHub.badges.enabled}`
          : emailVerified
          ? t.settingsHub.badges.verified
          : profile.adminPinHash
          ? t.settingsHub.badges.pinSet
          : t.settingsHub.badges.noPin,
      },
      {
        id: 'locker',
        title: lang === 'hi' ? 'पेमेंट लॉकर (Payment Locker)' : 'Payment Locker',
        desc:
          lang === 'hi'
            ? 'डैशबोर्ड पेमेंट राशि, PIN, फिंगरप्रिंट और ऑटो-लॉक कंट्रोल।'
            : 'Dashboard payment privacy, PIN, fingerprint & auto-lock controls.',
        icon: Lock,
        iconCls: paymentLocker?.enabled
          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
          : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300',
        badgeTone: paymentLocker?.enabled ? 'green' : 'slate',
        badgeText: paymentLocker?.enabled ? 'ON' : 'OFF',
      },
      {
        id: 'staff',
        title: t.settingsHub.categories.staff.title,
        desc: t.settingsHub.categories.staff.desc,
        icon: Users,
        iconCls: 'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300',
        badgeTone: activeRole === 'Admin' ? 'blue' : 'slate',
        badgeText: `${activeRole} · ${staff.length}`,
      },
      {
        id: 'backup',
        title: t.settingsHub.categories.backup.title,
        desc: t.settingsHub.categories.backup.desc,
        icon: CloudUpload,
        iconCls: driveConnected
          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
          : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300',
        badgeTone: driveConnected ? 'green' : 'amber',
        badgeText: driveConnected
          ? t.settingsHub.badges.connected
          : t.settingsHub.badges.notConnected,
      },
      {
        id: 'preferences',
        title: t.settingsHub.categories.preferences.title,
        desc: t.settingsHub.categories.preferences.desc,
        icon: Bell,
        iconCls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300',
        badgeTone: 'slate',
        badgeText: t.settingsHub.badges.local,
      },
      {
        id: 'about',
        title: t.settingsHub.categories.about.title,
        desc: t.settingsHub.categories.about.desc,
        icon: Info,
        iconCls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
        badgeTone: 'blue',
        badgeText: APP_DISPLAY_VERSION,
      },
    ];
    if (canSeeAdminCards) return all;
    return all.filter((c) => c.id === 'profile' || c.id === 'general' || c.id === 'about');
  }, [
      t,
      lang,
      theme,
      roleLabel,
      canSeeAdminCards,
      profile.invoicePrefix,
      profile.nextBillNumber,
      profile.adminPinHash,
      emailVerified,
      needsEmailVerification,
      hasMfa,
      hasLinkedPhone,
      activeRole,
      staff.length,
      driveConnected,
      paymentLocker?.enabled,
    ]);

  const renderSubPage = (page: SettingsSubPage) => {
    switch (page) {
      case 'profile':
        return (
          <ProfileSettingsPage
            lang={lang}
            theme={theme}
            account={account}
            roleLabel={roleLabel}
            accountStatusLabel={accountStatusLabel}
            garageName={profile.garageName || account?.garageName || ''}
            canEditGarageName={isRealGarageAdmin}
            isEmailProvider={isEmailProvider}
            emailVerified={emailVerified}
            onSaveLangTheme={async ({ lang: nextLang, theme: nextTheme }) =>
              onSaveAppSettings({
                lang: nextLang,
                theme: nextTheme,
                wallpaper: themeWallpaper,
                overlay: themeOverlay,
              })
            }
            onResendVerification={onResendVerification}
            onRefreshAuthUser={onRefreshAuthUser}
            onSignOut={onSignOut}
            onToast={onToast}
            onBack={() => setSubPage(null)}
            onClose={onClose}
            billingAccount={billingAccount}
            serverNowMs={serverNowMs}
            onOpenPayment={onOpenPayment}
          />
        );
      case 'general':
        return (
          <GeneralSettingsPage
            lang={lang}
            theme={theme}
            themeWallpaper={themeWallpaper}
            themeOverlay={themeOverlay}
            onSaveAppSettings={onSaveAppSettings}
            onToast={onToast}
            onBack={() => setSubPage(null)}
          />
        );
      case 'garage':
        return (
          <GarageBillingSettingsPage
            lang={lang}
            uid={uid}
            profile={profile}
            isAdmin={isAdmin}
            needsEmailVerification={needsEmailVerification}
            onResendVerification={onResendVerification}
            onRequestAdminUnlock={onRequestAdminUnlock}
            onToast={onToast}
            onBack={() => setSubPage(null)}
          />
        );
      case 'security':
        return (
          <SecuritySettingsPage
            lang={lang}
            uid={uid}
            profile={profile}
            isAdmin={isAdmin}
            isSuperAdmin={isSuperAdmin}
            isEmailProvider={isEmailProvider}
            emailVerified={emailVerified}
            onRefreshAuthUser={onRefreshAuthUser}
            onRequestAdminUnlock={onRequestAdminUnlock}
            onSignOut={onSignOut}
            onToast={onToast}
            onBack={() => setSubPage(null)}
          />
        );
      case 'locker':
        return (
          <PaymentLockerSettingsPage
            lang={lang}
            garageId={uid}
            actorUid={actorUid || uid}
            actorEmail={actorEmail}
            isAdmin={isSuperAdmin || isRealGarageAdmin}
            config={
              paymentLocker || {
                enabled: false,
                lockType: 'pin',
                autoLockMode: 'manual',
                autoLockMinutes: 5,
                pinHash: '',
                pinSalt: '',
                pinLength: 4,
                pinResetAt: '',
                updatedByUid: '',
                updatedByEmail: '',
                updatedAt: '',
              }
            }
            isUnlocked={lockerUnlocked}
            onLockNow={() => onLockLocker?.()}
            onUnlocked={() => onUnlockLocker?.()}
            onConfigUpdated={onLockerConfigUpdated}
            onToast={onToast}
            onBack={() => setSubPage(null)}
            onClose={onClose}
          />
        );
      case 'staff':
        return (
          <StaffPermissionsSettingsPage
            lang={lang}
            uid={uid}
            actorUid={actorUid}
            actorEmail={actorEmail}
            profile={profile}
            staff={staff}
            activeRole={activeRole}
            isAdmin={isAdmin}
            isSuperAdmin={isSuperAdmin}
            isRealGarageAdmin={isRealGarageAdmin}
            garageRecord={garageRecord}
            garageMembers={garageMembers}
            memberPermsMap={memberPermsMap}
            accessSchedule={accessSchedule}
            serverNowMs={serverNowMs}
            onChangeRole={onChangeRole}
            onRequestAdminUnlock={onRequestAdminUnlock}
            onNavigate={onNavigate}
            onToast={onToast}
            onBack={() => setSubPage(null)}
          />
        );
      case 'backup':
        return (
          <BackupDataSettingsPage
            lang={lang}
            uid={uid}
            profile={profile}
            driveConnected={driveConnected}
            isAdmin={isAdmin}
            needsEmailVerification={needsEmailVerification}
            onRequestAdminUnlock={onRequestAdminUnlock}
            onNavigate={onNavigate}
            onToast={onToast}
            onBack={() => setSubPage(null)}
          />
        );
      case 'preferences':
        return (
          <AlertsPreferencesSettingsPage
            lang={lang}
            onToast={onToast}
            onBack={() => setSubPage(null)}
          />
        );
      case 'about':
        return (
          <AboutHelpSettingsPage
            lang={lang}
            garageName={profile.garageName}
            isSuperAdmin={isSuperAdmin}
            onNavigate={onNavigate}
            onOpenLegal={onOpenLegal}
            onToast={onToast}
            onBack={() => setSubPage(null)}
          />
        );
    }
  };

  const desktopActivePage: SettingsSubPage =
    activeSubPage && (canSeeAdminCards || activeSubPage === 'profile' || activeSubPage === 'general' || activeSubPage === 'about')
      ? activeSubPage
      : 'profile';

  return (
    <div className="space-y-4">
      {/* Header (hidden on mobile when inside a sub-page because sub-page has sticky Back + Close header) */}
      <div className={`${activeSubPage ? 'hidden lg:flex' : 'flex'} items-start justify-between gap-3`}>
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.settings.title}</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t.settingsHub.subtitle}
          </p>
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

      {/* Mobile: Home Card Hub OR Active Sub-Page */}
      <div className="lg:hidden">
        {!activeSubPage ? (
          <div className="space-y-2.5 pb-4">
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSubPage(card.id)}
                  className="w-full min-h-[76px] rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-800 active:bg-slate-50 dark:active:bg-slate-800/70 p-3.5 sm:p-4 flex items-center gap-3.5 text-left shadow-xs transition-colors cursor-pointer"
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${card.iconCls}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
                        {card.title}
                      </span>
                      <StatusBadge tone={card.badgeTone}>{card.badgeText}</StatusBadge>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                      {card.desc}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })}
          </div>
        ) : (
          renderSubPage(activeSubPage)
        )}
      </div>

      {/* Desktop (`lg:`): Side List + Detail Panel */}
      <div className="hidden lg:grid lg:grid-cols-[320px_minmax(0,1fr)] gap-6 items-start">
        <div className="sticky top-4 space-y-2">
          {cards.map((card) => {
            const Icon = card.icon;
            const selected = desktopActivePage === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setSubPage(card.id)}
                className={`w-full rounded-2xl border p-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  selected
                    ? 'bg-blue-50/80 dark:bg-blue-950/40 border-blue-300 dark:border-blue-800 shadow-xs'
                    : 'bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconCls}`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm font-bold truncate ${
                        selected
                          ? 'text-blue-800 dark:text-blue-200'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {card.title}
                    </span>
                    <StatusBadge tone={card.badgeTone}>{card.badgeText}</StatusBadge>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                    {card.desc}
                  </p>
                </div>
                <ChevronRight
                  className={`w-4 h-4 shrink-0 ${
                    selected ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'
                  }`}
                />
              </button>
            );
          })}
        </div>

        <div className="min-w-0 max-w-2xl">{renderSubPage(desktopActivePage)}</div>
      </div>
    </div>
  );
};
