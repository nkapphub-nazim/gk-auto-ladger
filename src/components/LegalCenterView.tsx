import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Database,
  FileText,
  Globe,
  HardDriveDownload,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
} from 'lucide-react';
import type { ConfirmationResult } from 'firebase/auth';
import type {
  AccountDeletionRequest,
  AccountRole,
  DeletionRequestScope,
  Language,
  LegalSectionTab,
  NavTab,
  PlatformConfig,
  ThemeMode,
} from '../types/garage';
import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_JURISDICTION,
  buildPublicLegalUrl,
  getDataSafetyHighlights,
  getDataSafetyRows,
  getLegalTabParam,
  getPrivacyPolicySections,
  getTermsSections,
} from '../lib/legalData';
import {
  cancelDeletionRequest,
  formatDeletionCountdown,
  submitVerifiedDeletionRequest,
  subscribeMyDeletionRequests,
} from '../lib/deletionRequests';
import {
  auth,
  clearRecaptcha,
  confirmMobileOtp,
  formatPhoneE164,
  hasPasswordProvider,
  linkMobileOtp,
  reauthenticateWithEmailPassword,
  reauthenticateWithGoogleAccount,
  reloadCurrentUser,
  resendVerificationEmail,
} from '../lib/firebase';
import { ENABLE_MOBILE_OTP_LOGIN } from '../lib/featureFlags';
import { ConfirmModal } from './ConfirmModal';

interface LegalCenterViewProps {
  lang: Language;
  initialTab?: LegalSectionTab;
  standalone?: boolean;
  theme?: ThemeMode;
  onToggleLang?: () => void;
  onToggleTheme?: () => void;
  onCloseStandalone?: () => void;
  onBack?: () => void;
  backLabel?: string;
  onNavigate?: (tab: NavTab) => void;
  onToast?: (msg: string) => void;
  platformConfig?: PlatformConfig;
  // Authenticated user info (optional — omitted on public unauthenticated pages)
  authUser?: {
    uid: string;
    email: string;
    displayName: string;
    garageId: string;
    garageName: string;
    role: AccountRole;
    isSuperAdmin?: boolean;
  } | null;
}

const DELETION_REASONS = [
  { id: 'no_longer_needed', hi: 'अब ऐप की आवश्यकता नहीं है', en: 'I no longer need the app' },
  { id: 'business_closed', hi: 'वर्कशॉप / बिज़नेस बंद हो गया है', en: 'Workshop / business is closed' },
  { id: 'switching_software', hi: 'दूसरा सॉफ्टवेयर उपयोग कर रहा हूँ', en: 'Switching to another software' },
  { id: 'privacy_concern', hi: 'डेटा / प्राइवेसी कारण', en: 'Privacy or data concern' },
  { id: 'other', hi: 'अन्य कारण', en: 'Other reason' },
];

export const LegalCenterView: React.FC<LegalCenterViewProps> = ({
  lang,
  initialTab = 'privacy',
  standalone = false,
  theme = 'light',
  onToggleLang,
  onToggleTheme,
  onCloseStandalone,
  onBack,
  backLabel,
  onNavigate,
  onToast,
  platformConfig,
  authUser = null,
}) => {
  const hi = lang === 'hi';
  const isSuperAdminUser = Boolean(authUser?.isSuperAdmin);
  const effectiveSupportEmail = (platformConfig?.supportEmail || LEGAL_CONTACT_EMAIL).trim();
  const effectiveSupportPhone = (platformConfig?.supportPhone || '').trim();
  const [activeTab, setActiveTab] = useState<LegalSectionTab>(
    isSuperAdminUser && initialTab === 'deleteAccount' ? 'privacy' : initialTab
  );
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Account deletion request form & verification state
  const [myRequests, setMyRequests] = useState<AccountDeletionRequest[]>([]);
  const [reason, setReason] = useState(DELETION_REASONS[0].id);
  const [notes, setNotes] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);

  // Step 1: Real Firebase Email Verification
  const [emailVerifiedState, setEmailVerifiedState] = useState<boolean>(
    () => Boolean(auth.currentUser?.emailVerified)
  );
  const [emailBusy, setEmailBusy] = useState(false);

  // Step 2: Fresh Re-Authentication (Password or Google)
  const [reauthDone, setReauthDone] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthBusy, setReauthBusy] = useState(false);

  // Step 3: Optional Mobile OTP Verification
  const [otpPhone, setOtpPhone] = useState<string>(() => auth.currentUser?.phoneNumber || '');
  const [otpCode, setOtpCode] = useState('');
  const [otpConfirmObj, setOtpConfirmObj] = useState<ConfirmationResult | null>(null);
  const [otpVerified, setOtpVerified] = useState<boolean>(
    () => Boolean(auth.currentUser?.phoneNumber)
  );
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpNote, setOtpNote] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const RECAPTCHA_ID = 'del-account-recaptcha';

  useEffect(() => {
    setActiveTab(isSuperAdminUser && initialTab === 'deleteAccount' ? 'privacy' : initialTab);
  }, [initialTab, isSuperAdminUser]);

  useEffect(() => {
    if (standalone && typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('legal', getLegalTabParam(activeTab));
        window.history.replaceState(window.history.state, '', url.toString());
      } catch {
        // Ignore history API errors
      }
    }
  }, [standalone, activeTab]);

  useEffect(() => {
    if (!authUser?.uid) {
      setMyRequests([]);
      return;
    }
    setEmailVerifiedState(Boolean(auth.currentUser?.emailVerified));
    if (auth.currentUser?.phoneNumber) {
      setOtpPhone(auth.currentUser.phoneNumber);
      setOtpVerified(true);
    }
    return subscribeMyDeletionRequests(authUser.uid, setMyRequests);
  }, [authUser?.uid]);

  useEffect(() => {
    return () => {
      clearRecaptcha(RECAPTCHA_ID);
    };
  }, []);

  const privacySections = getPrivacyPolicySections(lang);
  const termsSections = getTermsSections(lang);
  const dataSafetyHighlights = getDataSafetyHighlights(lang);
  const dataSafetyRows = getDataSafetyRows(lang);

  const openPendingRequest = myRequests.find(
    (r) =>
      (r.status === 'pending' || r.status === 'scheduled' || r.status === 'in_review') &&
      !r.dataPurged
  );

  const usesPassword = hasPasswordProvider(auth.currentUser);
  const step1Verified = ENABLE_MOBILE_OTP_LOGIN
    ? emailVerifiedState || otpVerified
    : emailVerifiedState;
  const canSubmitDeletion = step1Verified && reauthDone && confirmed;

  const handleCopyPublicUrl = async () => {
    const url = buildPublicLegalUrl(activeTab);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      onToast?.(hi ? 'पब्लिक लिंक कॉपी हो गया!' : 'Public URL copied!');
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onToast?.(url);
    }
  };

  const handleSendVerifyEmail = async () => {
    setFormMsg(null);
    setEmailBusy(true);
    try {
      await resendVerificationEmail();
      setFormMsg({
        type: 'ok',
        text: hi
          ? `सत्यापन लिंक ${auth.currentUser?.email || authUser?.email} पर भेज दिया गया है। मेल बॉक्स (व Spam) चेक करके लिंक दबाएं, फिर "स्थिति जांचें" पर क्लिक करें।`
          : `Verification email sent to ${auth.currentUser?.email || authUser?.email}. Click the link in your inbox (or spam), then click "Check Status".`,
      });
    } catch (err) {
      setFormMsg({
        type: 'err',
        text:
          (err as Error)?.message ||
          (hi ? 'सत्यापन ईमेल भेजा नहीं जा सका।' : 'Could not send verification email.'),
      });
    } finally {
      setEmailBusy(false);
    }
  };

  const handleCheckEmailVerified = async () => {
    setFormMsg(null);
    setEmailBusy(true);
    try {
      const refreshed = await reloadCurrentUser();
      await refreshed?.getIdToken(true);
      const isOk = Boolean(refreshed?.emailVerified);
      setEmailVerifiedState(isOk);
      setFormMsg({
        type: isOk ? 'ok' : 'err',
        text: isOk
          ? hi
            ? 'ईमेल सफलतापूर्वक सत्यापित हो गया है!'
            : 'Email verified successfully!'
          : hi
          ? 'अभी ईमेल सत्यापित नहीं हुआ है। कृपया ईमेल में आए लिंक पर क्लिक करके दोबारा जांचें।'
          : 'Email is not verified yet. Please click the link in your email and check again.',
      });
    } catch (err) {
      setFormMsg({
        type: 'err',
        text:
          (err as Error)?.message ||
          (hi ? 'स्थिति जांचने में त्रुटि आई।' : 'Could not refresh verification status.'),
      });
    } finally {
      setEmailBusy(false);
    }
  };

  const handleReauth = async () => {
    setFormMsg(null);
    setReauthBusy(true);
    try {
      if (usesPassword) {
        if (!reauthPassword.trim()) {
          throw new Error(
            hi ? 'कृपया अपना वर्तमान पासवर्ड दर्ज करें।' : 'Please enter your current password.'
          );
        }
        await reauthenticateWithEmailPassword(reauthPassword);
      } else {
        await reauthenticateWithGoogleAccount();
      }
      await auth.currentUser?.getIdToken(true);
      setReauthDone(true);
      setReauthPassword('');
      setFormMsg({
        type: 'ok',
        text: hi
          ? 'पहचान की पुनः पुष्टि (Re-Auth) सफल रही!'
          : 'Identity re-authentication confirmed!',
      });
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const text =
        code === 'auth/wrong-password' || code === 'auth/invalid-credential'
          ? hi
            ? 'पासवर्ड गलत है। कृपया सही पासवर्ड डालें।'
            : 'Incorrect password. Please try again.'
          : code === 'auth/popup-closed-by-user'
          ? hi
            ? 'Google सत्यापन पॉपअप बंद हो गया।'
            : 'Google verification popup was closed.'
          : (err as Error)?.message ||
            (hi ? 'पहचान पुष्टि असफल रही।' : 'Re-authentication failed.');
      setFormMsg({ type: 'err', text });
    } finally {
      setReauthBusy(false);
    }
  };

  const handleSendMobileOtp = async () => {
    setOtpNote(null);
    const e164 = formatPhoneE164(otpPhone);
    if (!e164) {
      setOtpNote({
        type: 'err',
        text: hi
          ? 'कृपया सही 10 अंकों का मोबाइल नंबर (या +91 के साथ) दर्ज करें।'
          : 'Please enter a valid 10-digit mobile number (or with +country code).',
      });
      return;
    }
    setOtpBusy(true);
    try {
      const confirmation = await linkMobileOtp(e164, RECAPTCHA_ID);
      setOtpConfirmObj(confirmation);
      setOtpNote({
        type: 'ok',
        text: hi
          ? `OTP ${e164} पर भेज दिया गया है। 6 अंकों का कोड दर्ज करें।`
          : `OTP sent to ${e164}. Enter the 6-digit code below.`,
      });
    } catch (err) {
      clearRecaptcha(RECAPTCHA_ID);
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/provider-already-linked') {
        setOtpVerified(true);
        setOtpNote({
          type: 'ok',
          text: hi
            ? 'यह मोबाइल नंबर पहले से सत्यापित व लिंक है।'
            : 'Mobile number is already linked & verified.',
        });
      } else if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/billing-not-enabled' ||
        code === 'auth/quota-exceeded'
      ) {
        setOtpNote({
          type: 'warn',
          text: hi
            ? 'Firebase Console पर SMS OTP सेवा अभी चालू नहीं है। कृपया चरण 1 में ईमेल सत्यापन (Option A) पूरा करें।'
            : 'SMS OTP is not enabled on Firebase Console right now. Please complete Email Verification (Option A) in Step 1.',
        });
      } else {
        setOtpNote({
          type: 'err',
          text:
            (err as Error)?.message ||
            (hi ? 'OTP भेजा नहीं जा सका।' : 'Could not send OTP.'),
        });
      }
    } finally {
      setOtpBusy(false);
    }
  };

  const handleConfirmMobileOtp = async () => {
    if (!otpConfirmObj) return;
    setOtpNote(null);
    setOtpBusy(true);
    try {
      const updatedUser = await confirmMobileOtp(otpConfirmObj, otpCode);
      await updatedUser.getIdToken(true);
      setOtpVerified(true);
      setOtpPhone(updatedUser.phoneNumber || formatPhoneE164(otpPhone));
      setOtpCode('');
      setOtpConfirmObj(null);
      clearRecaptcha(RECAPTCHA_ID);
      setOtpNote({
        type: 'ok',
        text: hi
          ? 'मोबाइल नंबर OTP द्वारा सफलतापूर्वक सत्यापित!'
          : 'Mobile number verified via OTP!',
      });
    } catch (err) {
      setOtpNote({
        type: 'err',
        text:
          (err as Error)?.message ||
          (hi ? 'गलत OTP कोड। पुनः प्रयास करें।' : 'Invalid OTP code. Please try again.'),
      });
    } finally {
      setOtpBusy(false);
    }
  };

  const handleSubmitDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) return;
    setFormMsg(null);

    if (ENABLE_MOBILE_OTP_LOGIN ? !emailVerifiedState && !otpVerified : !emailVerifiedState) {
      setFormMsg({
        type: 'err',
        text: ENABLE_MOBILE_OTP_LOGIN
          ? hi
            ? 'पहले चरण 1 में ईमेल या मोबाइल OTP में से किसी एक से सत्यापन पूरा करें।'
            : 'Please complete Step 1 by verifying either Email or Mobile OTP first.'
          : hi
          ? 'पहले चरण 1 में ईमेल सत्यापन पूरा करें।'
          : 'Please complete Step 1 (Email Verification) first.',
      });
      return;
    }
    if (!reauthDone) {
      setFormMsg({
        type: 'err',
        text: hi
          ? 'पहले चरण 2 में पासवर्ड या Google से अंतिम पुष्टि करें।'
          : 'Please complete Step 2 (Password / Google Confirmation) first.',
      });
      return;
    }
    if (!confirmed) {
      setFormMsg({
        type: 'err',
        text: hi
          ? 'कृपया आगे बढ़ने से पहले पुष्टि बॉक्स पर टिक करें।'
          : 'Please tick the confirmation checkbox before submitting.',
      });
      return;
    }

    const scope: DeletionRequestScope =
      authUser.role === 'admin' ? 'garage_and_account' : 'user_account_only';
    const reasonLabel =
      DELETION_REASONS.find((r) => r.id === reason)?.en || 'Requested by user';

    setSubmitting(true);
    try {
      await auth.currentUser?.getIdToken(true);
      const liveEmailVerified = Boolean(auth.currentUser?.emailVerified);
      const livePhoneVerified = ENABLE_MOBILE_OTP_LOGIN
        ? Boolean(auth.currentUser?.phoneNumber)
        : false;
      if (ENABLE_MOBILE_OTP_LOGIN ? !liveEmailVerified && !livePhoneVerified : !liveEmailVerified) {
        setFormMsg({
          type: 'err',
          text: ENABLE_MOBILE_OTP_LOGIN
            ? hi
              ? 'सत्यापन टोकन अभी अपडेट नहीं हुआ। कृपया ईमेल या OTP की स्थिति दोबारा जांचें।'
              : 'Verification status is not synced yet. Please re-check your Email or Mobile OTP verification.'
            : hi
            ? 'ईमेल सत्यापन टोकन अभी अपडेट नहीं हुआ। कृपया "स्थिति जांचें" पर दोबारा क्लिक करें।'
            : 'Email verification status is not synced yet. Please click "Check Status" again.',
        });
        return;
      }
      await submitVerifiedDeletionRequest({
        uid: authUser.uid,
        email: authUser.email,
        displayName: authUser.displayName,
        garageId: authUser.garageId,
        garageName: authUser.garageName,
        role: authUser.role,
        scope,
        reason: reasonLabel,
        notes,
        emailVerified: liveEmailVerified,
        phoneOtpVerified: livePhoneVerified,
        verifiedPhone: livePhoneVerified
          ? auth.currentUser?.phoneNumber || formatPhoneE164(otpPhone)
          : '',
      });
      setNotes('');
      setConfirmed(false);
      setReauthDone(false);
      const okMsg = hi
        ? 'आपका डिलीशन अनुरोध सत्यापित होकर दर्ज हो गया है। 7 दिन की सुरक्षा अवधि शुरू हो गई है।'
        : 'Your verified deletion request is scheduled. The 7-day cooling-off lock has started.';
      setFormMsg({ type: 'ok', text: okMsg });
      onToast?.(okMsg);
    } catch (err) {
      setFormMsg({
        type: 'err',
        text:
          (err as Error)?.message ||
          (hi ? 'अनुरोध सबमिट नहीं हो सका। कृपया पुनः प्रयास करें।' : 'Could not submit request. Please try again.'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTargetId) return;
    const id = cancelTargetId;
    setCancelTargetId(null);
    try {
      await cancelDeletionRequest(id);
      const msg = hi ? 'डिलीशन अनुरोध रद्द कर दिया गया।' : 'Deletion request cancelled.';
      setFormMsg({ type: 'ok', text: msg });
      onToast?.(msg);
    } catch {
      setFormMsg({
        type: 'err',
        text: hi ? 'अनुरोध रद्द नहीं हो सका।' : 'Could not cancel request.',
      });
    }
  };

  const tabs: { id: LegalSectionTab; label: string; short: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'privacy', label: hi ? 'गोपनीयता नीति' : 'Privacy Policy', short: hi ? 'Privacy' : 'Privacy', icon: ShieldCheck },
    { id: 'terms', label: hi ? 'नियम व शर्तें' : 'Terms & Conditions', short: hi ? 'T&C' : 'Terms', icon: FileText },
    { id: 'dataSafety', label: hi ? 'डेटा सेफ्टी' : 'Data Safety', short: hi ? 'Safety' : 'Safety', icon: Database },
    ...(!isSuperAdminUser
      ? [{ id: 'deleteAccount' as LegalSectionTab, label: hi ? 'अकाउंट डिलीट' : 'Delete Account', short: hi ? 'Delete' : 'Delete', icon: Trash2 }]
      : []),
  ];

  const statusLabel = (st: AccountDeletionRequest['status']) => {
    switch (st) {
      case 'pending':
        return hi ? 'लंबित (Pending)' : 'Pending';
      case 'scheduled':
        return hi ? '7-दिन प्रतीक्षा (Scheduled)' : 'Scheduled (7d Hold)';
      case 'in_review':
        return hi ? 'सत्यापन जारी (In Review)' : 'In Review';
      case 'completed':
        return hi ? 'पूर्ण (Completed)' : 'Completed';
      case 'rejected':
        return hi ? 'अस्वीकृत (Rejected)' : 'Rejected';
      case 'cancelled':
        return hi ? 'रद्द (Cancelled)' : 'Cancelled';
    }
  };

  const mailtoDeleteHref = `mailto:${effectiveSupportEmail}?subject=${encodeURIComponent(
    'Account Deletion Request - GK Auto Ledger'
  )}&body=${encodeURIComponent(
    `Hello GK Auto Ledger,\n\nI would like to request permanent deletion of my account and associated data.\n\nRegistered Email: ${
      authUser?.email || ''
    }\nGarage Name: ${authUser?.garageName || ''}\nReason: \n\nPlease verify my identity via email and process this request.`
  )}`;

  const resolvedBackLabel =
    backLabel || (hi ? 'लॉगिन पर लौटें' : 'Back to Login');

  const innerContent = (
    <div className="space-y-4 pb-8 max-w-4xl mx-auto">
      {!standalone && onBack && (
        <div className="flex items-center">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>{backLabel || (hi ? 'वापस जाएं' : 'Back')}</span>
          </button>
        </div>
      )}

      {/* Banner Header */}
      <div className="rounded-2xl bg-[#0B1221] text-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt="GK Auto Ledger"
            className="w-12 h-12 rounded-xl object-contain bg-white/5 shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight">
              {hi ? 'GK Auto Ledger — नीतियाँ एवं सुरक्षा' : 'GK Auto Ledger — Legal & Safety Center'}
            </h1>
            <p className="text-xs text-slate-300 mt-0.5">
              {hi
                ? `प्रभावी तिथि: ${LEGAL_EFFECTIVE_DATE.hi} · न्यायक्षेत्र: ${LEGAL_JURISDICTION.hi}`
                : `Effective: ${LEGAL_EFFECTIVE_DATE.en} · Jurisdiction: ${LEGAL_JURISDICTION.en}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopyPublicUrl}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white cursor-pointer shrink-0 transition-colors"
        >
          {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedUrl ? (hi ? 'कॉपी हुआ' : 'Copied') : hi ? 'पब्लिक लिंक कॉपी' : 'Copy Public URL'}</span>
        </button>
      </div>

      {/* Section Tabs */}
      <div className={`grid grid-cols-2 ${isSuperAdminUser ? 'sm:grid-cols-3' : 'sm:grid-cols-4'} gap-2`}>
        {tabs.map((tabItem) => {
          const Icon = tabItem.icon;
          const active = activeTab === tabItem.id;
          const isDanger = tabItem.id === 'deleteAccount';
          return (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setActiveTab(tabItem.id)}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                active
                  ? isDanger
                    ? 'bg-red-600 border-red-600 text-white shadow-xs'
                    : 'bg-blue-700 border-blue-700 text-white shadow-xs'
                  : 'bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{tabItem.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PRIVACY POLICY */}
      {activeTab === 'privacy' && (
        <div className="space-y-3.5">
          <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                {hi ? 'गोपनीयता नीति (Privacy Policy)' : 'Privacy Policy'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {hi
                  ? `प्रभावी तिथि: ${LEGAL_EFFECTIVE_DATE.hi} · संपर्क: ${LEGAL_CONTACT_EMAIL}`
                  : `Effective Date: ${LEGAL_EFFECTIVE_DATE.en} · Contact: ${LEGAL_CONTACT_EMAIL}`}
              </p>
            </div>

            <div className="space-y-5">
              {privacySections.map((sec) => (
                <section key={sec.id} className="space-y-2">
                  <h3 className="text-sm font-bold text-blue-800 dark:text-blue-400">{sec.heading}</h3>
                  {sec.intro && (
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {sec.intro}
                    </p>
                  )}
                  {sec.bullets && (
                    <ul className="space-y-1.5 pl-4 list-disc text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {sec.bullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}
                  {sec.note && (
                    <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {sec.note}
                    </div>
                  )}
                </section>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TERMS & CONDITIONS */}
      {activeTab === 'terms' && (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              {hi ? 'नियम एवं शर्तें (Terms & Conditions)' : 'Terms & Conditions'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {hi
                ? `प्रभावी तिथि: ${LEGAL_EFFECTIVE_DATE.hi} · न्यायक्षेत्र: ${LEGAL_JURISDICTION.hi}`
                : `Effective Date: ${LEGAL_EFFECTIVE_DATE.en} · Jurisdiction: ${LEGAL_JURISDICTION.en}`}
            </p>
          </div>

          <div className="space-y-5">
            {termsSections.map((sec) => (
              <section key={sec.id} className="space-y-2">
                <h3 className="text-sm font-bold text-blue-800 dark:text-blue-400">{sec.heading}</h3>
                {sec.intro && (
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {sec.intro}
                  </p>
                )}
                {sec.bullets && (
                  <ul className="space-y-1.5 pl-4 list-disc text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {sec.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: DATA SAFETY SUMMARY (GOOGLE PLAY CONSOLE ALIGNED) */}
      {activeTab === 'dataSafety' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {dataSafetyHighlights.map((h) => (
              <div
                key={h.title}
                className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 flex items-start gap-3"
              >
                <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                    {h.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {h.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {hi ? 'डेटा सुरक्षा विवरण (Data Safety Summary)' : 'Data Safety Form Summary'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {hi
                  ? 'Google Play Store Data Safety घोषणा के अनुरूप डेटा संग्रह व उपयोग विवरण।'
                  : 'Aligned with Google Play Console Data Safety disclosure categories.'}
              </p>
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-3 px-4">{hi ? 'श्रेणी' : 'Category'}</th>
                    <th className="py-3 px-4">{hi ? 'डेटा प्रकार' : 'Data Types'}</th>
                    <th className="py-3 px-4">{hi ? 'एकत्रित' : 'Collected'}</th>
                    <th className="py-3 px-4">{hi ? 'साझा' : 'Shared'}</th>
                    <th className="py-3 px-4">{hi ? 'उद्देश्य' : 'Purpose'}</th>
                    <th className="py-3 px-4">{hi ? 'स्टोरेज' : 'Storage'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-700 dark:text-slate-300">
                  {dataSafetyRows.map((row) => (
                    <tr key={row.category}>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100 align-top">
                        {row.category}
                      </td>
                      <td className="py-3 px-4 align-top">{row.dataTypes}</td>
                      <td className="py-3 px-4 align-top whitespace-nowrap">{row.collected}</td>
                      <td className="py-3 px-4 align-top text-emerald-700 dark:text-emerald-400 font-semibold">
                        {row.shared}
                      </td>
                      <td className="py-3 px-4 align-top">{row.purpose}</td>
                      <td className="py-3 px-4 align-top text-slate-500 dark:text-slate-400">{row.storage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {dataSafetyRows.map((row) => (
                <div key={row.category} className="p-4 space-y-1.5 text-xs">
                  <div className="font-bold text-slate-900 dark:text-slate-100">{row.category}</div>
                  <div className="text-slate-700 dark:text-slate-300">{row.dataTypes}</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
                    <span>
                      <strong>{hi ? 'एकत्रित:' : 'Collected:'}</strong> {row.collected}
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {hi ? 'साझा:' : 'Shared:'} {row.shared}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    <strong>{hi ? 'उद्देश्य:' : 'Purpose:'}</strong> {row.purpose}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    <strong>{hi ? 'स्टोरेज:' : 'Storage:'}</strong> {row.storage}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 p-4 text-xs text-blue-900 dark:text-blue-200 space-y-1.5">
            <div className="font-bold">
              {hi ? 'Play Console पब्लिक लिंक्स (सीधे कॉपी करके उपयोग करें):' : 'Public URLs for Google Play Console:'}
            </div>
            <div className="space-y-1 font-mono text-[11px] break-all">
              <div>Privacy Policy: {buildPublicLegalUrl('privacy')}</div>
              <div>Terms &amp; Conditions: {buildPublicLegalUrl('terms')}</div>
              <div>Data Safety: {buildPublicLegalUrl('dataSafety')}</div>
              <div>Delete Account URL: {buildPublicLegalUrl('deleteAccount')}</div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ACCOUNT DELETION (Hidden for Super Admin / App Owner) */}
      {activeTab === 'deleteAccount' && !isSuperAdminUser && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  {hi ? 'अकाउंट और डेटा डिलीट करने का अनुरोध' : 'Account & Data Deletion Request'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {hi
                    ? 'आप अपना GK Auto Ledger खाता और उससे जुड़ा वर्कशॉप डेटा स्थायी रूप से हटाने का अनुरोध कर सकते हैं।'
                    : 'You can request permanent deletion of your GK Auto Ledger account and associated workshop data.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-red-50/60 dark:bg-red-950/25 border border-red-200 dark:border-red-900/60 p-3.5 space-y-1.5">
                <div className="font-bold text-red-900 dark:text-red-200">
                  {hi ? 'क्या स्थायी रूप से हटेगा (Deleted)' : 'What Will Be Deleted'}
                </div>
                <ul className="list-disc pl-4 space-y-1 text-red-800/90 dark:text-red-300/90">
                  <li>{hi ? 'आपका लॉगिन अकाउंट और प्रोफ़ाइल' : 'Your login account & profile'}</li>
                  <li>
                    {hi
                      ? 'Admin अनुरोध होने पर: गैराज की सभी एंट्री, बिल, ग्राहक/डीलर, पेमेंट, पार्ट्स, रिमाइंडर व स्टाफ अनुमतियाँ'
                      : 'For Admin accounts: all garage entries, bills, customers/dealers, payments, parts, reminders & staff permissions'}
                  </li>
                  <li>
                    {hi
                      ? 'Staff अनुरोध होने पर: केवल उस स्टाफ का खाता और लिंक एक्सेस'
                      : 'For Staff accounts: only that staff account and garage link'}
                  </li>
                </ul>
              </div>
              <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/60 p-3.5 space-y-1.5">
                <div className="font-bold text-amber-900 dark:text-amber-200">
                  {hi ? 'सीमित समय के लिए सुरक्षित रिकॉर्ड (Legal/Audit)' : 'Retained Briefly for Legal / Audit'}
                </div>
                <ul className="list-disc pl-4 space-y-1 text-amber-900/90 dark:text-amber-200/90">
                  <li>
                    {hi
                      ? 'सब्सक्रिप्शन भुगतान रसीद व धोखाधड़ी-रोकथाम ऑडिट लॉग (कानूनी/कर नियमों हेतु आवश्यक समय तक)'
                      : 'Subscription receipt records & fraud-prevention audit logs (retained only as required for tax/legal compliance)'}
                  </li>
                  <li>
                    {hi
                      ? 'आपके अपने Google Drive में मौजूद बैकअप फाइलें वहां से आप स्वयं नियंत्रित करते हैं।'
                      : 'Backups saved inside your own Google Drive remain under your own control.'}
                  </li>
                </ul>
              </div>
            </div>

            {onNavigate && authUser && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 p-3.5">
                <div className="text-xs text-blue-900 dark:text-blue-200">
                  <strong>{hi ? 'सलाह:' : 'Recommended:'}</strong>{' '}
                  {hi
                    ? 'अकाउंट डिलीट करने से पहले अपना JSON / Excel बैकअप डाउनलोड कर लें।'
                    : 'Download a JSON / Excel backup of your data before requesting deletion.'}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('backup')}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  <HardDriveDownload className="w-3.5 h-3.5" />
                  <span>{hi ? 'बैकअप खोलें' : 'Open Backup'}</span>
                </button>
              </div>
            )}

            {/* Authenticated In-App Deletion Form */}
            {authUser ? (
              <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                {formMsg && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                      formMsg.type === 'ok'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                        : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {formMsg.text}
                  </div>
                )}

                {openPendingRequest ? (
                  <div className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-red-900 dark:text-red-200 font-bold text-sm">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          {hi
                            ? 'आपका डिलीशन अनुरोध दर्ज है (7-दिन प्रतीक्षा)'
                            : 'Deletion Request Active (7-Day Hold)'}
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-200 dark:bg-red-900 text-red-900 dark:text-red-100">
                        {statusLabel(openPendingRequest.status)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
                      <div>
                        <strong>{hi ? 'ईमेल:' : 'Email:'}</strong> {openPendingRequest.email}
                      </div>
                      <div>
                        <strong>{hi ? 'कारण:' : 'Reason:'}</strong> {openPendingRequest.reason}
                      </div>
                      {openPendingRequest.scheduledDeleteAtMs > 0 && (
                        <div>
                          <strong>{hi ? 'शेष समय:' : 'Time Remaining:'}</strong>{' '}
                          {formatDeletionCountdown(openPendingRequest.scheduledDeleteAtMs, Date.now(), lang).label}
                        </div>
                      )}
                      {openPendingRequest.adminNote && (
                        <div>
                          <strong>{hi ? 'समीक्षा नोट:' : 'Review Note:'}</strong> {openPendingRequest.adminNote}
                        </div>
                      )}
                    </div>
                    {(openPendingRequest.status === 'pending' ||
                      openPendingRequest.status === 'scheduled' ||
                      openPendingRequest.status === 'in_review') && (
                      <button
                        type="button"
                        onClick={() => setCancelTargetId(openPendingRequest.id)}
                        className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                      >
                        {hi ? 'अनुरोध रद्द करें' : 'Cancel / Stop Request'}
                      </button>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleSubmitDeletion} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-3">
                        <div className="text-slate-500 dark:text-slate-400">
                          {hi ? 'चयनित अकाउंट' : 'Account'}
                        </div>
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                          {authUser.email}
                        </div>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-3">
                        <div className="text-slate-500 dark:text-slate-400">
                          {hi ? 'डिलीशन दायरा' : 'Deletion Scope'}
                        </div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {authUser.role === 'admin'
                            ? hi
                              ? 'अकाउंट + संपूर्ण गैराज डेटा'
                              : 'Account + Entire Garage Data'
                            : hi
                            ? 'केवल आपका स्टाफ अकाउंट'
                            : 'Your Staff Account Only'}
                        </div>
                      </div>
                    </div>

                    {/* 2-Step Verification: (1) Email Verification, (2) Password / Google Re-Auth */}
                    <div className="space-y-3">
                      {/* Step 1: Email Verification (plus optional Mobile OTP when feature flag is enabled) */}
                      <div
                        className={`rounded-xl border p-3.5 space-y-3 ${
                          step1Verified
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-50 dark:bg-[#0B0F19] border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span>
                              {ENABLE_MOBILE_OTP_LOGIN
                                ? hi
                                  ? 'चरण 1: ईमेल या मोबाइल OTP से सत्यापन (कोई भी 1 अनिवार्य)'
                                  : 'Step 1: Verify via Email or Mobile OTP (Any 1 Required)'
                                : hi
                                ? 'चरण 1: ईमेल सत्यापन (अनिवार्य)'
                                : 'Step 1: Email Verification (Required)'}
                            </span>
                          </div>
                          {step1Verified ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-200 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-100">
                              <CheckCircle2 className="w-3 h-3" />
                              {ENABLE_MOBILE_OTP_LOGIN && emailVerifiedState && otpVerified
                                ? hi
                                  ? 'ईमेल + OTP सत्यापित'
                                  : 'Email + OTP Verified'
                                : emailVerifiedState
                                ? hi
                                  ? 'ईमेल से सत्यापित'
                                  : 'Verified via Email'
                                : hi
                                ? 'OTP से सत्यापित'
                                : 'Verified via OTP'}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200">
                              {hi ? 'लंबित' : 'Pending'}
                            </span>
                          )}
                        </div>

                        {/* Email Verification */}
                        <div
                          className={`rounded-lg border p-3 space-y-2 ${
                            emailVerifiedState
                              ? 'bg-emerald-100/50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800'
                              : 'bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                              <Mail className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                              <span>
                                {ENABLE_MOBILE_OTP_LOGIN
                                  ? hi
                                    ? 'विकल्प A: ईमेल सत्यापन'
                                    : 'Option A: Email Verification'
                                  : hi
                                  ? 'ईमेल लिंक सत्यापन'
                                  : 'Email Link Verification'}
                              </span>
                            </div>
                            {emailVerifiedState && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                                <CheckCircle2 className="w-3 h-3" />
                                {hi ? 'सत्यापित' : 'Verified'}
                              </span>
                            )}
                          </div>
                          {!emailVerifiedState && (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={emailBusy}
                                onClick={handleSendVerifyEmail}
                                className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                              >
                                {emailBusy
                                  ? hi
                                    ? 'भेज रहे हैं...'
                                    : 'Sending...'
                                  : hi
                                  ? 'सत्यापन मेल भेजें'
                                  : 'Send Verification Email'}
                              </button>
                              <button
                                type="button"
                                disabled={emailBusy}
                                onClick={handleCheckEmailVerified}
                                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs font-semibold cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>{hi ? 'स्थिति जांचें' : 'Check Status'}</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {ENABLE_MOBILE_OTP_LOGIN && (
                          <>
                            {/* OR Divider */}
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                {hi ? 'या' : 'OR'}
                              </span>
                              <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
                            </div>

                            {/* Option B: Mobile Number OTP */}
                            <div
                              className={`rounded-lg border p-3 space-y-2 ${
                                otpVerified
                                  ? 'bg-emerald-100/50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800'
                                  : 'bg-white dark:bg-[#131A26] border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  <Smartphone className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                                  <span>
                                    {hi ? 'विकल्प B: मोबाइल नंबर OTP' : 'Option B: Mobile Number OTP'}
                                  </span>
                                </div>
                                {otpVerified && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                                    <CheckCircle2 className="w-3 h-3" />
                                    {hi ? 'सत्यापित' : 'Verified'}
                                  </span>
                                )}
                              </div>
                              {!otpVerified && (
                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      type="tel"
                                      value={otpPhone}
                                      onChange={(e) => setOtpPhone(e.target.value)}
                                      placeholder={hi ? 'मोबाइल नंबर (जैसे 9876543210)' : 'Mobile number (e.g. 9876543210)'}
                                      className="flex-1 min-w-[170px] h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
                                    />
                                    <button
                                      type="button"
                                      disabled={otpBusy}
                                      onClick={handleSendMobileOtp}
                                      className="h-9 px-3.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                                    >
                                      {otpBusy
                                        ? hi
                                          ? 'भेज रहे हैं...'
                                          : 'Sending...'
                                        : hi
                                        ? 'OTP भेजें'
                                        : 'Send OTP'}
                                    </button>
                                  </div>
                                  <div id={RECAPTCHA_ID} />
                                  {otpConfirmObj && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={6}
                                        value={otpCode}
                                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                        placeholder={hi ? '6 अंकों का OTP' : '6-digit OTP'}
                                        className="w-36 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs font-mono tracking-widest"
                                      />
                                      <button
                                        type="button"
                                        disabled={otpBusy || otpCode.length !== 6}
                                        onClick={handleConfirmMobileOtp}
                                        className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                                      >
                                        {hi ? 'OTP सत्यापित करें' : 'Verify OTP'}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                              {otpNote && (
                                <div
                                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                                    otpNote.type === 'ok'
                                      ? 'bg-emerald-100/80 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                                      : otpNote.type === 'warn'
                                      ? 'bg-amber-100/80 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                                      : 'bg-red-100/80 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                                  }`}
                                >
                                  {otpNote.text}
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </div>

                      {/* Step 2 (Final): Password / Google Confirmation */}
                      <div
                        className={`rounded-xl border p-3.5 space-y-2 ${
                          reauthDone
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-50 dark:bg-[#0B0F19] border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                            <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            <span>
                              {usesPassword
                                ? hi
                                  ? 'चरण 2 (अंतिम): पासवर्ड से पुष्टि (अनिवार्य)'
                                  : 'Step 2 (Final): Password Confirmation (Required)'
                                : hi
                                ? 'चरण 2 (अंतिम): Google से पुष्टि (अनिवार्य)'
                                : 'Step 2 (Final): Google Confirmation (Required)'}
                            </span>
                          </div>
                          {reauthDone ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-200 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-100">
                              <CheckCircle2 className="w-3 h-3" />
                              {hi ? 'पुष्ट' : 'Confirmed'}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200">
                              {hi ? 'आवश्यक' : 'Required'}
                            </span>
                          )}
                        </div>
                        {!reauthDone && (
                          <div className="flex flex-wrap items-center gap-2">
                            {usesPassword ? (
                              <>
                                <input
                                  type="password"
                                  value={reauthPassword}
                                  onChange={(e) => setReauthPassword(e.target.value)}
                                  placeholder={hi ? 'अपना वर्तमान पासवर्ड डालें' : 'Enter current password'}
                                  className="flex-1 min-w-[170px] h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={reauthBusy}
                                  onClick={handleReauth}
                                  className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                                >
                                  {reauthBusy
                                    ? hi
                                      ? 'जांच...'
                                      : 'Checking...'
                                    : hi
                                    ? 'पासवर्ड पुष्टि करें'
                                    : 'Confirm Password'}
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={reauthBusy}
                                onClick={handleReauth}
                                className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                              >
                                {reauthBusy
                                  ? hi
                                    ? 'पुष्टि जारी...'
                                    : 'Verifying...'
                                  : hi
                                  ? 'Google अकाउंट से पुष्टि करें'
                                  : 'Verify with Google Account'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {hi ? 'अकाउंट हटाने का कारण' : 'Reason for deletion'}
                      </label>
                      <select
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                      >
                        {DELETION_REASONS.map((r) => (
                          <option key={r.id} value={r.id}>
                            {hi ? r.hi : r.en}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {hi ? 'अतिरिक्त विवरण (वैकल्पिक)' : 'Additional notes (optional)'}
                      </label>
                      <textarea
                        rows={3}
                        maxLength={500}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={
                          hi
                            ? 'कोई विशेष निर्देश या टिप्पणी लिखें...'
                            : 'Any additional instructions or feedback...'
                        }
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] p-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-3 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                      <strong>{hi ? '7-दिन सुरक्षा नियम:' : '7-Day Cooling-Off Safety:'}</strong>{' '}
                      {hi
                        ? 'अनुरोध सबमिट होते ही आपका अकाउंट 7 दिनों के लिए निष्क्रिय (suspended) हो जाएगा ताकि कोई गलत/अनधिकृत अनुरोध तुरंत डेटा न हटा सके। इन 7 दिनों में दोबारा लॉगिन करने पर आप अनुरोध को रोक भी सकते हैं।'
                        : 'Upon submission, your account is suspended for 7 days so no accidental or unauthorized request wipes data immediately. Signing in during these 7 days lets you stop/cancel the request.'}
                    </div>

                    <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-red-600 focus:ring-red-600 cursor-pointer"
                      />
                      <span>
                        {hi
                          ? 'मैं समझता/समझती हूँ कि मेरा खाता तुरंत 7 दिन के लिए निष्क्रिय होगा और 7 दिन बाद सारा डेटा स्थायी रूप से हटा दिया जाएगा।'
                          : 'I understand my account will be immediately suspended for 7 days and permanently deleted after the cooling-off period.'}
                      </span>
                    </label>

                    <div className="space-y-1.5">
                      <button
                        type="submit"
                        disabled={submitting || !canSubmitDeletion}
                        className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>
                          {submitting
                            ? hi
                              ? 'सबमिट हो रहा है...'
                              : 'Submitting...'
                            : hi
                            ? 'सत्यापित डिलीशन अनुरोध सबमिट करें'
                            : 'Submit Verified Deletion Request'}
                        </span>
                      </button>
                      {!canSubmitDeletion && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          {hi
                            ? `बटन सक्रिय करने के लिए बाकी: ${[
                                !step1Verified
                                  ? ENABLE_MOBILE_OTP_LOGIN
                                    ? 'चरण 1 (ईमेल या OTP)'
                                    : 'चरण 1 (ईमेल सत्यापन)'
                                  : '',
                                !reauthDone
                                  ? usesPassword
                                    ? 'चरण 2 (पासवर्ड पुष्टि)'
                                    : 'चरण 2 (Google पुष्टि)'
                                  : '',
                                !confirmed ? 'पुष्टि टिक बॉक्स' : '',
                              ]
                                .filter(Boolean)
                                .join(' + ')}`
                            : `Complete to enable button: ${[
                                !step1Verified
                                  ? ENABLE_MOBILE_OTP_LOGIN
                                    ? 'Step 1 (Email or OTP)'
                                    : 'Step 1 (Email verification)'
                                  : '',
                                !reauthDone
                                  ? usesPassword
                                    ? 'Step 2 (Password confirmation)'
                                    : 'Step 2 (Google confirmation)'
                                  : '',
                                !confirmed ? 'Confirmation checkbox' : '',
                              ]
                                .filter(Boolean)
                                .join(' + ')}`}
                        </p>
                      )}
                    </div>
                  </form>
                )}

                {myRequests.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {hi ? 'पिछले अनुरोध' : 'Request History'}
                    </div>
                    <div className="space-y-2">
                      {myRequests.map((req) => (
                        <div
                          key={req.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F19] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {req.reason}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {req.createdAtMs ? new Date(req.createdAtMs).toLocaleDateString('en-IN') : '—'}
                              {req.adminNote ? ` · ${req.adminNote}` : ''}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                            {statusLabel(req.status)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Public Unauthenticated Deletion Option (Required for Google Play Web Deletion URL) */
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <CheckCircle2 className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>
                    {hi ? 'बिना लॉगिन के अनुरोध कैसे करें' : 'How to Request Account Deletion'}
                  </span>
                </div>
                <ol className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <li>
                    {hi
                      ? 'ऐप में लॉगिन करके Menu → Settings → About & Legal → Delete Account से सीधा अनुरोध भेजें।'
                      : 'Sign in to the app and submit directly via Menu → Settings → About & Legal → Delete Account.'}
                  </li>
                  <li>
                    {hi
                      ? `या अपने रजिस्टर्ड ईमेल से ${LEGAL_CONTACT_EMAIL} पर विषय "Account Deletion Request - GK Auto Ledger" लिखकर ईमेल भेजें।`
                      : `Or email ${LEGAL_CONTACT_EMAIL} from your registered email with subject "Account Deletion Request - GK Auto Ledger".`}
                  </li>
                  <li>
                    {hi
                      ? 'सुरक्षा सत्यापन के बाद 7 कार्य-दिवसों के भीतर आपका खाता और जुड़ा डेटा हटा दिया जाएगा।'
                      : 'After identity verification, your account and associated data will be deleted within 7 business days.'}
                  </li>
                </ol>
                <a
                  href={mailtoDeleteHref}
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold transition-colors"
                >
                  <Mail className="w-4 h-4" />
                  <span>{hi ? 'ईमेल से डिलीशन अनुरोध भेजें' : 'Request Deletion via Email'}</span>
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Footer Contact Card */}
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
        <span>
          <strong>GK Auto Ledger</strong> · {hi ? LEGAL_JURISDICTION.hi : LEGAL_JURISDICTION.en}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          {effectiveSupportPhone && (
            <a
              href={`tel:${effectiveSupportPhone.replace(/\s+/g, '')}`}
              className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              {effectiveSupportPhone}
            </a>
          )}
          <a
            href={`mailto:${effectiveSupportEmail}`}
            className="font-mono font-semibold text-blue-700 dark:text-blue-400 hover:underline"
          >
            {effectiveSupportEmail}
          </a>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(cancelTargetId)}
        title={hi ? 'डिलीशन अनुरोध रद्द करें?' : 'Cancel Deletion Request?'}
        message={
          hi
            ? 'क्या आप अपना लंबित अकाउंट डिलीशन अनुरोध रद्द करना चाहते हैं? आपका अकाउंट सक्रिय रहेगा।'
            : 'Do you want to cancel your pending account deletion request? Your account will remain active.'
        }
        confirmLabel={hi ? 'हाँ, रद्द करें' : 'Yes, Cancel'}
        cancelLabel={hi ? 'वापस जाएं' : 'Back'}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTargetId(null)}
      />
      {!standalone && onBack && (
        <div className="pt-2 flex justify-center">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>{backLabel || (hi ? 'वापस जाएं' : 'Back')}</span>
          </button>
        </div>
      )}
    </div>
  );

  if (!standalone) return innerContent;

  return (
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B1221]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onCloseStandalone}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131A26] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>{resolvedBackLabel}</span>
          </button>
          <div className="flex items-center gap-1.5">
            {onToggleLang && (
              <button
                type="button"
                onClick={onToggleLang}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131A26] text-xs font-semibold cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{hi ? 'English' : 'हिंदी'}</span>
              </button>
            )}
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131A26] cursor-pointer"
                aria-label="Toggle theme"
              >
                {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="flex-1 px-4 py-5">
        {innerContent}
        {onCloseStandalone && (
          <div className="max-w-4xl mx-auto pt-2 pb-6 flex justify-center">
            <button
              type="button"
              onClick={onCloseStandalone}
              className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold shadow-sm cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>{resolvedBackLabel}</span>
            </button>
          </div>
        )}
      </main>
    </div>
  );
};
