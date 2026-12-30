import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  UserCircle,
  UserCog,
} from 'lucide-react';
import type { AppAccount, BillingAccount, Language, ThemeMode } from '../../types/garage';
import { computeRemainingTime } from '../../lib/serverClock';
import {
  auth,
  updateAuthDisplayName,
} from '../../lib/firebase';
import { updateMyGarageName, updateMyProfileInfo } from '../../lib/accountStore';
import { isSuperAdminEmailOnly } from '../../lib/permissions';
import { ConfirmModal } from '../ConfirmModal';
import { inpClass, SettingsCard, SettingsSubHeader, SettingsToggle, StatusBadge } from './SettingsPrimitives';

interface ProfileSettingsPageProps {
  lang: Language;
  theme: ThemeMode;
  account: AppAccount | null;
  roleLabel: string;
  accountStatusLabel: string;
  garageName: string;
  canEditGarageName?: boolean;
  isEmailProvider: boolean;
  emailVerified: boolean;
  onSaveLangTheme?: (next: { lang: Language; theme: ThemeMode }) => Promise<{ ok: boolean; error?: string }>;
  onResendVerification?: () => Promise<void>;
  onRefreshAuthUser?: () => Promise<void>;
  onSignOut?: () => void;
  onToast: (msg: string) => void;
  onBack: () => void;
  onClose?: () => void;
  billingAccount?: BillingAccount | null;
  serverNowMs?: number;
  onOpenPayment?: () => void;
}

/** Compress an uploaded profile photo to a crisp 256×256 JPEG data URL (~12–35 KB) for safe per-UID storage. */
async function compressProfilePhoto(file: File): Promise<{ dataUrl: string; sizeKB: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable in this browser.');
    const minSide = Math.min(img.width, img.height);
    const sx = (img.width - minSide) / 2;
    const sy = (img.height - minSide) / 2;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
    let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    if (dataUrl.length > 160000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.58);
    }
    const approxBytes = Math.round((dataUrl.length * 3) / 4);
    return { dataUrl, sizeKB: Math.max(1, Math.round(approxBytes / 1024)) };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function formatIsoSafe(value: string | null | undefined, lang: Language): string {
  if (!value) return lang === 'hi' ? 'उपलब्ध नहीं' : 'Not available';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return lang === 'hi' ? 'उपलब्ध नहीं' : 'Not available';
  return d.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitials(name: string, email: string): string {
  const src = (name || email || 'U').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export const ProfileSettingsPage: React.FC<ProfileSettingsPageProps> = ({
  lang,
  theme,
  account,
  roleLabel,
  accountStatusLabel,
  garageName,
  canEditGarageName = false,
  isEmailProvider,
  emailVerified,
  onSaveLangTheme,
  onResendVerification,
  onRefreshAuthUser,
  onSignOut,
  onToast,
  onBack,
  onClose,
  billingAccount = null,
  serverNowMs,
  onOpenPayment,
}) => {
  const user = auth.currentUser;
  const uid = user?.uid || account?.uid || '';
  const registeredEmail = account?.email || user?.email || '';
  const registeredUsername = useMemo(() => {
    if (registeredEmail) return registeredEmail.split('@')[0];
    return account?.phone || user?.phoneNumber || '';
  }, [registeredEmail, account?.phone, user?.phoneNumber]);

  const savedDisplayName = account?.displayName || user?.displayName || '';
  const savedPhone = account?.phone || user?.phoneNumber || '';
  const savedGarageName = (garageName || '').trim();
  const savedPhoto = account?.photoDataUrl || '';
  const savedNotifyService = account?.notifyServiceReminders ?? true;
  const savedNotifyDues = account?.notifyDuesAlerts ?? true;

  const [displayName, setDisplayName] = useState(savedDisplayName);
  const [phone, setPhone] = useState(savedPhone);
  const [garageNameDraft, setGarageNameDraft] = useState(savedGarageName);
  const [photoDraft, setPhotoDraft] = useState(savedPhoto);
  const [photoSizeKB, setPhotoSizeKB] = useState(0);
  const [processingPhoto, setProcessingPhoto] = useState(false);

  const [draftLang, setDraftLang] = useState<Language>(lang);
  const [draftTheme, setDraftTheme] = useState<ThemeMode>(theme);
  const [notifyService, setNotifyService] = useState(savedNotifyService);
  const [notifyDues, setNotifyDues] = useState(savedNotifyDues);

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileStatus, setProfileStatus] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Verification / dialogs
  const [sendingVerify, setSendingVerify] = useState(false);
  const [refreshingVerify, setRefreshingVerify] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [pendingLeaveAction, setPendingLeaveAction] = useState<'back' | 'close'>('back');
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDisplayName(savedDisplayName);
  }, [savedDisplayName]);
  useEffect(() => {
    setPhone(savedPhone);
  }, [savedPhone]);
  useEffect(() => {
    setGarageNameDraft(savedGarageName);
  }, [savedGarageName]);
  useEffect(() => {
    setPhotoDraft(savedPhoto);
    setPhotoSizeKB(0);
  }, [savedPhoto]);
  useEffect(() => {
    setNotifyService(savedNotifyService);
  }, [savedNotifyService]);
  useEffect(() => {
    setNotifyDues(savedNotifyDues);
  }, [savedNotifyDues]);
  useEffect(() => {
    setDraftLang(lang);
  }, [lang]);
  useEffect(() => {
    setDraftTheme(theme);
  }, [theme]);

  const hasUnsavedChanges =
    displayName.trim() !== savedDisplayName.trim() ||
    phone.trim() !== savedPhone.trim() ||
    (canEditGarageName && garageNameDraft.trim() !== savedGarageName.trim()) ||
    photoDraft !== savedPhoto ||
    notifyService !== savedNotifyService ||
    notifyDues !== savedNotifyDues ||
    draftLang !== lang ||
    draftTheme !== theme;

  const requestLeave = (action: 'back' | 'close') => {
    if (hasUnsavedChanges) {
      setPendingLeaveAction(action);
      setConfirmLeaveOpen(true);
      return;
    }
    if (action === 'close' && onClose) onClose();
    else onBack();
  };

  const handleResetDraft = () => {
    setDisplayName(savedDisplayName);
    setPhone(savedPhone);
    setGarageNameDraft(savedGarageName);
    setPhotoDraft(savedPhoto);
    setPhotoSizeKB(0);
    setNotifyService(savedNotifyService);
    setNotifyDues(savedNotifyDues);
    setDraftLang(lang);
    setDraftTheme(theme);
    setProfileStatus(null);
  };

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileStatus(null);
    setProcessingPhoto(true);
    try {
      const { dataUrl, sizeKB } = await compressProfilePhoto(file);
      setPhotoDraft(dataUrl);
      setPhotoSizeKB(sizeKB);
      onToast(
        lang === 'hi'
          ? `प्रोफ़ाइल फ़ोटो तैयार (${sizeKB} KB)। सेव करने के लिए "बदलाव सेव करें" दबाएं।`
          : `Profile photo ready (${sizeKB} KB). Tap "Save Changes" to apply.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : lang === 'hi'
          ? 'फ़ोटो लोड नहीं हो सकी।'
          : 'Could not load image.';
      setProfileStatus({ type: 'error', msg });
      onToast(msg);
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSaveProfile = async () => {
    setProfileStatus(null);
    const trimmedName = displayName.trim();
    const trimmedGarage = garageNameDraft.trim();
    if (!trimmedName) {
      setProfileStatus({
        type: 'error',
        msg: lang === 'hi' ? 'कृपया अपना नाम दर्ज करें।' : 'Please enter your display name.',
      });
      return;
    }
    if (canEditGarageName && !trimmedGarage) {
      setProfileStatus({
        type: 'error',
        msg: lang === 'hi' ? 'कृपया गैराज का नाम दर्ज करें।' : 'Please enter your garage name.',
      });
      return;
    }
    if (!uid) {
      setProfileStatus({
        type: 'error',
        msg: lang === 'hi' ? 'उपयोगकर्ता सत्र उपलब्ध नहीं है।' : 'No active user session found.',
      });
      return;
    }

    setSavingProfile(true);
    try {
      await updateMyProfileInfo(uid, {
        displayName: trimmedName,
        phone: phone.trim(),
        photoDataUrl: photoDraft,
        notifyServiceReminders: notifyService,
        notifyDuesAlerts: notifyDues,
      });

      if (canEditGarageName && trimmedGarage !== savedGarageName) {
        await updateMyGarageName(uid, trimmedGarage);
      }

      try {
        await updateAuthDisplayName(trimmedName);
        await onRefreshAuthUser?.();
      } catch {
        // Non-fatal: Firestore account profile already saved safely
      }

      if (onSaveLangTheme && (draftLang !== lang || draftTheme !== theme)) {
        const res = await onSaveLangTheme({ lang: draftLang, theme: draftTheme });
        if (!res.ok) {
          onToast(res.error || (lang === 'hi' ? 'भाषा/थीम सेव नहीं हो सकी।' : 'Could not save language/theme.'));
        }
      }

      setPhotoSizeKB(0);
      const okMsg =
        lang === 'hi'
          ? 'आपकी प्रोफ़ाइल और प्राथमिकताएं सफलतापूर्वक सेव हो गईं।'
          : 'Your profile and preferences have been saved.';
      setProfileStatus({ type: 'success', msg: okMsg });
      onToast(okMsg);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err || '');
      const msg =
        lang === 'hi'
          ? `प्रोफ़ाइल सेव करने में समस्या आई। ${raw.includes('permission') ? 'कृपया दोबारा लॉगिन करें।' : ''}`
          : `Could not save profile changes. ${raw.includes('permission') ? 'Please sign in again.' : raw}`;
      setProfileStatus({ type: 'error', msg });
      onToast(msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleResendVerify = async () => {
    if (!onResendVerification) return;
    setSendingVerify(true);
    try {
      await onResendVerification();
      onToast(
        lang === 'hi'
          ? 'सत्यापन ईमेल भेज दिया गया है। कृपया इनबॉक्स/स्पैम जांचें।'
          : 'Verification email sent. Please check your inbox or spam folder.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send verification email.');
    } finally {
      setSendingVerify(false);
    }
  };

  const handleRefreshVerify = async () => {
    if (!onRefreshAuthUser) return;
    setRefreshingVerify(true);
    try {
      await onRefreshAuthUser();
      onToast(lang === 'hi' ? 'सत्यापन स्थिति अपडेट हो गई।' : 'Verification status refreshed.');
    } finally {
      setRefreshingVerify(false);
    }
  };

  const createdAtDisplay = formatIsoSafe(account?.createdAt || user?.metadata?.creationTime, lang);
  const lastLoginDisplay = formatIsoSafe(user?.metadata?.lastSignInTime, lang);
  const phoneLinked = Boolean(user?.phoneNumber);
  const displayGarage =
    (canEditGarageName ? garageNameDraft.trim() : garageName) ||
    (lang === 'hi' ? 'गैराज का नाम सेट नहीं है' : 'Garage name not set');
  const activeRoleTone =
    roleLabel === 'SUPER ADMIN' ? 'blue' : roleLabel === 'ADMIN' ? 'green' : 'slate';

  return (
    <div className="space-y-4 pb-8">
      <SettingsSubHeader
        title={lang === 'hi' ? 'प्रोफ़ाइल सेटिंग (Profile Setting)' : 'Profile Setting'}
        subtitle={
          lang === 'hi'
            ? 'अपनी व्यक्तिगत प्रोफ़ाइल, पासवर्ड और खाता प्राथमिकताएं प्रबंधित करें।'
            : 'Manage your personal profile, password and account preferences.'
        }
        backLabel={lang === 'hi' ? 'वापस सेटिंग्स पर' : 'Back to Settings'}
        closeLabel={lang === 'hi' ? 'बंद करें' : 'Close'}
        onBack={() => requestLeave('back')}
        onClose={onClose ? () => requestLeave('close') : undefined}
        hideBackOnDesktop
      />

      {/* Top Center Hero Profile Summary (Registered Email clearly visible here) */}
      <section className="rounded-2xl bg-gradient-to-br from-[#0B1221] via-[#0F1E3A] to-[#132C5E] text-white border border-slate-800 p-5 sm:p-6 text-center shadow-sm">
        <div className="relative mx-auto w-24 h-24 rounded-full ring-4 ring-cyan-400/30 overflow-hidden bg-gradient-to-br from-blue-600 to-cyan-500 flex items-center justify-center shadow-lg">
          {photoDraft ? (
            <img
              src={photoDraft}
              alt={displayName || 'Profile'}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-2xl font-extrabold tracking-tight text-white">
              {getInitials(displayName, registeredEmail)}
            </span>
          )}
          {processingPhoto && (
            <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-white" />
            </div>
          )}
        </div>

        <h3 className="mt-3.5 text-lg sm:text-xl font-extrabold tracking-tight text-white break-words">
          {displayName.trim() || (lang === 'hi' ? 'उपयोगकर्ता' : 'User')}
        </h3>

        <p className="mt-1 inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm text-cyan-200 font-medium break-all">
          <Mail className="w-3.5 h-3.5 shrink-0" />
          <span>{registeredEmail || (lang === 'hi' ? 'उपलब्ध नहीं' : 'Not available')}</span>
        </p>

        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white/15 border border-white/25 text-[11px] font-bold tracking-wide text-cyan-100 uppercase">
            <ShieldCheck className="w-3.5 h-3.5" />
            {roleLabel}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/35 text-[11px] font-semibold text-emerald-200">
            {accountStatusLabel}
          </span>
        </div>

        {/* Camera / Gallery / Remove photo actions */}
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={handlePickPhoto}
          className="hidden"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="user"
          onChange={handlePickPhoto}
          className="hidden"
        />

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={processingPhoto}
            onClick={() => galleryInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            <ImagePlus className="w-4 h-4" />
            {lang === 'hi' ? 'गैलरी से चुनें' : 'Gallery'}
          </button>
          <button
            type="button"
            disabled={processingPhoto}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-300/35 text-cyan-100 text-xs font-semibold cursor-pointer transition-colors"
          >
            <Camera className="w-4 h-4" />
            {lang === 'hi' ? 'कैमरा' : 'Camera'}
          </button>
          {photoDraft && (
            <button
              type="button"
              onClick={() => {
                setPhotoDraft('');
                setPhotoSizeKB(0);
              }}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-300/35 text-rose-100 text-xs font-semibold cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {lang === 'hi' ? 'हटाएं' : 'Remove'}
            </button>
          )}
        </div>
        {photoSizeKB > 0 && (
          <p className="mt-2 text-[11px] text-amber-200">
            {lang === 'hi'
              ? `नई फ़ोटो पूर्वावलोकन (${photoSizeKB} KB) — नीचे "बदलाव सेव करें" दबाएं।`
              : `New photo preview (${photoSizeKB} KB) — tap "Save Changes" below to save.`}
          </p>
        )}
      </section>

      {/* Immutable Admin ID & Subscription Status (Garage Admins) */}
      {billingAccount && (
        <SettingsCard
          icon={CreditCard}
          title={lang === 'hi' ? 'Admin ID और सब्सक्रिप्शन' : 'Admin ID & Subscription'}
          description={
            lang === 'hi'
              ? 'आपकी स्थायी Admin ID और ट्रायल / प्लान स्थिति।'
              : 'Your permanent Admin ID and trial or subscription status.'
          }
          badge={
            <StatusBadge
              tone={
                billingAccount.subscriptionStatus === 'ACTIVE_PAID'
                  ? 'green'
                  : billingAccount.subscriptionStatus === 'TRIAL_ACTIVE'
                  ? 'blue'
                  : 'amber'
              }
            >
              {billingAccount.subscriptionStatus.replace('_', ' ')}
            </StatusBadge>
          }
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                  {lang === 'hi' ? 'स्थायी Admin ID (अपरिवर्तनीय)' : 'Permanent Admin ID (Read-Only)'}
                </p>
                <p className="text-base font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {billingAccount.adminId}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(billingAccount.adminId);
                    onToast(lang === 'hi' ? 'Admin ID कॉपी हो गया' : 'Admin ID copied');
                  } catch {
                    onToast(billingAccount.adminId);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {lang === 'hi' ? 'कॉपी' : 'Copy'}
              </button>
            </div>

            {(() => {
              const isOwnerUnlimited =
                isSuperAdminEmailOnly(account?.email) ||
                (billingAccount.planName || '').toLowerCase().includes('super admin');
              const nowMs = serverNowMs || Date.now();
              const isPaid = billingAccount.subscriptionStatus === 'ACTIVE_PAID';
              const targetMs = isPaid ? billingAccount.paidEndsMs : billingAccount.trialEndsMs;
              const rem = computeRemainingTime(targetMs, nowMs);
              return (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>
                      <strong className="font-semibold">{billingAccount.planName}</strong>
                      {' · '}
                      {isOwnerUnlimited ? (
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          {lang === 'hi' ? 'Unlimited · कोई समाप्ति नहीं' : 'Unlimited · No Expiry'}
                        </span>
                      ) : lang === 'hi' ? (
                        rem.labelHi
                      ) : (
                        rem.labelEn
                      )}
                    </span>
                  </div>
                  {onOpenPayment && (
                    <button
                      type="button"
                      onClick={onOpenPayment}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer transition-colors"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      {lang === 'hi' ? 'प्लान / भुगतान QR' : 'Pay / Upgrade'}
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        </SettingsCard>
      )}

      {/* Personal Information */}
      <SettingsCard
        icon={UserCircle}
        title={lang === 'hi' ? 'व्यक्तिगत जानकारी (Personal Information)' : 'Personal Information'}
        description={
          lang === 'hi'
            ? 'आपका लॉगिन ईमेल और यूज़रनेम सुरक्षा के लिए Read-Only हैं।'
            : 'Your registered username and login email are read-only for security.'
        }
        badge={
          hasUnsavedChanges ? (
            <StatusBadge tone="amber">{lang === 'hi' ? 'असहेजे बदलाव' : 'Unsaved'}</StatusBadge>
          ) : (
            <StatusBadge tone="green">{lang === 'hi' ? 'सेव है' : 'Saved'}</StatusBadge>
          )
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {lang === 'hi' ? 'पूरा नाम / डिस्प्ले नाम' : 'Full Name / Display Name'}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={120}
              placeholder={lang === 'hi' ? 'अपना नाम दर्ज करें' : 'Enter your full name'}
              className={inpClass}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {lang === 'hi' ? 'मोबाइल नंबर' : 'Mobile Number'}
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={20}
              placeholder={lang === 'hi' ? 'उपलब्ध होने पर दर्ज करें' : 'Enter mobile number'}
              className={inpClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {canEditGarageName ? (
                <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              )}
              <span>
                {canEditGarageName
                  ? lang === 'hi'
                    ? 'गैराज का नाम (Garage Name)'
                    : 'Garage Name'
                  : lang === 'hi'
                  ? 'गैराज का नाम (Read-only)'
                  : 'Garage Name (Read-only)'}
              </span>
            </label>
            <input
              type="text"
              value={canEditGarageName ? garageNameDraft : garageName || ''}
              onChange={canEditGarageName ? (e) => setGarageNameDraft(e.target.value) : undefined}
              readOnly={!canEditGarageName}
              disabled={!canEditGarageName}
              maxLength={120}
              placeholder={lang === 'hi' ? 'अपने गैराज का नाम लिखें' : 'Enter your garage name'}
              className={
                canEditGarageName
                  ? inpClass
                  : `${inpClass} bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 cursor-not-allowed`
              }
            />
            {canEditGarageName && (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'hi'
                  ? 'सेव करने पर यह नाम डैशबोर्ड, बिल/PDF और सभी जगह तुरंत अपडेट हो जाएगा।'
                  : 'Saving updates your Garage Name on the Dashboard, bills/PDFs, and everywhere.'}
              </p>
            )}
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
              <Lock className="w-3.5 h-3.5" />
              {lang === 'hi' ? 'पंजीकृत यूज़रनेम (Read-only)' : 'Registered Username (Read-only)'}
            </label>
            <input
              type="text"
              value={registeredUsername || (lang === 'hi' ? 'उपलब्ध नहीं' : 'Not available')}
              readOnly
              disabled
              className={`${inpClass} bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 cursor-not-allowed`}
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
              <Lock className="w-3.5 h-3.5" />
              {lang === 'hi' ? 'पंजीकृत ईमेल (Read-only)' : 'Registered Email (Read-only)'}
            </label>
            <input
              type="email"
              value={registeredEmail || (lang === 'hi' ? 'उपलब्ध नहीं' : 'Not available')}
              readOnly
              disabled
              className={`${inpClass} bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 cursor-not-allowed`}
            />
          </div>
        </div>
      </SettingsCard>

      {/* Account Information (Read-only system details) */}
      <SettingsCard
        icon={UserCog}
        iconTone="slate"
        title={lang === 'hi' ? 'खाता जानकारी (Account Information)' : 'Account Information'}
        description={
          lang === 'hi'
            ? 'आपकी भूमिका, स्थिति और गैराज विवरण सिस्टम द्वारा सुरक्षित रूप से नियंत्रित होते हैं।'
            : 'Role, status, and garage assignment are strictly managed by account permissions.'
        }
        badge={<StatusBadge tone={activeRoleTone}>{roleLabel}</StatusBadge>}
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-500 dark:text-slate-400">
              {lang === 'hi' ? 'भूमिका (User Role)' : 'User Role'}
            </span>
            <span className="font-bold text-slate-900 dark:text-slate-100">{roleLabel}</span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-500 dark:text-slate-400">
              {lang === 'hi' ? 'खाता स्थिति (Status)' : 'Account Status'}
            </span>
            <StatusBadge tone="green">{accountStatusLabel}</StatusBadge>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-500 dark:text-slate-400">
              {lang === 'hi' ? 'संबंधित गैराज' : 'Garage Name'}
            </span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 text-right truncate">
              {displayGarage}
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-500 dark:text-slate-400">
              {lang === 'hi' ? 'खाता बनने की तिथि' : 'Account Created'}
            </span>
            <span className="font-mono text-xs text-slate-700 dark:text-slate-300 text-right">
              {createdAtDisplay}
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-500 dark:text-slate-400">
              {lang === 'hi' ? 'अंतिम लॉगिन' : 'Last Login'}
            </span>
            <span className="font-mono text-xs text-slate-700 dark:text-slate-300 text-right">
              {lastLoginDisplay}
            </span>
          </div>
        </div>
      </SettingsCard>

      {/* Verification Status */}
      <SettingsCard
        icon={ShieldCheck}
        iconTone="emerald"
        title={lang === 'hi' ? 'सत्यापन स्थिति (Verification Status)' : 'Verification Status'}
        description={
          lang === 'hi'
            ? 'अपने ईमेल और मोबाइल सत्यापन की स्थिति देखें। लॉगिन पासवर्ड बदलने या रीसेट करने के लिए Settings → Security में जाएं।'
            : 'Check your email and mobile verification status. To change or reset your login password, go to Settings → Security.'
        }
      >
        {/* Verification status badges */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] p-3 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'hi' ? 'ईमेल सत्यापन' : 'Email Verification'}
            </span>
            <StatusBadge tone={emailVerified ? 'green' : 'amber'}>
              {emailVerified
                ? lang === 'hi' ? 'सत्यापित' : 'Verified'
                : lang === 'hi' ? 'असत्यापित' : 'Not Verified'}
            </StatusBadge>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] p-3 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'hi' ? 'मोबाइल सत्यापन' : 'Mobile Verification'}
            </span>
            <StatusBadge tone={phoneLinked ? 'green' : 'slate'}>
              {phoneLinked
                ? lang === 'hi' ? 'लिंक है' : 'Verified'
                : lang === 'hi' ? 'उपलब्ध नहीं' : 'Not linked'}
            </StatusBadge>
          </div>
        </div>

        {isEmailProvider && !emailVerified && onResendVerification && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={sendingVerify}
              onClick={handleResendVerify}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
            >
              {sendingVerify ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
              {lang === 'hi' ? 'सत्यापन ईमेल भेजें' : 'Send Verification Email'}
            </button>
            {onRefreshAuthUser && (
              <button
                type="button"
                disabled={refreshingVerify}
                onClick={handleRefreshVerify}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
              >
                {refreshingVerify ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                {lang === 'hi' ? 'स्थिति जांचें' : 'Refresh Status'}
              </button>
            )}
          </div>
        )}
      </SettingsCard>

      {/* Personal Preferences */}
      <SettingsCard
        icon={Bell}
        iconTone="amber"
        title={lang === 'hi' ? 'व्यक्तिगत प्राथमिकताएं (Personal Preferences)' : 'Personal Preferences'}
        description={
          lang === 'hi'
            ? 'आपकी भाषा, थीम और निजी सूचना प्राथमिकताएं।'
            : 'Choose your personal language, theme, and notification preferences.'
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'hi' ? 'भाषा (Language)' : 'Language'}
            </span>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setDraftLang('hi')}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  draftLang === 'hi'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" /> हिंदी
              </button>
              <button
                type="button"
                onClick={() => setDraftLang('en')}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  draftLang === 'en'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" /> English
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'hi' ? 'थीम (Theme)' : 'Theme'}
            </span>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setDraftTheme('light')}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  draftTheme === 'light'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-3.5 h-3.5" /> {lang === 'hi' ? 'लाइट' : 'Light'}
              </button>
              <button
                type="button"
                onClick={() => setDraftTheme('dark')}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  draftTheme === 'dark'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-3.5 h-3.5" /> {lang === 'hi' ? 'डार्क' : 'Dark'}
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'hi' ? 'सर्विस रिमाइंडर सूचनाएं' : 'Service Reminder Notifications'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'hi' ? 'आने वाली सर्विस ड्यू की याद दिलाएं।' : 'Show reminders when vehicle services are due soon.'}
              </p>
            </div>
            <SettingsToggle
              checked={notifyService}
              onChange={setNotifyService}
              ariaLabel="Service reminder notifications"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'hi' ? 'बकाया भुगतान अलर्ट' : 'Dues Payment Alerts'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'hi' ? 'लंबित बकाया और उधारी का संकेत दिखाएं।' : 'Highlight pending dues alerts on your account.'}
              </p>
            </div>
            <SettingsToggle
              checked={notifyDues}
              onChange={setNotifyDues}
              ariaLabel="Dues payment alerts"
            />
          </div>
        </div>
      </SettingsCard>

      {/* Save / Cancel Action Bar */}
      <div className="rounded-2xl bg-blue-50/80 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-900/60 p-4 sm:p-5 space-y-3">
        {profileStatus && (
          <div
            className={`rounded-xl border px-3 py-2.5 text-xs font-medium flex items-center gap-2 ${
              profileStatus.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
            }`}
          >
            {profileStatus.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{profileStatus.msg}</span>
          </div>
        )}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <button
            type="button"
            disabled={savingProfile || !hasUnsavedChanges}
            onClick={handleSaveProfile}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-bold cursor-pointer shadow-xs"
          >
            {savingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {lang === 'hi' ? 'बदलाव सेव करें (Save Changes)' : 'Save Changes'}
          </button>
          <button
            type="button"
            disabled={savingProfile || !hasUnsavedChanges}
            onClick={handleResetDraft}
            className="sm:w-auto inline-flex items-center justify-center min-h-[46px] px-5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] disabled:opacity-50 text-slate-700 dark:text-slate-300 text-sm font-semibold cursor-pointer"
          >
            {lang === 'hi' ? 'रद्द करें (Cancel)' : 'Cancel'}
          </button>
        </div>
      </div>

      {/* Logout Button */}
      {onSignOut && (
        <button
          type="button"
          onClick={() => setConfirmLogoutOpen(true)}
          className="w-full min-h-[46px] rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 text-red-700 dark:text-red-300 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          {lang === 'hi' ? 'लॉगआउट करें (Logout)' : 'Logout'}
        </button>
      )}

      <ConfirmModal
        open={confirmLeaveOpen}
        title={lang === 'hi' ? 'असहेजे बदलाव छोड़ें?' : 'Discard unsaved changes?'}
        message={
          lang === 'hi'
            ? 'आपकी प्रोफ़ाइल में कुछ बदलाव सेव नहीं किए गए हैं। क्या आप वाकई उन्हें छोड़ना चाहते हैं?'
            : 'You have unsaved changes in your profile. Are you sure you want to leave without saving?'
        }
        confirmLabel={lang === 'hi' ? 'छोड़ दें' : 'Discard'}
        cancelLabel={lang === 'hi' ? 'यहीं रुकें' : 'Stay'}
        danger
        onConfirm={() => {
          setConfirmLeaveOpen(false);
          if (pendingLeaveAction === 'close' && onClose) onClose();
          else onBack();
        }}
        onCancel={() => setConfirmLeaveOpen(false)}
      />

      <ConfirmModal
        open={confirmLogoutOpen}
        title={lang === 'hi' ? 'लॉग आउट करें?' : 'Sign Out?'}
        message={
          lang === 'hi'
            ? 'क्या आप वाकई GK Auto Ledger से लॉग आउट करना चाहते हैं? आपका क्लाउड डेटा सुरक्षित रहेगा।'
            : 'Are you sure you want to sign out of GK Auto Ledger? Your cloud data remains safe.'
        }
        confirmLabel={lang === 'hi' ? 'लॉगआउट' : 'Logout'}
        cancelLabel={lang === 'hi' ? 'रद्द करें' : 'Cancel'}
        danger
        onConfirm={() => {
          setConfirmLogoutOpen(false);
          onSignOut?.();
        }}
        onCancel={() => setConfirmLogoutOpen(false)}
      />
    </div>
  );
};
