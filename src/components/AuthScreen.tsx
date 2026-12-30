import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { ConfirmationResult, MultiFactorInfo, MultiFactorResolver, User } from 'firebase/auth';
import {
  clearRecaptcha,
  confirmMobileOtp,
  emailSignIn,
  emailSignUp,
  formatPhoneE164,
  getLastEmailHint,
  googleSignIn,
  isMfaRequiredError,
  requestPasswordReset,
  resolveMfaSignInSms,
  resolveMfaSignInTotp,
  sendMobileOtp,
  startMfaSignInSms,
  updatePasswordAfterOtp,
} from '../lib/firebase';
import { getStrings } from '../lib/i18n';
import type { AccountRole, Language, LegalSectionTab, ThemeMode } from '../types/garage';
import { looksLikeJoinCode, normalizeJoinCode } from '../lib/permissions';
import { PWAInstallButton } from './PWAInstallButton';
import { FormLegend, RequiredMark } from './FormFieldHelpers';
import { InfoButton } from './InfoButton';
import { ENABLE_MOBILE_OTP_LOGIN } from '../lib/featureFlags';

export interface AuthIntentPayload {
  loginMode?: AccountRole;
  registerRole?: AccountRole;
  resubmitRejected?: boolean;
  garageName?: string;
  ownerName?: string;
  joinCode?: string;
}

interface AuthScreenProps {
  lang: Language;
  theme: ThemeMode;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onAuthSuccess: (defaults?: AuthIntentPayload) => void;
  onHoldAuthRedirect?: (hold: boolean) => void;
  onOpenLegal?: (tab: LegalSectionTab, source?: 'login' | 'register' | 'reset') => void;
  externalError?: string;
}

type LoginMethod = 'username' | 'google' | 'otp';

const HERO_IMG = '/login-banner.jpg';
const EMBLEM_IMG = '/pwa-192x192.png';
const RECAPTCHA_CONTAINER_ID = 'gk-auth-recaptcha';
const MFA_RECAPTCHA_CONTAINER_ID = 'gk-auth-mfa-recaptcha';

function friendlyAuthError(err: unknown, lang: Language): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return lang === 'hi'
      ? 'गलत ईमेल या पासवर्ड। कृपया फिर से जांचें।'
      : 'Invalid email or password. Please try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return lang === 'hi'
      ? 'यह ईमेल पहले से रजिस्टर्ड है। कृपया लॉगिन करें।'
      : 'This email is already registered. Please sign in instead.';
  }
  if (code === 'auth/weak-password') {
    return lang === 'hi'
      ? 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।'
      : 'Password must be at least 6 characters.';
  }
  if (code === 'auth/invalid-phone-number') {
    return lang === 'hi'
      ? 'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।'
      : 'Please enter a valid 10-digit mobile number.';
  }
  if (code === 'auth/invalid-verification-code') {
    return lang === 'hi'
      ? 'गलत OTP कोड। कृपया दोबारा जांचें।'
      : 'Invalid OTP code. Please check and try again.';
  }
  if (code === 'auth/code-expired') {
    return lang === 'hi'
      ? 'OTP की समय-सीमा समाप्त हो गई। कृपया नया OTP भेजें।'
      : 'OTP expired. Please request a new OTP.';
  }
  if (code === 'auth/too-many-requests') {
    return lang === 'hi'
      ? 'बहुत अधिक प्रयास किए गए। कृपया कुछ मिनट बाद कोशिश करें।'
      : 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (code === 'auth/captcha-check-failed' || code === 'auth/invalid-app-credential') {
    return lang === 'hi'
      ? 'reCAPTCHA वेरिफिकेशन पूरा नहीं हुआ। कृपया पेज रीफ्रेश करके दोबारा प्रयास करें और Firebase Console में यह डोमेन Authorized domains में जोड़ें।'
      : 'reCAPTCHA verification failed. Please refresh and ensure this app domain is added to Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (code === 'auth/billing-not-enabled') {
    return lang === 'hi'
      ? 'Firebase Phone OTP के लिए Firebase Console में Phone Auth चालू करें (और SMS कोटा/Blaze प्लान जांचें)।'
      : 'Phone OTP SMS requires Phone Auth enabled in Firebase Console (check SMS quota / Blaze plan if needed).';
  }
  if (code === 'auth/operation-not-allowed') {
    const rawMsg = ((err as Error)?.message || '').toLowerCase();
    if (rawMsg.includes('region') || rawMsg.includes('sms unable to be sent') || !rawMsg.includes('provider is disabled')) {
      return lang === 'hi'
        ? 'Firebase में India (+91) SMS Region Policy चालू नहीं है। Firebase Console → Authentication → Settings → SMS region policy में जाकर "Allow" चुनें और India (+91) जोड़कर Save करें।'
        : 'India (+91) SMS is blocked by Firebase SMS Region Policy. Open Firebase Console → Authentication → Settings → SMS region policy → Allow India (+91) and Save.';
    }
    return lang === 'hi'
      ? 'यह लॉगिन तरीका अभी Firebase Console → Authentication → Sign-in method में चालू नहीं है। अभी आप "Google से Login" का उपयोग कर सकते हैं।'
      : 'This sign-in method is not yet enabled in Firebase Console (Authentication → Sign-in method). You can use "Login with Google" immediately.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return lang === 'hi' ? 'लॉगिन विंडो बंद कर दी गई।' : 'Sign-in popup was closed.';
  }
  if (code === 'auth/popup-blocked') {
    return lang === 'hi' ? 'कृपया ब्राउज़र में पॉप-अप अनुमति दें।' : 'Please allow pop-ups in your browser and try again.';
  }
  if (
    code === 'auth/access-denied' ||
    ((err as Error)?.message || '').toLowerCase().includes('access_denied')
  ) {
    return lang === 'hi'
      ? 'Google Login अभी Testing मोड में है। कृपया Email/Password से लॉगिन करें, या Owner से अपना Gmail टेस्टर में जुड़वाने / OAuth ऐप Publish करने को कहें।'
      : 'Google Sign-In is currently in Testing mode. Please use Email/Password login, or ask the owner to add your Gmail as a Test User / publish the OAuth app.';
  }
  if (code === 'auth/requires-recent-login') {
    return lang === 'hi'
      ? 'सुरक्षा कारण से कृपया OTP दोबारा वेरिफाई करें।'
      : 'For security, please verify the OTP again before updating the password.';
  }
  return (err as Error)?.message || (lang === 'hi' ? 'लॉगिन में समस्या आई।' : 'Authentication failed.');
}

const inputClass =
  'w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors';

const labelClass = 'block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  lang,
  theme,
  onToggleLang,
  onToggleTheme,
  onAuthSuccess,
  onHoldAuthRedirect,
  onOpenLegal,
  externalError = '',
}) => {
  const t = getStrings(lang);
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('username');
  const [loginRole, setLoginRole] = useState<AccountRole>('admin');
  const [registerRole, setRegisterRole] = useState<AccountRole>('admin');
  const [joinCode, setJoinCode] = useState('');
  const [resetTarget, setResetTarget] = useState<'password' | 'username'>('password');
  const [resetChannel, setResetChannel] = useState<'email' | 'otp'>(
    ENABLE_MOBILE_OTP_LOGIN ? 'otp' : 'email'
  );

  // Email / Username & Password state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [garageName, setGarageName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showRegisterEmailHint, setShowRegisterEmailHint] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Mobile OTP state
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [resendTimer, setResendTimer] = useState(0);
  const [otpVerifiedUser, setOtpVerifiedUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordSaved, setPasswordSaved] = useState(false);

  // Optional 2FA / MFA login challenge state
  const [mfaResolver, setMfaResolver] = useState<MultiFactorResolver | null>(null);
  const [mfaHint, setMfaHint] = useState<MultiFactorInfo | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSmsVerificationId, setMfaSmsVerificationId] = useState('');

  // Media fallback state
  const [heroFailed, setHeroFailed] = useState(false);
  const [emblemFailed, setEmblemFailed] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const lastEmailHint = getLastEmailHint();
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearRecaptcha(RECAPTCHA_CONTAINER_ID);
      clearRecaptcha(MFA_RECAPTCHA_CONTAINER_ID);
    };
  }, []);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const id = window.setTimeout(() => setResendTimer((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [resendTimer]);

  const resetMessages = () => {
    setError('');
    setNotice('');
  };

  const resetOtpFlowState = () => {
    clearRecaptcha(RECAPTCHA_CONTAINER_ID);
    setConfirmation(null);
    setOtpInput('');
    setResendTimer(0);
    setOtpVerifiedUser(null);
    setNewPassword('');
    setConfirmNewPassword('');
    setPasswordSaved(false);
    onHoldAuthRedirect?.(false);
  };

  const switchMode = (next: 'login' | 'register' | 'reset') => {
    resetMessages();
    resetOtpFlowState();
    setShowRegisterEmailHint(false);
    setMode(next);
  };

  const switchLoginMethod = (next: LoginMethod) => {
    resetMessages();
    resetOtpFlowState();
    setLoginMethod(next);
  };

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      if (mode === 'reset' && resetTarget === 'password' && resetChannel === 'email') {
        await requestPasswordReset(email);
        setNotice(t.auth.resetSent);
      } else if (mode === 'register') {
        if (password.length < 6) {
          throw new Error(lang === 'hi' ? 'पासवर्ड कम से कम 6 अक्षरों का हो।' : 'Password must be at least 6 characters.');
        }
        if (password !== confirmPassword) {
          throw new Error(lang === 'hi' ? 'दोनों पासवर्ड मेल नहीं खा रहे हैं।' : 'Passwords do not match.');
        }
        if (!acceptedTerms) {
          throw new Error(
            lang === 'hi'
              ? 'कृपया आगे बढ़ने के लिए गोपनीयता नीति और नियम व शर्तों से सहमति दें।'
              : 'Please accept the Privacy Policy and Terms & Conditions to create an account.'
          );
        }
        if (registerRole === 'admin' && !garageName.trim()) {
          throw new Error(lang === 'hi' ? 'कृपया अपने गैराज का नाम दर्ज करें।' : 'Please enter your garage name.');
        }
        if (registerRole === 'admin' && looksLikeJoinCode(garageName)) {
          throw new Error(
            lang === 'hi'
              ? 'यह एक Join Code जैसा लग रहा है। अगर आप स्टाफ हैं तो ऊपर "User (स्टाफ)" चुनें, या अपने असली गैराज का नाम दर्ज करें।'
              : 'This looks like a Staff Join Code. If you are joining as staff, select "User (Staff)" above — otherwise enter your real Garage Name.'
          );
        }
        if (registerRole === 'user' && normalizeJoinCode(joinCode).length < 4) {
          throw new Error(
            lang === 'hi'
              ? 'कृपया अपने गैराज Admin से मिला Join Code दर्ज करें।'
              : 'Please enter the Garage Join Code from your Admin.'
          );
        }
        const payload: AuthIntentPayload = {
          registerRole,
          garageName: garageName.trim(),
          ownerName: ownerName.trim(),
          joinCode: normalizeJoinCode(joinCode),
        };
        onAuthSuccess(payload);
        try {
          await emailSignUp(email, password);
        } catch (signUpErr) {
          const code = (signUpErr as { code?: string })?.code || '';
          if (code === 'auth/email-already-in-use' && registerRole === 'admin') {
            // If this email belongs to a previously rejected Admin account,
            // signing in with matching password lets App.tsx resubmit a fresh pending request.
            onAuthSuccess({ ...payload, resubmitRejected: true });
            try {
              await emailSignIn(email, password);
            } catch {
              throw signUpErr;
            }
          } else {
            throw signUpErr;
          }
        }
      } else if (mode === 'login') {
        onAuthSuccess({ loginMode: loginRole });
        await emailSignIn(email, password);
      }
    } catch (err) {
      const resolver = isMfaRequiredError(err);
      if (resolver && resolver.hints.length > 0) {
        setMfaResolver(resolver);
        setMfaHint(resolver.hints[0]);
        setMfaCode('');
        setMfaSmsVerificationId('');
        setNotice(
          lang === 'hi'
            ? 'आपके अकाउंट पर 2FA चालू है। कृपया नीचे दूसरा वेरिफिकेशन कोड पूरा करें।'
            : '2FA is enabled on your account. Please complete the second verification step below.'
        );
      } else {
        setError(friendlyAuthError(err, lang));
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    resetMessages();
    const e164 = formatPhoneE164(phoneInput);
    if (!e164) {
      setError(
        lang === 'hi'
          ? 'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।'
          : 'Please enter a valid 10-digit mobile number.'
      );
      return;
    }
    setLoading(true);
    try {
      const result = await sendMobileOtp(e164, RECAPTCHA_CONTAINER_ID);
      setConfirmation(result);
      setOtpInput('');
      setResendTimer(30);
      setNotice(`${t.auth.otpSent} (${e164})`);
    } catch (err) {
      clearRecaptcha(RECAPTCHA_CONTAINER_ID);
      setError(friendlyAuthError(err, lang));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation) return;
    resetMessages();
    setLoading(true);
    const shouldHold = mode === 'reset';
    if (shouldHold) onHoldAuthRedirect?.(true);
    try {
      const verifiedUser = await confirmMobileOtp(confirmation, otpInput);
      clearRecaptcha(RECAPTCHA_CONTAINER_ID);
      if (shouldHold) {
        setOtpVerifiedUser(verifiedUser);
        setNotice(t.auth.otpVerified);
      } else {
        onAuthSuccess({ loginMode: loginRole });
      }
    } catch (err) {
      if (shouldHold) onHoldAuthRedirect?.(false);
      setError(friendlyAuthError(err, lang));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (newPassword.length < 6) {
      setError(lang === 'hi' ? 'पासवर्ड कम से कम 6 अक्षरों का हो।' : 'Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError(lang === 'hi' ? 'दोनों पासवर्ड मेल नहीं खा रहे हैं।' : 'Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await updatePasswordAfterOtp(newPassword);
      setPasswordSaved(true);
      setNotice(t.auth.passwordUpdatedMsg);
    } catch (err) {
      setError(friendlyAuthError(err, lang));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  const handleGoogle = async () => {
    resetMessages();
    setLoading(true);
    try {
      onAuthSuccess({ loginMode: loginRole });
      await googleSignIn();
    } catch (err) {
      const resolver = isMfaRequiredError(err);
      if (resolver && resolver.hints.length > 0) {
        setMfaResolver(resolver);
        setMfaHint(resolver.hints[0]);
        setMfaCode('');
        setMfaSmsVerificationId('');
        setNotice(
          lang === 'hi'
            ? 'आपके अकाउंट पर 2FA चालू है। कृपया नीचे दूसरा वेरिफिकेशन कोड पूरा करें।'
            : '2FA is enabled on your account. Please complete the second verification step below.'
        );
      } else {
        setError(friendlyAuthError(err, lang));
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  const resetMfaState = () => {
    clearRecaptcha(MFA_RECAPTCHA_CONTAINER_ID);
    setMfaResolver(null);
    setMfaHint(null);
    setMfaCode('');
    setMfaSmsVerificationId('');
    resetMessages();
  };

  const handleSendMfaSms = async () => {
    if (!mfaResolver || !mfaHint) return;
    resetMessages();
    setLoading(true);
    try {
      const vid = await startMfaSignInSms(mfaResolver, mfaHint, MFA_RECAPTCHA_CONTAINER_ID);
      setMfaSmsVerificationId(vid);
      setNotice(t.auth.otpSent);
    } catch (err) {
      clearRecaptcha(MFA_RECAPTCHA_CONTAINER_ID);
      setError(friendlyAuthError(err, lang));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaResolver || !mfaHint) return;
    resetMessages();
    setLoading(true);
    try {
      if (mfaHint.factorId === 'totp') {
        await resolveMfaSignInTotp(mfaResolver, mfaHint.uid, mfaCode);
      } else {
        await resolveMfaSignInSms(mfaResolver, mfaSmsVerificationId, mfaCode);
      }
      resetMfaState();
    } catch (err) {
      setError(friendlyAuthError(err, lang));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  const handleContinueAfterRecovery = () => {
    onHoldAuthRedirect?.(false);
    onAuthSuccess();
  };

  const renderMethodIcon = () => {
    if (loginMethod === 'google') {
      return (
        <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
      );
    }
    if (loginMethod === 'otp') {
      return <Smartphone className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />;
    }
    return <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />;
  };

  const showOtpForm = (mode === 'login' && loginMethod === 'otp') || (mode === 'reset' && resetChannel === 'otp');

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-slate-50 dark:bg-[#0B0F19] flex flex-col lg:flex-row">
      {/* Top / Left Premium Brand Banner — clean artwork with real interactive controls only */}
      <div className="relative w-full aspect-[1536/665] max-h-[245px] lg:aspect-auto lg:w-[54%] lg:h-full lg:min-h-[100dvh] lg:max-h-none shrink-0 overflow-hidden bg-[#0B1221]">
        {!heroFailed ? (
          <img
            src={HERO_IMG}
            alt="GK Auto Ledger — Garage Management & Billing Suite"
            onError={() => setHeroFailed(true)}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#0B1221] via-[#0F1E3A] to-[#0B1221] flex items-center justify-center p-6">
            <div className="flex items-center gap-3.5">
              {!emblemFailed ? (
                <img
                  src={EMBLEM_IMG}
                  alt="GK Auto Ledger"
                  onError={() => setEmblemFailed(true)}
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-contain shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-blue-600 flex items-center justify-center text-white font-extrabold text-xl shrink-0">
                  GK
                </div>
              )}
              <div>
                <div className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-none whitespace-nowrap">
                  <span className="text-white">GK </span>
                  <span className="text-[#22D3EE]">AUTO LEDGER</span>
                </div>
                <div className="mt-1 text-[10px] sm:text-xs font-semibold tracking-[0.14em] text-slate-300 uppercase">
                  GARAGE MANAGEMENT &amp; BILLING SUITE
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Real Interactive Controls (top-left compact install + top-right glass Lang & Theme) */}
        <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2">
          <div className="min-w-0 shrink">
            <PWAInstallButton lang={lang} />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-white/25 bg-slate-900/55 hover:bg-slate-900/80 text-white text-xs font-semibold backdrop-blur-md transition-colors cursor-pointer whitespace-nowrap shadow-sm"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'hi' ? 'English' : 'हिंदी'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-white/25 bg-slate-900/55 hover:bg-slate-900/80 text-white backdrop-blur-md transition-colors cursor-pointer shrink-0 shadow-sm"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Bottom / Right Auth Form Panel with subtle tech grid */}
      <div
        className={`gk-tech-grid flex-1 min-h-0 flex flex-col justify-between px-4 sm:px-6 lg:px-10 py-3 sm:py-5 overflow-x-hidden overflow-y-auto`}
      >
        <div className="w-full max-w-[380px] mx-auto my-auto">
          {/* Sub-mode header only shown on Register or Forgot/Reset flows */}
          {mode !== 'login' && (
            <div className="mb-3.5">
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                {mode === 'register'
                  ? t.auth.registerTitle
                  : resetTarget === 'username'
                  ? t.auth.forgotTabUsername
                  : t.auth.resetTitle}
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {mode === 'reset'
                  ? ENABLE_MOBILE_OTP_LOGIN
                    ? lang === 'hi'
                      ? 'ईमेल लिंक या मोबाइल नंबर OTP से अपना अकाउंट रिकवर करें।'
                      : 'Recover your username or reset your password via Email link or Mobile OTP.'
                    : lang === 'hi'
                    ? 'अपना रजिस्टर्ड ईमेल दर्ज करके पासवर्ड रीसेट लिंक पाएं।'
                    : 'Reset your password via your registered Email link.'
                  : lang === 'hi'
                  ? 'अपने गैराज के लिए नया सुरक्षित खाता बनाएं।'
                  : 'Create a private cloud account for your garage.'}
              </p>
            </div>
          )}

          {/* Status Messages */}
          {(error || externalError) && (
            <div className="mb-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-700 dark:text-red-300 leading-snug">
              {error || externalError}
            </div>
          )}
          {notice && (
            <div className="mb-3 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 leading-snug">
              {notice}
            </div>
          )}

          {/* Optional 2FA / MFA Login Challenge */}
          {mfaResolver && mfaHint ? (
            <div className="rounded-2xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-[#131A26] p-4 space-y-3.5 shadow-xs">
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400">
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-bold">
                  {lang === 'hi' ? 'दो-चरणीय सत्यापन (2FA)' : 'Two-Factor Verification (2FA)'}
                </h3>
              </div>

              {mfaResolver.hints.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {mfaResolver.hints.map((hint) => (
                    <button
                      key={hint.uid}
                      type="button"
                      onClick={() => {
                        clearRecaptcha(MFA_RECAPTCHA_CONTAINER_ID);
                        setMfaHint(hint);
                        setMfaCode('');
                        setMfaSmsVerificationId('');
                        resetMessages();
                      }}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        mfaHint.uid === hint.uid
                          ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {hint.factorId === 'totp'
                        ? lang === 'hi'
                          ? 'Authenticator ऐप'
                          : 'Authenticator App'
                        : lang === 'hi'
                        ? 'SMS OTP'
                        : 'SMS OTP'}
                    </button>
                  ))}
                </div>
              )}

              {mfaHint.factorId === 'phone' && !mfaSmsVerificationId ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {lang === 'hi'
                      ? 'अपना 6-अंकों का लॉगिन कोड पाने के लिए नीचे SMS OTP भेजें।'
                      : 'Send an SMS OTP to your enrolled mobile number to finish signing in.'}
                  </p>
                  <div className="flex justify-center overflow-x-hidden empty:hidden">
                    <div id={MFA_RECAPTCHA_CONTAINER_ID} />
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleSendMfaSms}
                    className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                  >
                    {loading ? t.common.loading : t.auth.sendOtpBtn}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleVerifyMfa} className="space-y-3">
                  <FormLegend lang={lang} />
                  <div>
                    <label htmlFor="gk-mfa-code" className={labelClass}>
                      {mfaHint.factorId === 'totp'
                        ? lang === 'hi'
                          ? 'Authenticator ऐप से 6-अंकों का कोड डालें'
                          : 'Enter 6-digit code from Authenticator App'
                        : t.auth.otpLabel}
                      <RequiredMark />
                    </label>
                    <input
                      id="gk-mfa-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={6}
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className={`${inputClass} text-center text-base font-mono tracking-[0.45em]`}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading || mfaCode.length < 6}
                    className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                  >
                    {loading ? t.common.loading : t.auth.verifyOtpBtn}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={resetMfaState}
                className="w-full h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {t.auth.backToLogin}
              </button>
            </div>
          ) : (
          <>
          {/* 0. ADMIN / USER LOGIN MODE SELECTOR */}
          {mode === 'login' && (
            <div className="mb-3">
              <div className="flex items-center gap-1.5 mb-1">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'hi' ? 'अकाउंट प्रकार' : 'Account Type'}
                </span>
                <InfoButton
                  lang={lang}
                  title={lang === 'hi' ? 'Admin और User (स्टाफ) में अंतर' : 'Admin vs User (Staff) Login'}
                  body={
                    lang === 'hi'
                      ? 'अगर आप गैराज के मालिक (Owner) हैं तो "Admin" चुनें। अगर आप किसी गैराज में काम करने वाले स्टाफ या मैनेजर हैं तो "User (स्टाफ)" चुनें।'
                      : 'Choose "Admin" if you are the Garage Owner. Choose "User (Staff)" if you are a staff member or manager linked to a garage.'
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-200/85 dark:bg-slate-800/85">
                <button
                  type="button"
                  onClick={() => {
                    setLoginRole('admin');
                    resetMessages();
                  }}
                  className={`h-10 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    loginRole === 'admin'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'hi' ? 'Admin (मालिक)' : 'Admin Login'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginRole('user');
                    resetMessages();
                  }}
                  className={`h-10 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    loginRole === 'user'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span>{lang === 'hi' ? 'User (स्टाफ)' : 'User Login'}</span>
                </button>
              </div>
            </div>
          )}

          {/* 1. LOGIN METHOD DROPDOWN (only in login mode) */}
          {mode === 'login' && (
            <div className="mb-3">
              <label htmlFor="gk-login-method" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                <span>{lang === 'hi' ? 'लॉगिन का तरीका' : 'Login Method'}</span>
                <InfoButton
                  lang={lang}
                  title={lang === 'hi' ? 'लॉगिन के तरीके' : 'Login Methods'}
                  body={
                    ENABLE_MOBILE_OTP_LOGIN
                      ? lang === 'hi'
                        ? 'आप वही तरीका चुनें जिससे आपने अपना खाता बनाया था — ईमेल/पासवर्ड, Google अकाउंट, या मोबाइल OTP।'
                        : 'Pick the same method you used during registration: Email & Password, Google Sign-In, or Mobile OTP.'
                      : lang === 'hi'
                      ? 'आप वही तरीका चुनें जिससे आपने अपना खाता बनाया था — Email/Username & Password या Google Sign-In।'
                      : 'Pick the same method you used during registration: Email/Username & Password or Google Sign-In.'
                  }
                />
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 flex items-center">
                  {renderMethodIcon()}
                </span>
                <select
                  id="gk-login-method"
                  value={loginMethod}
                  onChange={(e) => switchLoginMethod(e.target.value as LoginMethod)}
                  disabled={loading}
                  className="w-full h-11 appearance-none rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/70 dark:bg-[#131A26] pl-10 pr-10 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 cursor-pointer transition-colors"
                >
                  <option value="username">
                    {lang === 'hi' ? 'Username और Password से Login' : 'Login with Username & Password'}
                  </option>
                  <option value="google">
                    {lang === 'hi' ? 'Google से Login' : 'Login with Google'}
                  </option>
                  {ENABLE_MOBILE_OTP_LOGIN && (
                    <option value="otp">
                      {lang === 'hi' ? 'Mobile OTP से Login' : 'Login with Mobile OTP'}
                    </option>
                  )}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                />
              </div>
            </div>
          )}

          {/* Forgot Username / Password controls */}
          {mode === 'reset' && !otpVerifiedUser && (
            <div className="space-y-2.5 mb-3.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    resetOtpFlowState();
                    setResetTarget('password');
                  }}
                  className={`h-10 px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                    resetTarget === 'password'
                      ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.auth.forgotTabPassword}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    resetOtpFlowState();
                    setResetTarget('username');
                  }}
                  className={`h-10 px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                    resetTarget === 'username'
                      ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.auth.forgotTabUsername}
                </button>
              </div>

              {ENABLE_MOBILE_OTP_LOGIN && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      resetOtpFlowState();
                      setResetChannel('otp');
                    }}
                    className={`h-10 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                      resetChannel === 'otp'
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    {t.auth.viaMobileOtp}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      resetOtpFlowState();
                      setResetChannel('email');
                    }}
                    className={`h-10 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                      resetChannel === 'email'
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {t.auth.viaEmail}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Post-OTP Verification Screen (Forgot Username / Password Reset) */}
          {mode === 'reset' && otpVerifiedUser ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A26] p-4 space-y-3.5">
              {resetTarget === 'username' ? (
                <>
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                    <UserCheck className="w-5 h-5 shrink-0" />
                    <h3 className="text-sm font-bold">{t.auth.usernameRecoveredTitle}</h3>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-3 space-y-1 text-xs">
                    <div>
                      <span className="text-slate-500">{t.auth.mobileNumber}: </span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {otpVerifiedUser.phoneNumber || formatPhoneE164(phoneInput)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">{t.auth.email}: </span>
                      <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                        {otpVerifiedUser.email || '—'}
                      </span>
                    </div>
                  </div>
                  {!otpVerifiedUser.email && (
                    <p className="text-xs text-slate-500 leading-relaxed">{t.auth.usernameNoEmailNote}</p>
                  )}
                  <button
                    type="button"
                    onClick={handleContinueAfterRecovery}
                    className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer transition-colors"
                  >
                    {t.auth.continueToGarage}
                  </button>
                </>
              ) : passwordSaved ? (
                <>
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <h3 className="text-sm font-bold">{t.auth.passwordUpdatedMsg}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={handleContinueAfterRecovery}
                    className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer transition-colors"
                  >
                    {t.auth.continueToGarage}
                  </button>
                </>
              ) : (
                <form onSubmit={handleSaveNewPassword} className="space-y-3">
                  <FormLegend lang={lang} />
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {t.auth.mobileNumber}:{' '}
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {otpVerifiedUser.phoneNumber || formatPhoneE164(phoneInput)}
                    </span>
                  </div>
                  <div>
                    <label className={labelClass}>{t.auth.newPasswordLabel}<RequiredMark /></label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>{t.auth.confirmNewPasswordLabel}<RequiredMark /></label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer transition-colors"
                  >
                    {loading ? t.common.loading : t.auth.saveNewPasswordBtn}
                  </button>
                </form>
              )}
            </div>
          ) : mode === 'reset' && resetTarget === 'username' && resetChannel === 'email' ? (
            /* Forgot Username - Email Hint */
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A26] p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {t.auth.usernameEmailHintTitle}
              </div>
              {lastEmailHint ? (
                <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 px-3.5 py-2.5 font-mono text-sm font-semibold text-blue-800 dark:text-blue-300">
                  {lastEmailHint}
                </div>
              ) : (
                <p className="text-xs text-slate-500 leading-relaxed">{t.auth.usernameEmailHintEmpty}</p>
              )}
              {ENABLE_MOBILE_OTP_LOGIN && (
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    resetOtpFlowState();
                    setResetChannel('otp');
                  }}
                  className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer transition-colors"
                >
                  <Smartphone className="w-4 h-4" />
                  {t.auth.viaMobileOtp}
                </button>
              )}
            </div>
          ) : mode === 'login' && loginMethod === 'google' ? (
            /* 2. GOOGLE SIGN-IN SECTION */
            <div className="space-y-3 py-1">
              <p className="text-xs text-slate-600 dark:text-slate-400 text-center">
                {lang === 'hi'
                  ? 'अपने सुरक्षित Google अकाउंट से एक टैप में लॉगिन करें।'
                  : 'Sign in quickly and securely with your Google account.'}
              </p>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={loading}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg viewBox="0 0 48 48" className="block w-5 h-5">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                  </div>
                  <span>{loading ? t.common.loading : t.auth.googleBtn}</span>
                </div>
              </button>
            </div>
          ) : showOtpForm ? (
            /* 2. MOBILE OTP SECTION (Login or Recovery) */
            <div className="space-y-3">
              {!confirmation ? (
                <form onSubmit={handleSendOtp} className="space-y-3">
                  <FormLegend lang={lang} />
                  <div>
                    <label htmlFor="gk-otp-phone" className={labelClass}>
                      {t.auth.mobileNumber}<RequiredMark />
                    </label>
                    <input
                      id="gk-otp-phone"
                      type="tel"
                      inputMode="tel"
                      required
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder={lang === 'hi' ? '9876543210 (+91 ऑटो)' : '9876543210 (+91 auto)'}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div className="flex justify-center overflow-x-hidden empty:hidden">
                    <div id={RECAPTCHA_CONTAINER_ID} />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer transition-colors"
                  >
                    {loading ? t.common.loading : t.auth.sendOtpBtn}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-3">
                  <FormLegend lang={lang} />
                  <div>
                    <label htmlFor="gk-otp-code" className={labelClass}>
                      {t.auth.otpLabel}<RequiredMark />
                    </label>
                    <input
                      id="gk-otp-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={6}
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder={t.auth.otpPlaceholder}
                      className={`${inputClass} text-center text-base font-mono tracking-[0.45em]`}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading || otpInput.length < 6}
                    className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer transition-colors"
                  >
                    {loading ? t.common.loading : t.auth.verifyOtpBtn}
                  </button>
                  <div className="flex items-center justify-between text-xs pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        clearRecaptcha(RECAPTCHA_CONTAINER_ID);
                        setConfirmation(null);
                        setOtpInput('');
                        resetMessages();
                      }}
                      className="text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                    >
                      {lang === 'hi' ? 'नंबर बदलें' : 'Change number'}
                    </button>
                    <button
                      type="button"
                      disabled={resendTimer > 0 || loading}
                      onClick={() => handleSendOtp()}
                      className="font-semibold text-blue-700 dark:text-blue-400 disabled:text-slate-400 cursor-pointer"
                    >
                      {resendTimer > 0 ? `${t.auth.resendOtpBtn} (${resendTimer}s)` : t.auth.resendOtpBtn}
                    </button>
                  </div>
                  <div className="flex justify-center overflow-x-hidden empty:hidden">
                    <div id={RECAPTCHA_CONTAINER_ID} />
                  </div>
                </form>
              )}
            </div>
          ) : (
            /* 2. USERNAME/EMAIL & PASSWORD FORM (Login, Register & Email Reset) */
            <form onSubmit={handleEmailAuthSubmit} className="space-y-2.5">
              <FormLegend lang={lang} />
              {mode === 'register' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-200/80 dark:bg-slate-800/80">
                    <button
                      type="button"
                      onClick={() => setRegisterRole('admin')}
                      className={`h-9 rounded-lg text-xs font-bold cursor-pointer ${
                        registerRole === 'admin'
                          ? 'bg-blue-700 text-white shadow-xs'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'hi' ? 'Admin (गैराज मालिक)' : 'Admin (Owner)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRegisterRole('user')}
                      className={`h-9 rounded-lg text-xs font-bold cursor-pointer ${
                        registerRole === 'user'
                          ? 'bg-purple-700 text-white shadow-xs'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'hi' ? 'User (स्टाफ)' : 'User (Staff)'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="gk-owner-name" className={labelClass}>
                        {registerRole === 'admin' ? t.auth.ownerName : lang === 'hi' ? 'आपका नाम' : 'Full Name'}<RequiredMark />
                      </label>
                      <input
                        id="gk-owner-name"
                        type="text"
                        required
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    {registerRole === 'admin' ? (
                      <div>
                        <label htmlFor="gk-garage-name" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          <span>{t.auth.garageName}<RequiredMark /></span>
                          <InfoButton
                            lang={lang}
                            title={lang === 'hi' ? 'गैराज का नाम' : 'Garage Name'}
                            body={
                              lang === 'hi'
                                ? 'यही नाम आपके डैशबोर्ड और ग्राहकों के बिल (PDF/प्रिंट) पर दिखेगा। आप बाद में Profile Setting से भी इसे बदल सकते हैं।'
                                : 'This name appears on your dashboard and customer bills. You can update it anytime from Profile Settings.'
                            }
                          />
                        </label>
                        <input
                          id="gk-garage-name"
                          type="text"
                          required
                          value={garageName}
                          onChange={(e) => setGarageName(e.target.value)}
                          placeholder="My Car Garage"
                          className={inputClass}
                        />
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="gk-join-code" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          <span>{lang === 'hi' ? 'गैराज Join Code' : 'Garage Join Code'}<RequiredMark /></span>
                          <InfoButton
                            lang={lang}
                            title={
                              lang === 'hi'
                                ? 'गैराज Join Code क्या है और कहाँ से मिलेगा?'
                                : 'What is Garage Join Code & where to get it?'
                            }
                            body={
                              lang === 'hi'
                                ? 'यह एक विशेष सुरक्षा कोड है जो आपके स्टाफ खाते को सीधे आपके मालिक (Garage Admin) के गैराज डेटाबेस से जोड़ता है। बिना सही Join Code के स्टाफ रजिस्ट्रेशन नहीं होगा।'
                                : 'This unique security code links your Staff account directly to your Garage Admin’s workshop. You cannot register as Staff without a valid Join Code.'
                            }
                            stepsLabel={
                              lang === 'hi'
                                ? 'Admin के मोबाइल में कोड कहाँ से लें:'
                                : 'Where the Admin can find this code:'
                            }
                            steps={
                              lang === 'hi'
                                ? [
                                    'Admin अपने ऐप में लॉगिन करें और "Menu (मेन्यू)" पर टैप करें।',
                                    '"सेटिंग्स (Settings)" खोलें।',
                                    '"स्टाफ और अनुमतियाँ" (Staff, Roles & Permissions) पर जाएं।',
                                    '"टीम व अधिकार" टैब में ऊपर ही "स्टाफ Join Code" दिखेगा — वहाँ से "कॉपी" करके लें।',
                                  ]
                                : [
                                    'Open the app on the Garage Admin’s phone and tap "Menu".',
                                    'Open "Settings".',
                                    'Go to "Staff, Roles & Permissions".',
                                    'In the "Team & Access" tab, copy the active "Staff Join Code" shown near the top.',
                                  ]
                            }
                            note={
                              lang === 'hi'
                                ? 'ध्यान दें: 1 Join Code केवल 1 स्टाफ के लिए काम करता है। इस्तेमाल होते ही Admin के ऐप में नया कोड अपने-आप बन जाता है।'
                                : 'Note: 1 Join Code works for 1 staff member only and automatically refreshes to a new code after use.'
                            }
                          />
                        </label>
                        <input
                          id="gk-join-code"
                          type="text"
                          required
                          value={joinCode}
                          onChange={(e) => setJoinCode(normalizeJoinCode(e.target.value))}
                          placeholder="GK-XXXXXX"
                          className={`${inputClass} font-mono uppercase`}
                        />
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {lang === 'hi'
                            ? '1 कोड = 1 स्टाफ। नया कोड अपने Admin से लें।'
                            : '1 code = 1 staff. Get a fresh code from Admin.'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="gk-auth-email" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  <span>{lang === 'hi' ? 'ईमेल / यूज़रनेम' : 'Email / Username'}<RequiredMark /></span>
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="gk-auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onFocus={() => {
                      if (mode === 'register') setShowRegisterEmailHint(true);
                    }}
                    onClick={() => {
                      if (mode === 'register') setShowRegisterEmailHint(true);
                    }}
                    placeholder="name@example.com"
                    className={`${inputClass} pl-10`}
                  />
                </div>
                {mode === 'register' && showRegisterEmailHint && (
                  <div
                    role="note"
                    className="mt-1.5 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/90 dark:bg-blue-950/50 px-3 py-2 text-[11px] leading-relaxed text-blue-800 dark:text-blue-200"
                  >
                    <div className="font-bold">
                      {lang === 'hi' ? 'असली ईमेल ID का उपयोग करें' : 'Use a Real Email Address'}
                    </div>
                    <div className="mt-0.5 text-blue-700/90 dark:text-blue-300/90">
                      {lang === 'hi'
                        ? 'हमेशा ऐसी असली ईमेल ID डालें जिस तक आपकी पहुँच हो। फर्जी/डमी ईमेल डालने पर पासवर्ड भूलने या अकाउंट रिकवर करने में दिक्कत होगी।'
                        : 'Always use a real email address you can access. Fake or dummy emails make password reset and account recovery impossible.'}
                    </div>
                  </div>
                )}
              </div>

              {mode !== 'reset' && (
                <div>
                  <label htmlFor="gk-auth-pass" className={labelClass}>
                    {t.auth.password}<RequiredMark />
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="gk-auth-pass"
                      type={showPass ? 'text' : 'password'}
                      required
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onFocus={() => {
                        if (mode === 'register') setShowRegisterEmailHint(true);
                      }}
                      onClick={() => {
                        if (mode === 'register') setShowRegisterEmailHint(true);
                      }}
                      placeholder="••••••••"
                      className={`${inputClass} pl-10 pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-0 top-0 h-11 w-11 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div>
                  <label htmlFor="gk-auth-confirm" className={labelClass}>
                    {t.auth.confirmPassword}<RequiredMark />
                  </label>
                  <input
                    id="gk-auth-confirm"
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className={inputClass}
                  />
                </div>
              )}

              {mode === 'register' && (
                <label className="flex items-start gap-2 pt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0 cursor-pointer"
                  />
                  <span>
                    {lang === 'hi' ? 'मैं ' : 'I agree to the '}
                    <button
                      type="button"
                      onClick={() => onOpenLegal?.('terms', mode)}
                      className="font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {lang === 'hi' ? 'नियम व शर्तें (T&C)' : 'Terms & Conditions'}
                    </button>
                    {lang === 'hi' ? ' और ' : ' and '}
                    <button
                      type="button"
                      onClick={() => onOpenLegal?.('privacy', mode)}
                      className="font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {lang === 'hi' ? 'गोपनीयता नीति' : 'Privacy Policy'}
                    </button>
                    {lang === 'hi' ? ' से सहमत हूँ।' : '.'}
                  </span>
                </label>
              )}

              {/* 3. Main Sign In / Submit Button */}
              <div className="pt-1">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
                >
                  <span>
                    {loading
                      ? t.common.loading
                      : mode === 'login'
                      ? t.auth.loginBtn
                      : mode === 'register'
                      ? t.auth.registerBtn
                      : t.auth.resetBtn}
                  </span>
                  {!loading && mode === 'login' && <ArrowRight className="w-4 h-4 shrink-0" />}
                </button>
              </div>
            </form>
          )}

          {/* 4. SINGLE Forgot Username or Password Button + 5. Create Account Button (Login Mode Only) */}
          {mode === 'login' && (
            <div className="mt-2.5 space-y-2">
              <button
                type="button"
                onClick={() => switchMode('reset')}
                className="w-full h-10 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>{t.auth.forgotPassword}</span>
              </button>

              <button
                type="button"
                onClick={() => switchMode('register')}
                className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-white dark:bg-[#131A26] hover:bg-blue-50 dark:hover:bg-blue-950/40 text-sm font-semibold text-blue-700 dark:text-blue-300 transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>{t.auth.registerBtn}</span>
              </button>
            </div>
          )}

          {/* Back / Switch links for Register & Reset modes */}
          {mode === 'register' && (
            <div className="mt-3.5 text-center text-xs text-slate-600 dark:text-slate-400">
              {t.auth.haveAccount}{' '}
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {t.auth.loginBtn}
              </button>
            </div>
          )}
          {mode === 'reset' && (
            <div className="mt-3.5 text-center">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {t.auth.backToLogin}
              </button>
            </div>
          )}
          </>
          )}
        </div>

        <div className="pt-2.5 shrink-0 space-y-1">
          {onOpenLegal && (
            <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => onOpenLegal('privacy', mode)}
                className="hover:text-blue-700 dark:hover:text-blue-400 hover:underline cursor-pointer"
              >
                {lang === 'hi' ? 'गोपनीयता नीति' : 'Privacy Policy'}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onOpenLegal('terms', mode)}
                className="hover:text-blue-700 dark:hover:text-blue-400 hover:underline cursor-pointer"
              >
                {lang === 'hi' ? 'नियम व शर्तें' : 'Terms'}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onOpenLegal('dataSafety', mode)}
                className="hover:text-blue-700 dark:hover:text-blue-400 hover:underline cursor-pointer"
              >
                {lang === 'hi' ? 'डेटा सेफ्टी' : 'Data Safety'}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onOpenLegal('deleteAccount', mode)}
                className="hover:text-red-600 dark:hover:text-red-400 hover:underline cursor-pointer"
              >
                {lang === 'hi' ? 'अकाउंट डिलीट' : 'Delete Account'}
              </button>
            </div>
          )}
          <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
            © {new Date().getFullYear()} GK Auto Ledger • All Rights Reserved
          </p>
        </div>
      </div>
    </div>
  );
};
