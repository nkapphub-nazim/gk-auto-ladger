import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Delete,
  Fingerprint,
  KeyRound,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  Unlock,
  X,
} from 'lucide-react';
import type { Language, PaymentLockerConfig } from '../types/garage';
import {
  auth,
  hasPasswordProvider,
  isGoogleOnlyProvider,
  reauthenticateWithEmailPassword,
  reauthenticateWithGoogleAccount,
  reloadCurrentUser,
  resendVerificationEmail,
} from '../lib/firebase';
import {
  clearLockerFailedAttempts,
  createLockerPinDigest,
  getBiometricAvailability,
  getBiometricErrorMessage,
  getLockerLockoutRemainingMs,
  isBiometricEnrolled,
  recordLockerFailedAttempt,
  savePaymentLockerConfig,
  verifyLockerBiometric,
  verifyLockerPin,
} from '../lib/paymentLocker';
import { useBackHandler } from '../lib/backStack';

interface PaymentLockerModalProps {
  open: boolean;
  lang: Language;
  garageId: string;
  actorUid: string;
  actorEmail: string;
  isAdmin: boolean;
  config: PaymentLockerConfig;
  initialView?: 'unlock' | 'forgot';
  onClose: () => void;
  onUnlocked: () => void;
  onConfigUpdated?: (next: PaymentLockerConfig) => void;
  onToast: (msg: string) => void;
}

export const PaymentLockerModal: React.FC<PaymentLockerModalProps> = ({
  open,
  lang,
  garageId,
  actorUid,
  actorEmail,
  isAdmin,
  config,
  initialView = 'unlock',
  onClose,
  onUnlocked,
  onConfigUpdated,
  onToast,
}) => {
  const [view, setView] = useState<'unlock' | 'forgot'>(initialView);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lockoutMs, setLockoutMs] = useState(0);

  // Biometric availability (Admin only!)
  const [bioReady, setBioReady] = useState(false);

  // Forgot PIN via Email Verification (Admin only!)
  const [emailVerified, setEmailVerified] = useState(Boolean(auth.currentUser?.emailVerified));
  const [reauthed, setReauthed] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');

  useBackHandler(open, () => {
    if (!busy) onClose();
  });

  useEffect(() => {
    if (!open) return;
    setView(isAdmin ? initialView : 'unlock');
    setPin('');
    setError('');
    setNotice('');
    setReauthed(false);
    setReauthPassword('');
    setNewPin('');
    setConfirmNewPin('');
    setEmailVerified(Boolean(auth.currentUser?.emailVerified));
    setLockoutMs(getLockerLockoutRemainingMs(garageId, actorUid));

    let active = true;
    const canTryBio =
      isAdmin &&
      (config.lockType === 'fingerprint' || config.lockType === 'pin_and_fingerprint') &&
      isBiometricEnrolled(garageId, actorUid);

    if (canTryBio) {
      getBiometricAvailability().then((res) => {
        if (active) setBioReady(res.supported && res.canGet);
      });
    } else {
      setBioReady(false);
    }

    return () => {
      active = false;
    };
  }, [open, initialView, isAdmin, garageId, actorUid, config.lockType]);

  // Live lockout countdown ticker
  useEffect(() => {
    if (!open || lockoutMs <= 0) return;
    const id = window.setInterval(() => {
      const rem = getLockerLockoutRemainingMs(garageId, actorUid);
      setLockoutMs(rem);
    }, 500);
    return () => window.clearInterval(id);
  }, [open, lockoutMs > 0, garageId, actorUid]);

  if (!open) return null;

  const expectedPinLen = Math.min(6, Math.max(4, config.pinLength || 4));
  const lockoutSec = Math.ceil(lockoutMs / 1000);
  const showPinPad =
    !isAdmin ||
    config.lockType === 'pin' ||
    config.lockType === 'pin_and_fingerprint' ||
    !bioReady;

  const handleDigit = (d: string) => {
    if (busy || lockoutMs > 0) return;
    setError('');
    setPin((prev) => (prev.length >= 6 ? prev : prev + d));
  };

  const handleBackspace = () => {
    if (busy) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  const handleVerifyPinSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (lockoutMs > 0) return;
    if (!config.pinHash || !config.pinSalt) {
      setError(
        lang === 'hi'
          ? 'अभी लॉकर PIN सेट नहीं है। कृपया Admin सेटिंग्स में जाकर PIN सेट करें।'
          : 'No Locker PIN is configured yet. Please set one in Settings.'
      );
      return;
    }
    const clean = pin.replace(/\D/g, '');
    if (clean.length < 4) {
      setError(
        lang === 'hi'
          ? 'कृपया कम से कम 4 अंकों का PIN दर्ज करें।'
          : 'Please enter at least a 4-digit PIN.'
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      const ok = await verifyLockerPin(clean, config.pinHash, config.pinSalt);
      if (ok) {
        clearLockerFailedAttempts(garageId, actorUid);
        setPin('');
        onUnlocked();
        onToast(lang === 'hi' ? 'पेमेंट लॉकर अनलॉक हो गया।' : 'Payment Locker unlocked.');
        onClose();
      } else {
        const res = recordLockerFailedAttempt(garageId, actorUid);
        setPin('');
        if (res.cooldownSec > 0) {
          setLockoutMs(res.cooldownSec * 1000);
          setError(
            lang === 'hi'
              ? `कई बार गलत PIN। सुरक्षा के लिए ${res.cooldownSec} सेकंड के लिए लॉक किया गया।`
              : `Too many wrong attempts. Locked for ${res.cooldownSec} seconds.`
          );
        } else {
          const left = Math.max(0, 5 - res.attempts);
          setError(
            lang === 'hi'
              ? `गलत PIN। ${left > 0 ? `${left} प्रयास शेष।` : 'कृपया सही Admin PIN डालें।'}`
              : `Incorrect PIN. ${left > 0 ? `${left} attempts left.` : 'Please enter the correct Admin PIN.'}`
          );
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBiometricUnlock = async () => {
    if (!isAdmin || busy) return;
    setBusy(true);
    setError('');
    try {
      const ok = await verifyLockerBiometric(garageId, actorUid);
      if (ok) {
        clearLockerFailedAttempts(garageId, actorUid);
        onUnlocked();
        onToast(
          lang === 'hi'
            ? 'फिंगरप्रिंट से लॉकर अनलॉक हो गया।'
            : 'Unlocked with Fingerprint.'
        );
        onClose();
      }
    } catch (err) {
      setError(getBiometricErrorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  // --- Admin-only Email Verification + Re-auth Forgot PIN Flow ---
  const handleSendVerificationEmail = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await resendVerificationEmail();
      setNotice(
        lang === 'hi'
          ? `वेरिफिकेशन लिंक ${auth.currentUser?.email || ''} पर भेज दिया गया है। ईमेल खोलकर लिंक पर क्लिक करें, फिर नीचे "रिफ्रेश करें" दबाएं।`
          : `Verification link sent to ${auth.currentUser?.email || ''}. Open your email, click the link, then tap Refresh below.`
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setBusy(true);
    setError('');
    try {
      await reloadCurrentUser();
      const verified = Boolean(auth.currentUser?.emailVerified);
      setEmailVerified(verified);
      if (verified) {
        setNotice(
          lang === 'hi'
            ? 'ईमेल वेरिफाई हो गया! अब सुरक्षा पुष्टि के लिए पासवर्ड या Google से दोबारा वेरिफाई करें।'
            : 'Email verified! Now confirm your identity below to set a new PIN.'
        );
      } else {
        setError(
          lang === 'hi'
            ? 'ईमेल अभी वेरिफाई नहीं हुआ है। कृपया इनबॉक्स/स्पैम फोल्डर में लिंक जांचें।'
            : 'Email is not verified yet. Please click the link in your inbox/spam folder.'
        );
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleReauthPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reauthPassword.trim()) return;
    setBusy(true);
    setError('');
    try {
      await reauthenticateWithEmailPassword(reauthPassword);
      setReauthed(true);
      setReauthPassword('');
      setNotice(
        lang === 'hi'
          ? 'ईमेल पहचान वेरिफाई हो गई! अब नया 4–6 अंकों का लॉकर PIN सेट करें।'
          : 'Identity verified! Set your new 4–6 digit Locker PIN below.'
      );
    } catch {
      setError(
        lang === 'hi'
          ? 'पासवर्ड गलत है। कृपया सही अकाउंट पासवर्ड डालें।'
          : 'Incorrect account password. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReauthGoogle = async () => {
    setBusy(true);
    setError('');
    try {
      await reauthenticateWithGoogleAccount();
      setReauthed(true);
      setNotice(
        lang === 'hi'
          ? 'Google अकाउंट वेरिफाई हो गया! अब नया 4–6 अंकों का लॉकर PIN सेट करें।'
          : 'Google account verified! Set your new 4–6 digit Locker PIN below.'
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveResetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPin.replace(/\D/g, '');
    const cleanConfirm = confirmNewPin.replace(/\D/g, '');
    if (clean.length < 4 || clean.length > 6) {
      setError(
        lang === 'hi'
          ? 'नया PIN 4 से 6 अंकों का होना चाहिए।'
          : 'New PIN must be 4 to 6 digits.'
      );
      return;
    }
    if (clean !== cleanConfirm) {
      setError(
        lang === 'hi' ? 'दोनों PIN मेल नहीं खा रहे हैं।' : 'PINs do not match.'
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      const digest = await createLockerPinDigest(clean);
      const saved = await savePaymentLockerConfig(
        garageId,
        {
          ...config,
          ...digest,
          pinResetAt: new Date().toISOString(),
        },
        actorUid,
        actorEmail
      );
      clearLockerFailedAttempts(garageId, actorUid);
      onConfigUpdated?.(saved);
      onUnlocked();
      onToast(
        lang === 'hi'
          ? 'नया लॉकर PIN सेट हो गया और लॉकर अनलॉक कर दिया गया।'
          : 'New Locker PIN saved and Locker unlocked.'
      );
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const currentUserHasPass = hasPasswordProvider(auth.currentUser);
  const currentUserGoogleOnly = isGoogleOnlyProvider(auth.currentUser);

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-[2px] p-0 sm:p-4 no-print"
      onClick={() => !busy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
              {view === 'forgot' ? <MailCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {view === 'forgot'
                  ? lang === 'hi'
                    ? 'लॉकर PIN रीसेट (ईमेल वेरिफिकेशन)'
                    : 'Reset Locker PIN (Email Verified)'
                  : lang === 'hi'
                  ? 'पेमेंट लॉकर अनलॉक करें'
                  : 'Unlock Payment Locker'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isAdmin
                  ? lang === 'hi'
                    ? 'गैराज Admin सत्यापन'
                    : 'Garage Admin verification'
                  : lang === 'hi'
                  ? 'Admin द्वारा सेट किया गया PIN दर्ज करें'
                  : 'Enter the PIN set by your Admin'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={lang === 'hi' ? 'बंद करें' : 'Close'}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/80 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/80 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {view === 'unlock' ? (
            <>
              {/* Admin-only Fingerprint Quick Button */}
              {isAdmin && bioReady && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleBiometricUnlock}
                  className="w-full h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/90 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Fingerprint className="w-5 h-5" />
                  <span>
                    {lang === 'hi' ? 'फिंगरप्रिंट से अनलॉक करें' : 'Unlock with Fingerprint'}
                  </span>
                </button>
              )}

              {showPinPad && (
                <form onSubmit={handleVerifyPinSubmit} className="space-y-4">
                  {/* PIN dots display */}
                  <div className="flex flex-col items-center gap-2">
                    <div className="flex items-center justify-center gap-3 py-2">
                      {Array.from({ length: Math.max(expectedPinLen, pin.length) }).map((_, i) => (
                        <span
                          key={i}
                          className={`w-3.5 h-3.5 rounded-full border-2 transition-all ${
                            i < pin.length
                              ? 'bg-blue-700 border-blue-700 scale-110'
                              : 'border-slate-300 dark:border-slate-600 bg-transparent'
                          }`}
                        />
                      ))}
                    </div>
                    {lockoutMs > 0 && (
                      <div className="text-xs font-bold text-red-600 dark:text-red-400 tabular-nums">
                        {lang === 'hi'
                          ? `${lockoutSec} सेकंड बाद फिर प्रयास करें`
                          : `Try again in ${lockoutSec}s`}
                      </div>
                    )}
                  </div>

                  {/* Numeric Keypad */}
                  <div className="grid grid-cols-3 gap-2">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={busy || lockoutMs > 0}
                        onClick={() => handleDigit(d)}
                        className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums transition cursor-pointer disabled:opacity-40"
                      >
                        {d}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={busy || pin.length === 0}
                      onClick={() => setPin('')}
                      className="h-12 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                    >
                      {lang === 'hi' ? 'साफ़' : 'Clear'}
                    </button>
                    <button
                      type="button"
                      disabled={busy || lockoutMs > 0}
                      onClick={() => handleDigit('0')}
                      className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums transition cursor-pointer disabled:opacity-40"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      disabled={busy || pin.length === 0}
                      onClick={handleBackspace}
                      aria-label="Backspace"
                      className="h-12 rounded-xl bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer disabled:opacity-40"
                    >
                      <Delete className="w-5 h-5" />
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || lockoutMs > 0 || pin.length < 4}
                    className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Unlock className="w-4 h-4" />
                    <span>{busy ? '...' : lang === 'hi' ? 'अनलॉक करें' : 'Unlock Locker'}</span>
                  </button>
                </form>
              )}

              {isAdmin && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setView('forgot');
                    }}
                    className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {lang === 'hi'
                      ? 'PIN भूल गए? ईमेल वेरिफिकेशन से रीसेट करें'
                      : 'Forgot PIN? Reset via Email Verification'}
                  </button>
                </div>
              )}

              {!isAdmin && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 text-center">
                  {lang === 'hi'
                    ? 'स्टाफ/मैनेजर केवल Admin द्वारा सेट किया गया PIN ही उपयोग कर सकते हैं।'
                    : 'Staff/Managers can only unlock using the Admin-configured PIN.'}
                </div>
              )}
            </>
          ) : (
            /* Admin-only Forgot PIN via Email Verification + Re-authentication */
            <div className="space-y-4">
              {!emailVerified ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {lang === 'hi'
                      ? `लॉकर PIN रीसेट करने के लिए पहले अपने रजिस्टर्ड ईमेल (${auth.currentUser?.email || ''}) को वेरिफाई करें।`
                      : `To reset your Locker PIN, please verify your registered email (${auth.currentUser?.email || ''}) first.`}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSendVerificationEmail}
                    className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    {lang === 'hi' ? 'वेरिफिकेशन ईमेल भेजें' : 'Send Verification Email'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRefreshVerification}
                    className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'hi'
                        ? 'मैंने वेरिफाई कर लिया, रिफ्रेश करें'
                        : "I've Verified, Refresh"}
                    </span>
                  </button>
                </div>
              ) : !reauthed ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {lang === 'hi'
                      ? `आपका ईमेल (${auth.currentUser?.email || ''}) वेरिफाइड है। सुरक्षा के लिए दोबारा पुष्टि करें ताकि नया PIN सेट किया जा सके:`
                      : `Your email (${auth.currentUser?.email || ''}) is verified. Confirm your identity to set a new PIN:`}
                  </p>

                  {currentUserHasPass && (
                    <form onSubmit={handleReauthPassword} className="space-y-2.5">
                      <input
                        type="password"
                        required
                        autoComplete="current-password"
                        value={reauthPassword}
                        onChange={(e) => setReauthPassword(e.target.value)}
                        placeholder={
                          lang === 'hi'
                            ? 'अपना अकाउंट लॉगिन पासवर्ड दर्ज करें'
                            : 'Enter your account login password'
                        }
                        className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="submit"
                        disabled={busy || !reauthPassword.trim()}
                        className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>
                          {lang === 'hi' ? 'ईमेल पासवर्ड से पुष्टि करें' : 'Verify with Password'}
                        </span>
                      </button>
                    </form>
                  )}

                  {(currentUserGoogleOnly ||
                    auth.currentUser?.providerData.some((p) => p.providerId === 'google.com')) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleReauthGoogle}
                      className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
                    >
                      {lang === 'hi'
                        ? 'Google ईमेल से पुष्टि करें'
                        : 'Verify with Google Account'}
                    </button>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSaveResetPin} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {lang === 'hi' ? 'नया लॉकर PIN (4–6 अंक)' : 'New Locker PIN (4–6 digits)'}
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••"
                      className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3.5 text-center font-mono text-lg tracking-[0.4em] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {lang === 'hi' ? 'नया PIN दोबारा दर्ज करें' : 'Confirm New PIN'}
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={confirmNewPin}
                      onChange={(e) =>
                        setConfirmNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="••••"
                      className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3.5 text-center font-mono text-lg tracking-[0.4em] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || newPin.length < 4 || newPin !== confirmNewPin}
                    className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
                  >
                    {lang === 'hi' ? 'नया PIN सेव और अनलॉक करें' : 'Save New PIN & Unlock'}
                  </button>
                </form>
              )}

              <div className="text-center pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setView('unlock');
                  }}
                  className="text-xs font-semibold text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                >
                  {lang === 'hi' ? 'वापस PIN स्क्रीन पर जाएं' : 'Back to PIN screen'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
