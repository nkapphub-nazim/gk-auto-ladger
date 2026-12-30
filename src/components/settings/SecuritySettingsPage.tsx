import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  Shield,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { ConfirmationResult, MultiFactorInfo, TotpSecret } from 'firebase/auth';
import type { GarageProfile, Language } from '../../types/garage';
import { FormLegend, RequiredMark } from '../FormFieldHelpers';
import { getStrings } from '../../lib/i18n';
import { generatePinSalt, hashPin, updateGarageProfile } from '../../lib/garageStore';
import {
  auth,
  clearRecaptcha,
  confirmMobileOtp,
  finalizeSmsMfaEnrollment,
  finalizeTotpEnrollment,
  formatPhoneE164,
  getEnrolledMfaFactors,
  linkMobileOtp,
  reauthenticateWithCurrentPassword,
  reauthenticateWithGoogleAccount,
  reloadCurrentUser,
  requestPasswordReset,
  resendVerificationEmail,
  startSmsMfaEnrollment,
  unenrollMfaFactor,
  startTotpEnrollment,
  updateUserPassword,
} from '../../lib/firebase';
import { ConfirmModal } from '../ConfirmModal';
import {
  friendlyMfaError,
  friendlyPhoneError,
  inpClass,
  SettingsCard,
  SettingsSubHeader,
  StatusBadge,
  type FriendlyAuthIssue,
} from './SettingsPrimitives';
import { ENABLE_2FA, ENABLE_MOBILE_OTP_LOGIN } from '../../lib/featureFlags';

const SETTINGS_RECAPTCHA_ID = 'gk-settings-recaptcha';
const MFA_SMS_RECAPTCHA_ID = 'gk-settings-mfa-sms-recaptcha';

interface SecuritySettingsPageProps {
  lang: Language;
  uid: string;
  profile: GarageProfile;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isEmailProvider: boolean;
  emailVerified: boolean;
  onRefreshAuthUser?: () => Promise<void>;
  onRequestAdminUnlock?: () => void;
  onSignOut?: () => void;
  onToast: (msg: string) => void;
  onBack: () => void;
}

export const SecuritySettingsPage: React.FC<SecuritySettingsPageProps> = ({
  lang,
  uid,
  profile,
  isAdmin,
  isSuperAdmin,
  isEmailProvider,
  emailVerified,
  onRefreshAuthUser,
  onRequestAdminUnlock,
  onSignOut,
  onToast,
  onBack,
}) => {
  const t = getStrings(lang);
  const needsEmailVerification = isEmailProvider && !emailVerified;
  const currentUser = auth.currentUser;
  const isGoogleProvider = Boolean(
    currentUser?.providerData.some((p) => p.providerId === 'google.com')
  );

  const [refreshingEmail, setRefreshingEmail] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState<{ type: 'ok' | 'warn' | 'err'; msg: string } | null>(null);

  // Mobile OTP Link state
  const [linkedPhone, setLinkedPhone] = useState<string>(currentUser?.phoneNumber || '');
  const [linkPhoneInput, setLinkPhoneInput] = useState(profile.phone || '');
  const [linkOtpInput, setLinkOtpInput] = useState('');
  const [linkConfirm, setLinkConfirm] = useState<ConfirmationResult | null>(null);
  const [linkingPhone, setLinkingPhone] = useState(false);
  const [linkOtpError, setLinkOtpError] = useState<FriendlyAuthIssue | null>(null);
  const [linkOtpSuccess, setLinkOtpSuccess] = useState('');

  // Optional 2FA / MFA state
  const [mfaFactors, setMfaFactors] = useState<MultiFactorInfo[]>(() => getEnrolledMfaFactors());
  const [mfaTab, setMfaTab] = useState<'totp' | 'sms'>('totp');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaError, setMfaError] = useState<FriendlyAuthIssue | null>(null);
  const [mfaSuccess, setMfaSuccess] = useState('');
  const [needsReauthPrompt, setNeedsReauthPrompt] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthBusy, setReauthBusy] = useState(false);

  // TOTP enrollment state
  const [totpSecret, setTotpSecret] = useState<TotpSecret | null>(null);
  const [totpSecretKey, setTotpSecretKey] = useState('');
  const [totpQrDataUrl, setTotpQrDataUrl] = useState('');
  const [totpCode, setTotpCode] = useState('');

  // SMS 2FA enrollment state
  const [sms2faPhone, setSms2faPhone] = useState(linkedPhone || profile.phone || '');
  const [sms2faVerificationId, setSms2faVerificationId] = useState('');
  const [sms2faCode, setSms2faCode] = useState('');

  // Unenroll confirmation
  const [factorToRemove, setFactorToRemove] = useState<MultiFactorInfo | null>(null);

  // Password Change state
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const [passMsg, setPassMsg] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Admin PIN state
  const [pinInput, setPinInput] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  // Sign out confirmation
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);

  useEffect(() => {
    setLinkedPhone(auth.currentUser?.phoneNumber || '');
    setMfaFactors(getEnrolledMfaFactors());
    return () => {
      clearRecaptcha(SETTINGS_RECAPTCHA_ID);
      clearRecaptcha(MFA_SMS_RECAPTCHA_ID);
    };
  }, []);

  const providerLabel = isGoogleProvider
    ? t.settingsHub.security.providerGoogle
    : isEmailProvider
    ? t.settingsHub.security.providerEmail
    : t.settingsHub.security.providerPhone;

  const refreshMfaFactors = async () => {
    const reloaded = await reloadCurrentUser();
    setMfaFactors(getEnrolledMfaFactors(reloaded));
    setLinkedPhone(reloaded?.phoneNumber || '');
    if (onRefreshAuthUser) await onRefreshAuthUser();
  };

  const handleResendEmail = async () => {
    setResendingEmail(true);
    setEmailStatusMsg(null);
    try {
      await resendVerificationEmail();
      setEmailStatusMsg({ type: 'ok', msg: t.settingsHub.security.emailSentToast });
      onToast(t.settingsHub.security.emailSentToast);
    } catch (err) {
      const msg = (err as Error).message;
      setEmailStatusMsg({ type: 'err', msg });
      onToast(msg);
    } finally {
      setResendingEmail(false);
    }
  };

  const handleRefreshEmailStatus = async () => {
    setRefreshingEmail(true);
    setEmailStatusMsg(null);
    try {
      const u = await reloadCurrentUser();
      if (onRefreshAuthUser) await onRefreshAuthUser();
      if (u?.emailVerified) {
        setEmailStatusMsg({ type: 'ok', msg: t.settingsHub.security.emailVerifiedNow });
        onToast(t.settingsHub.security.emailVerifiedNow);
      } else {
        setEmailStatusMsg({ type: 'warn', msg: t.settingsHub.security.emailStillUnverified });
      }
    } catch (err) {
      setEmailStatusMsg({ type: 'err', msg: (err as Error).message });
    } finally {
      setRefreshingEmail(false);
    }
  };

  // Mobile OTP link handlers
  const handleSendLinkOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkOtpError(null);
    setLinkOtpSuccess('');
    const e164 = formatPhoneE164(linkPhoneInput);
    if (!e164) {
      const msg = lang === 'hi' ? 'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।' : 'Please enter a valid 10-digit mobile number.';
      setLinkOtpError({ title: msg, detail: '' });
      onToast(msg);
      return;
    }
    setLinkingPhone(true);
    try {
      const conf = await linkMobileOtp(e164, SETTINGS_RECAPTCHA_ID);
      setLinkConfirm(conf);
      setLinkOtpInput('');
      setLinkOtpSuccess(`${t.auth.otpSent} (${e164})`);
      onToast(`${t.auth.otpSent} (${e164})`);
    } catch (err) {
      clearRecaptcha(SETTINGS_RECAPTCHA_ID);
      const parsed = friendlyPhoneError(err, lang, isSuperAdmin);
      setLinkOtpError(parsed);
      onToast(parsed.title);
    } finally {
      setLinkingPhone(false);
    }
  };

  const handleVerifyLinkOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkConfirm) return;
    setLinkOtpError(null);
    setLinkOtpSuccess('');
    setLinkingPhone(true);
    try {
      const updatedUser = await confirmMobileOtp(linkConfirm, linkOtpInput);
      clearRecaptcha(SETTINGS_RECAPTCHA_ID);
      const num = updatedUser.phoneNumber || formatPhoneE164(linkPhoneInput);
      setLinkedPhone(num);
      setSms2faPhone(num);
      setLinkConfirm(null);
      setLinkOtpInput('');
      setLinkOtpSuccess(t.auth.otpVerified);
      onToast(t.auth.otpVerified);
    } catch (err) {
      const parsed = friendlyPhoneError(err, lang, isSuperAdmin);
      setLinkOtpError(parsed);
      onToast(parsed.title);
    } finally {
      setLinkingPhone(false);
    }
  };

  // Re-authentication helpers for MFA
  const handleReauthPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reauthPassword) return;
    setReauthBusy(true);
    setMfaError(null);
    try {
      await reauthenticateWithCurrentPassword(reauthPassword);
      setReauthPassword('');
      setNeedsReauthPrompt(false);
      setMfaSuccess(t.settingsHub.security.reauthSuccess);
      onToast(t.settingsHub.security.reauthSuccess);
    } catch (err) {
      setMfaError({
        title: lang === 'hi' ? 'पासवर्ड पुष्टि विफल हुई' : 'Password confirmation failed',
        detail: (err as Error).message,
      });
    } finally {
      setReauthBusy(false);
    }
  };

  const handleReauthGoogle = async () => {
    setReauthBusy(true);
    setMfaError(null);
    try {
      await reauthenticateWithGoogleAccount();
      setNeedsReauthPrompt(false);
      setMfaSuccess(t.settingsHub.security.reauthSuccess);
      onToast(t.settingsHub.security.reauthSuccess);
    } catch (err) {
      setMfaError({
        title: lang === 'hi' ? 'Google पुष्टि विफल हुई' : 'Google confirmation failed',
        detail: (err as Error).message,
      });
    } finally {
      setReauthBusy(false);
    }
  };

  // TOTP enrollment handlers
  const handleStartTotp = async () => {
    setMfaBusy(true);
    setMfaError(null);
    setMfaSuccess('');
    setTotpQrDataUrl('');
    try {
      const { secret, qrUri, secretKey } = await startTotpEnrollment(profile.garageName || 'GK Auto Ledger');
      const dataUrl = await QRCode.toDataURL(qrUri, { width: 200, margin: 2 });
      setTotpSecret(secret);
      setTotpSecretKey(secretKey);
      setTotpQrDataUrl(dataUrl);
      setTotpCode('');
    } catch (err) {
      const parsed = friendlyMfaError(err, lang, isSuperAdmin);
      setMfaError(parsed);
      if (parsed.needsReauth) setNeedsReauthPrompt(true);
      onToast(parsed.title);
    } finally {
      setMfaBusy(false);
    }
  };

  const handleConfirmTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpSecret) return;
    setMfaBusy(true);
    setMfaError(null);
    setMfaSuccess('');
    try {
      await finalizeTotpEnrollment(totpSecret, totpCode, 'Authenticator App');
      setTotpSecret(null);
      setTotpSecretKey('');
      setTotpQrDataUrl('');
      setTotpCode('');
      await refreshMfaFactors();
      setMfaSuccess(t.settingsHub.security.totpEnabledToast);
      onToast(t.settingsHub.security.totpEnabledToast);
    } catch (err) {
      const parsed = friendlyMfaError(err, lang, isSuperAdmin);
      setMfaError(parsed);
      if (parsed.needsReauth) setNeedsReauthPrompt(true);
      onToast(parsed.title);
    } finally {
      setMfaBusy(false);
    }
  };

  // SMS 2FA enrollment handlers
  const handleStartSms2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaError(null);
    setMfaSuccess('');
    const e164 = formatPhoneE164(sms2faPhone);
    if (!e164) {
      setMfaError({
        title: lang === 'hi' ? 'गलत मोबाइल नंबर' : 'Invalid mobile number',
        detail: lang === 'hi' ? 'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।' : 'Please enter a valid 10-digit mobile number.',
      });
      return;
    }
    setMfaBusy(true);
    try {
      const vid = await startSmsMfaEnrollment(e164, MFA_SMS_RECAPTCHA_ID);
      setSms2faVerificationId(vid);
      setSms2faCode('');
      setMfaSuccess(`${t.auth.otpSent} (${e164})`);
    } catch (err) {
      clearRecaptcha(MFA_SMS_RECAPTCHA_ID);
      const parsed = friendlyMfaError(err, lang, isSuperAdmin);
      setMfaError(parsed);
      if (parsed.needsReauth) setNeedsReauthPrompt(true);
      onToast(parsed.title);
    } finally {
      setMfaBusy(false);
    }
  };

  const handleConfirmSms2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sms2faVerificationId) return;
    setMfaBusy(true);
    setMfaError(null);
    setMfaSuccess('');
    try {
      await finalizeSmsMfaEnrollment(sms2faVerificationId, sms2faCode, sms2faPhone || 'SMS Phone');
      clearRecaptcha(MFA_SMS_RECAPTCHA_ID);
      setSms2faVerificationId('');
      setSms2faCode('');
      await refreshMfaFactors();
      setMfaSuccess(t.settingsHub.security.smsEnabledToast);
      onToast(t.settingsHub.security.smsEnabledToast);
    } catch (err) {
      const parsed = friendlyMfaError(err, lang, isSuperAdmin);
      setMfaError(parsed);
      if (parsed.needsReauth) setNeedsReauthPrompt(true);
      onToast(parsed.title);
    } finally {
      setMfaBusy(false);
    }
  };

  const handleConfirmRemoveFactor = async () => {
    if (!factorToRemove) return;
    const target = factorToRemove;
    setFactorToRemove(null);
    setMfaBusy(true);
    setMfaError(null);
    setMfaSuccess('');
    try {
      await unenrollMfaFactor(target);
      await refreshMfaFactors();
      setMfaSuccess(t.settingsHub.security.disabledToast);
      onToast(t.settingsHub.security.disabledToast);
    } catch (err) {
      const parsed = friendlyMfaError(err, lang, isSuperAdmin);
      setMfaError(parsed);
      if (parsed.needsReauth) setNeedsReauthPrompt(true);
      onToast(parsed.title);
    } finally {
      setMfaBusy(false);
    }
  };

  // Password Change & Reset
  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    setSavingPass(true);
    try {
      await updateUserPassword(currentPass, newPass);
      setCurrentPass('');
      setNewPass('');
      const msg = lang === 'hi' ? 'पासवर्ड सफलतापूर्वक बदल गया।' : 'Password updated successfully.';
      setPassMsg({ type: 'ok', msg });
      onToast(msg);
    } catch (err) {
      const msg = (err as Error).message;
      setPassMsg({ type: 'err', msg });
      onToast(msg);
    } finally {
      setSavingPass(false);
    }
  };

  const handleSendEmailReset = async () => {
    if (!profile.email) return;
    try {
      await requestPasswordReset(profile.email);
      onToast(t.auth.resetSent);
    } catch (err) {
      onToast((err as Error).message);
    }
  };

  // Admin 4-digit PIN
  const handleSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needsEmailVerification) {
      onToast(t.settingsHub.garage.verifyBeforeSave);
      return;
    }
    if (!isAdmin) {
      onRequestAdminUnlock?.();
      return;
    }
    const clean = pinInput.replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) {
      onToast(lang === 'hi' ? 'कृपया 4 अंकों का PIN दर्ज करें।' : 'Please enter a 4-digit PIN.');
      return;
    }
    setSavingPin(true);
    try {
      const salt = generatePinSalt();
      const hashed = await hashPin(clean, salt);
      await updateGarageProfile(uid, { adminPinHash: hashed, adminPinSalt: salt });
      setPinInput('');
      onToast(lang === 'hi' ? 'Admin PIN सुरक्षित सेट हो गया!' : 'Admin PIN saved securely!');
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setSavingPin(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      <SettingsSubHeader
        title={t.settingsHub.categories.security.title}
        subtitle={t.settingsHub.categories.security.desc}
        backLabel={t.settingsHub.backToSettings}
        onBack={onBack}
        hideBackOnDesktop
      />

      {/* 1. Account Summary */}
      <SettingsCard
        icon={Shield}
        title={t.settingsHub.security.summaryTitle}
        description={t.settingsHub.security.summaryDesc}
        badge={
          ENABLE_2FA ? (
            <StatusBadge tone={mfaFactors.length > 0 ? 'green' : 'slate'}>
              2FA: {mfaFactors.length > 0 ? t.settingsHub.badges.enabled : t.settingsHub.badges.disabled}
            </StatusBadge>
          ) : undefined
        }
      >
        <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">{t.auth.email}</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 break-all">
              {currentUser?.email || profile.email || '—'}
            </span>
          </div>
          {(ENABLE_MOBILE_OTP_LOGIN || Boolean(linkedPhone)) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">{t.auth.mobileNumber}</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {linkedPhone || (lang === 'hi' ? 'लिंक नहीं' : 'Not linked')}
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">
              {t.settingsHub.security.providerLabel}
            </span>
            <span className="font-semibold text-blue-700 dark:text-blue-400">{providerLabel}</span>
          </div>
        </div>
      </SettingsCard>

      {/* 2. Email Verification */}
      {Boolean(currentUser?.email || isEmailProvider) && (
        <SettingsCard
          icon={Mail}
          iconTone={emailVerified ? 'emerald' : 'amber'}
          title={t.settingsHub.security.emailVerifyTitle}
          description={t.settingsHub.security.emailVerifyDesc}
          badge={
            emailVerified ? (
              <StatusBadge tone="green">
                <CheckCircle2 className="w-3 h-3" /> {t.settingsHub.badges.verified}
              </StatusBadge>
            ) : (
              <StatusBadge tone="amber">{t.settingsHub.badges.notVerified}</StatusBadge>
            )
          }
        >
          {emailStatusMsg && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-medium flex items-center gap-2 ${
                emailStatusMsg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : emailStatusMsg.type === 'warn'
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                  : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
              }`}
            >
              {emailStatusMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{emailStatusMsg.msg}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {!emailVerified && isEmailProvider && (
              <button
                type="button"
                disabled={resendingEmail}
                onClick={handleResendEmail}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {resendingEmail ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Mail className="w-3.5 h-3.5" />
                )}
                {t.settingsHub.security.resendEmailBtn}
              </button>
            )}
            <button
              type="button"
              disabled={refreshingEmail}
              onClick={handleRefreshEmailStatus}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingEmail ? 'animate-spin' : ''}`} />
              {t.settingsHub.security.refreshStatusBtn}
            </button>
          </div>
        </SettingsCard>
      )}

      {/* 3. Mobile Number Verification & Linking */}
      {ENABLE_MOBILE_OTP_LOGIN && (
      <SettingsCard
        icon={Smartphone}
        iconTone={linkedPhone ? 'emerald' : 'blue'}
        title={t.settingsHub.security.mobileTitle}
        description={t.settingsHub.security.mobileDesc}
        badge={
          linkedPhone ? (
            <StatusBadge tone="green">
              <CheckCircle2 className="w-3 h-3" /> {t.settingsHub.badges.verified}
            </StatusBadge>
          ) : (
            <StatusBadge tone="slate">{lang === 'hi' ? 'लिंक नहीं' : 'Not Linked'}</StatusBadge>
          )
        }
      >
        {linkedPhone ? (
          <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-3.5 py-3 flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{t.auth.mobileLinked}:</span>
            <span className="font-mono">{linkedPhone}</span>
          </div>
        ) : (
          <div className="space-y-3">
            {linkOtpError && (
              <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-200 space-y-2">
                <div className="font-bold flex items-start gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                  <span>{linkOtpError.title}</span>
                </div>
                {linkOtpError.detail && (
                  <p className="text-[11px] leading-relaxed pl-5 text-red-700 dark:text-red-300">
                    {linkOtpError.detail}
                  </p>
                )}
                {isSuperAdmin && linkOtpError.isConsoleConfig && (
                  <div className="pl-5">
                    <a
                      href="https://console.firebase.google.com/project/gen-lang-client-0327188327/authentication/settings"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {t.settingsHub.security.openAuthConsoleBtn}
                    </a>
                  </div>
                )}
                {isSuperAdmin && linkOtpError.raw && (
                  <div className="pl-5 text-[10px] font-mono text-red-600/90 dark:text-red-400/90 break-words">
                    {linkOtpError.raw}
                  </div>
                )}
              </div>
            )}

            {linkOtpSuccess && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{linkOtpSuccess}</span>
              </div>
            )}

            {!linkConfirm ? (
              <form onSubmit={handleSendLinkOtp} className="space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    value={linkPhoneInput}
                    onChange={(e) => {
                      setLinkPhoneInput(e.target.value);
                      if (linkOtpError) setLinkOtpError(null);
                    }}
                    placeholder={t.auth.phonePlaceholder}
                    className={`${inpClass} flex-1 min-w-[180px] font-mono`}
                  />
                  <button
                    type="submit"
                    disabled={linkingPhone}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    {linkingPhone && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {linkingPhone ? t.common.loading : t.auth.linkMobileBtn}
                  </button>
                </div>
                <div id={SETTINGS_RECAPTCHA_ID} />
              </form>
            ) : (
              <form onSubmit={handleVerifyLinkOtp} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={linkOtpInput}
                  onChange={(e) => setLinkOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={t.auth.otpPlaceholder}
                  className={`${inpClass} w-36 font-mono tracking-widest text-center`}
                />
                <button
                  type="submit"
                  disabled={linkingPhone || linkOtpInput.length < 6}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {linkingPhone && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {linkingPhone ? t.common.loading : t.auth.verifyOtpBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearRecaptcha(SETTINGS_RECAPTCHA_ID);
                    setLinkConfirm(null);
                    setLinkOtpInput('');
                    setLinkOtpError(null);
                    setLinkOtpSuccess('');
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  {t.common.cancel}
                </button>
              </form>
            )}
          </div>
        )}
      </SettingsCard>
      )}

      {/* 4. Optional Two-Factor Authentication (2FA / MFA) */}
      {ENABLE_2FA && (
      <SettingsCard
        icon={ShieldCheck}
        iconTone={mfaFactors.length > 0 ? 'emerald' : 'blue'}
        title={t.settingsHub.security.twoFactorTitle}
        description={t.settingsHub.security.twoFactorDesc}
        badge={
          <StatusBadge tone={mfaFactors.length > 0 ? 'green' : 'slate'}>
            {mfaFactors.length > 0 ? t.settingsHub.badges.enabled : t.settingsHub.badges.disabled}
          </StatusBadge>
        }
      >
        <p className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 leading-relaxed">
          {t.settingsHub.security.twoFactorOptionalNote}
        </p>

        {/* Prerequisite Checklist */}
        <div className="space-y-1.5 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
          <div className="font-bold text-slate-800 dark:text-slate-200 mb-1">
            {t.settingsHub.security.prereqTitle}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-400">
              (a) {t.settingsHub.security.prereqEmail}
            </span>
            <StatusBadge tone={!needsEmailVerification ? 'green' : 'amber'}>
              {!needsEmailVerification
                ? t.settingsHub.security.prereqEmailOk
                : t.settingsHub.security.prereqEmailPending}
            </StatusBadge>
          </div>
          <div className="flex items-start justify-between gap-2 pt-1">
            <div>
              <div className="text-slate-600 dark:text-slate-400">
                (b) {t.settingsHub.security.prereqReauth}
              </div>
              <div className="text-[11px] text-slate-500">
                {t.settingsHub.security.prereqReauthDesc}
              </div>
            </div>
          </div>
        </div>

        {/* Enrolled Factors List */}
        {mfaFactors.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {t.settingsHub.security.enrolledTitle}
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {mfaFactors.map((factor) => (
                <div
                  key={factor.uid}
                  className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {factor.factorId === 'totp'
                        ? t.settingsHub.security.factorTotp
                        : t.settingsHub.security.factorPhone}
                    </div>
                    <div className="text-slate-500 font-mono truncate">
                      {factor.displayName || factor.uid.slice(0, 12)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={mfaBusy}
                    onClick={() => setFactorToRemove(factor)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.settingsHub.security.disableBtn}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Friendly Error Banner */}
        {mfaError && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-950 dark:text-amber-100 space-y-2">
            <div className="font-bold flex items-start gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>{mfaError.title}</span>
            </div>
            {mfaError.detail && (
              <p className="text-[11px] leading-relaxed pl-5 text-amber-900 dark:text-amber-200">
                {mfaError.detail}
              </p>
            )}
            {isSuperAdmin && mfaError.isConsoleConfig && (
              <div className="pl-5">
                <a
                  href="https://console.firebase.google.com/project/gen-lang-client-0327188327/authentication/settings"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {t.settingsHub.security.openAuthConsoleBtn}
                </a>
              </div>
            )}
            {isSuperAdmin && mfaError.raw && (
              <div className="pl-5 text-[10px] font-mono opacity-75 break-words">{mfaError.raw}</div>
            )}
          </div>
        )}

        {mfaSuccess && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{mfaSuccess}</span>
          </div>
        )}

        {/* Inline Re-authentication Panel when Firebase requests recent login */}
        {needsReauthPrompt && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 space-y-2.5">
            <div>
              <div className="text-xs font-bold text-blue-950 dark:text-blue-200">
                {t.settingsHub.security.reauthNowTitle}
              </div>
              <p className="text-[11px] text-blue-900/90 dark:text-blue-300/90 mt-0.5">
                {t.settingsHub.security.reauthNowDesc}
              </p>
            </div>
            {isEmailProvider && (
              <form onSubmit={handleReauthPassword} className="flex flex-wrap gap-2">
                <input
                  type="password"
                  required
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  placeholder={t.settingsHub.security.reauthPasswordPlaceholder}
                  className={`${inpClass} flex-1 min-w-[180px]`}
                />
                <button
                  type="submit"
                  disabled={reauthBusy}
                  className="min-h-[44px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {reauthBusy ? t.common.loading : t.settingsHub.security.reauthPasswordBtn}
                </button>
              </form>
            )}
            {isGoogleProvider && (
              <button
                type="button"
                disabled={reauthBusy}
                onClick={handleReauthGoogle}
                className="min-h-[44px] px-4 rounded-xl border border-blue-300 dark:border-blue-700 bg-white dark:bg-[#131A26] text-blue-800 dark:text-blue-200 text-xs font-semibold cursor-pointer"
              >
                {reauthBusy ? t.common.loading : t.settingsHub.security.reauthGoogleBtn}
              </button>
            )}
          </div>
        )}

        {/* Enrollment Method Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => {
              setMfaTab('totp');
              setMfaError(null);
            }}
            className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              mfaTab === 'totp'
                ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.settingsHub.security.totpTab}
          </button>
          <button
            type="button"
            onClick={() => {
              setMfaTab('sms');
              setMfaError(null);
            }}
            className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              mfaTab === 'sms'
                ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.settingsHub.security.smsTab}
          </button>
        </div>

        {mfaTab === 'totp' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex-1">
                {t.settingsHub.security.totpDesc}
              </p>
              <StatusBadge tone="green">{t.settingsHub.security.totpBadge}</StatusBadge>
            </div>

            {!totpSecret ? (
              <button
                type="button"
                disabled={mfaBusy || needsEmailVerification}
                onClick={handleStartTotp}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {mfaBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                {t.settingsHub.security.startTotpBtn}
              </button>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] p-4 space-y-3">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {t.settingsHub.security.scanQrTitle}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {t.settingsHub.security.scanQrDesc}
                  </p>
                </div>

                {totpQrDataUrl && (
                  <div className="flex justify-center">
                    <img
                      src={totpQrDataUrl}
                      alt="Authenticator QR Code"
                      className="w-44 h-44 rounded-xl border border-slate-200 bg-white p-2"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2">
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 break-all">
                    {totpSecretKey}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(totpSecretKey);
                      onToast(t.settingsHub.security.keyCopied);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {t.settingsHub.security.copyKeyBtn}
                  </button>
                </div>

                <form onSubmit={handleConfirmTotp} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={t.settingsHub.security.enterTotpCode}
                    className={`${inpClass} flex-1 min-w-[180px] font-mono tracking-widest text-center`}
                  />
                  <button
                    type="submit"
                    disabled={mfaBusy || totpCode.length < 6}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    {mfaBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    {t.settingsHub.security.enableTotpBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTotpSecret(null);
                      setTotpSecretKey('');
                      setTotpQrDataUrl('');
                      setTotpCode('');
                    }}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                </form>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {t.settingsHub.security.smsDesc}
            </p>
            {!sms2faVerificationId ? (
              <form onSubmit={handleStartSms2fa} className="space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    value={sms2faPhone}
                    onChange={(e) => setSms2faPhone(e.target.value)}
                    placeholder={t.auth.phonePlaceholder}
                    className={`${inpClass} flex-1 min-w-[180px] font-mono`}
                  />
                  <button
                    type="submit"
                    disabled={mfaBusy || needsEmailVerification}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    {mfaBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {t.settingsHub.security.startSms2faBtn}
                  </button>
                </div>
                <div id={MFA_SMS_RECAPTCHA_ID} />
              </form>
            ) : (
              <form onSubmit={handleConfirmSms2fa} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={sms2faCode}
                  onChange={(e) => setSms2faCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={t.auth.otpPlaceholder}
                  className={`${inpClass} w-36 font-mono tracking-widest text-center`}
                />
                <button
                  type="submit"
                  disabled={mfaBusy || sms2faCode.length < 6}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {mfaBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {t.settingsHub.security.enableSms2faBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearRecaptcha(MFA_SMS_RECAPTCHA_ID);
                    setSms2faVerificationId('');
                    setSms2faCode('');
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  {t.common.cancel}
                </button>
              </form>
            )}
          </div>
        )}
      </SettingsCard>
      )}

      {/* 5. Password Management (Email/Password Users Only) */}
      {isEmailProvider && (
        <SettingsCard
          icon={KeyRound}
          iconTone="slate"
          title={t.settingsHub.security.passwordTitle}
          description={t.settingsHub.security.passwordDesc}
        >
          <form onSubmit={handlePasswordChange} className="space-y-2.5">
            <FormLegend lang={lang} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.settings.currentPassword}<RequiredMark />
                </label>
                <input
                  type="password"
                  required
                  value={currentPass}
                  onChange={(e) => setCurrentPass(e.target.value)}
                  placeholder={t.settings.currentPassword}
                  className={inpClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.settings.newPassword}<RequiredMark />
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder={t.settings.newPassword}
                  className={inpClass}
                />
              </div>
              <button
                type="submit"
                disabled={savingPass}
                className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold px-4 cursor-pointer disabled:opacity-60"
              >
                {savingPass ? t.common.loading : t.common.save}
              </button>
            </div>
          </form>
          {passMsg && (
            <p
              className={`text-xs font-medium ${
                passMsg.type === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
              }`}
            >
              {passMsg.msg}
            </p>
          )}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.settingsHub.security.resetLinkDesc}
            </p>
            <button
              type="button"
              onClick={handleSendEmailReset}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer min-h-[36px]"
            >
              <Mail className="w-3.5 h-3.5" />
              {t.settingsHub.security.sendResetBtn}
            </button>
          </div>
        </SettingsCard>
      )}

      {/* 6. Admin 4-Digit Security PIN */}
      <SettingsCard
        icon={Lock}
        iconTone={profile.adminPinHash ? 'emerald' : 'slate'}
        title={t.settings.adminPin}
        description={t.settingsHub.security.pinDesc}
        badge={
          <StatusBadge tone={profile.adminPinHash ? 'green' : 'slate'}>
            {profile.adminPinHash ? t.settingsHub.badges.pinSet : t.settingsHub.badges.noPin}
          </StatusBadge>
        }
      >
        <form onSubmit={handleSetPin} className="flex flex-wrap gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            disabled={needsEmailVerification}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="4-digit PIN"
            className={`${inpClass} w-36 font-mono tracking-widest text-center disabled:opacity-50`}
          />
          <button
            type="submit"
            disabled={needsEmailVerification || savingPin}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {profile.adminPinHash
              ? lang === 'hi'
                ? 'PIN बदलें'
                : 'Update PIN'
              : lang === 'hi'
              ? 'PIN सेट करें'
              : 'Set PIN'}
          </button>
          {profile.adminPinHash && isAdmin && (
            <button
              type="button"
              disabled={needsEmailVerification}
              onClick={async () => {
                if (needsEmailVerification) return;
                await updateGarageProfile(uid, { adminPinHash: '', adminPinSalt: '' });
                onToast(lang === 'hi' ? 'Admin PIN हटाया गया।' : 'Admin PIN removed.');
              }}
              className="min-h-[44px] px-3.5 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {lang === 'hi' ? 'PIN हटाएं' : 'Remove PIN'}
            </button>
          )}
        </form>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          {t.settingsHub.security.pinLockoutNote}
        </p>
      </SettingsCard>

      {/* 7. Sign Out with Confirmation */}
      {onSignOut && (
        <SettingsCard
          icon={LogOut}
          iconTone="red"
          title={t.settingsHub.security.signOutTitle}
          description={t.settingsHub.security.signOutDesc}
        >
          <button
            type="button"
            onClick={() => setSignOutConfirmOpen(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 text-sm font-semibold cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            {t.auth.logout}
          </button>
        </SettingsCard>
      )}

      <ConfirmModal
        open={Boolean(factorToRemove)}
        danger
        title={t.settingsHub.security.disableConfirmTitle}
        message={t.settingsHub.security.disableConfirmMsg}
        confirmLabel={t.settingsHub.security.disableBtn}
        cancelLabel={t.common.cancel}
        onConfirm={handleConfirmRemoveFactor}
        onCancel={() => setFactorToRemove(null)}
      />

      <ConfirmModal
        open={signOutConfirmOpen}
        danger
        title={t.settingsHub.security.signOutConfirmTitle}
        message={t.settingsHub.security.signOutConfirmMsg}
        confirmLabel={t.auth.logout}
        cancelLabel={t.common.cancel}
        onConfirm={() => {
          setSignOutConfirmOpen(false);
          onSignOut?.();
        }}
        onCancel={() => setSignOutConfirmOpen(false)}
      />
    </div>
  );
};
