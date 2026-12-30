import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Lock,
  MailCheck,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  Language,
  LockerAutoLockMode,
  LockerLockType,
  PaymentLockerConfig,
} from '../../types/garage';
import {
  clearLockerBiometric,
  createLockerPinDigest,
  enrollLockerBiometric,
  getBiometricAvailability,
  getBiometricErrorMessage,
  isBiometricEnrolled,
  isRunningInIframe,
  isWebAuthnPolicyError,
  savePaymentLockerConfig,
  verifyLockerBiometric,
  verifyLockerPin,
  type BiometricAvailability,
} from '../../lib/paymentLocker';
import {
  inpClass,
  SettingsCard,
  SettingsSubHeader,
  SettingsToggle,
  StatusBadge,
} from './SettingsPrimitives';
import { PaymentLockerModal } from '../PaymentLockerModal';

interface PaymentLockerSettingsPageProps {
  lang: Language;
  garageId: string;
  actorUid: string;
  actorEmail: string;
  isAdmin: boolean;
  config: PaymentLockerConfig;
  isUnlocked: boolean;
  onLockNow: () => void;
  onUnlocked: () => void;
  onConfigUpdated?: (next: PaymentLockerConfig) => void;
  onToast: (msg: string) => void;
  onBack: () => void;
  onClose?: () => void;
}

const TIMER_OPTIONS = [1, 2, 5, 15, 30];

export const PaymentLockerSettingsPage: React.FC<PaymentLockerSettingsPageProps> = ({
  lang,
  garageId,
  actorUid,
  actorEmail,
  isAdmin,
  config,
  isUnlocked,
  onLockNow,
  onUnlocked,
  onConfigUpdated,
  onToast,
  onBack,
  onClose,
}) => {
  const [saving, setSaving] = useState(false);
  const [bioAvailability, setBioAvailability] = useState<BiometricAvailability>({
    supported: false,
    canCreate: false,
    canGet: false,
    inIframe: isRunningInIframe(),
    reason: 'unsupported',
  });
  const [bioEnrolled, setBioEnrolled] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioError, setBioError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Set / change PIN form
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [forgotModalOpen, setForgotModalOpen] = useState(false);

  const bioSupported = bioAvailability.supported;
  const bioPolicyBlocked =
    bioAvailability.reason === 'iframe_blocked' ||
    bioAvailability.reason === 'policy_blocked';
  const appUrl = typeof window !== 'undefined' ? window.location.href : '';

  useEffect(() => {
    let active = true;
    setBioEnrolled(isBiometricEnrolled(garageId, actorUid));
    getBiometricAvailability().then((res) => {
      if (active) setBioAvailability(res);
    });
    return () => {
      active = false;
    };
  }, [garageId, actorUid]);

  const hasPin = Boolean(config.pinHash && config.pinSalt);

  const persist = async (patch: Partial<PaymentLockerConfig>, okMsg: string) => {
    if (!isAdmin) return;
    setSaving(true);
    try {
      const saved = await savePaymentLockerConfig(
        garageId,
        { ...config, ...patch },
        actorUid,
        actorEmail
      );
      onConfigUpdated?.(saved);
      onToast(okMsg);
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (next: boolean) => {
    if (next && !hasPin) {
      setPinError(
        lang === 'hi'
          ? 'लॉकर चालू करने से पहले कृपया नीचे 4–6 अंकों का PIN सेट करें।'
          : 'Please set a 4–6 digit PIN below before turning the Locker ON.'
      );
      onToast(
        lang === 'hi'
          ? 'पहले नीचे लॉकर PIN सेट करें।'
          : 'Please set a Locker PIN first.'
      );
      return;
    }
    await persist(
      { enabled: next },
      next
        ? lang === 'hi'
          ? 'पेमेंट लॉकर चालू (ON) कर दिया गया।'
          : 'Payment Locker turned ON.'
        : lang === 'hi'
        ? 'पेमेंट लॉकर बंद (OFF) कर दिया गया।'
        : 'Payment Locker turned OFF.'
    );
    if (next) {
      onLockNow();
    }
  };

  const handleChangeLockType = async (lockType: LockerLockType) => {
    await persist(
      { lockType },
      lang === 'hi' ? 'लॉक प्रकार अपडेट किया गया।' : 'Lock type updated.'
    );
  };

  const handleChangeAutoLockMode = async (autoLockMode: LockerAutoLockMode) => {
    await persist(
      { autoLockMode },
      lang === 'hi' ? 'लॉक मोड अपडेट किया गया।' : 'Auto-lock mode updated.'
    );
  };

  const handleChangeTimer = async (autoLockMinutes: number) => {
    await persist(
      { autoLockMinutes },
      lang === 'hi'
        ? `ऑटो-लॉक टाइमर ${autoLockMinutes} मिनट सेट हुआ।`
        : `Auto-lock timer set to ${autoLockMinutes} min.`
    );
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    if (hasPin) {
      const ok = await verifyLockerPin(currentPin, config.pinHash, config.pinSalt);
      if (!ok) {
        setPinError(
          lang === 'hi'
            ? 'मौजूदा PIN गलत है। भूल गए हों तो नीचे ईमेल से रीसेट करें।'
            : 'Current PIN is incorrect. Use Email Reset if you forgot it.'
        );
        return;
      }
    }
    const cleanNew = newPin.replace(/\D/g, '');
    const cleanConfirm = confirmPin.replace(/\D/g, '');
    if (cleanNew.length < 4 || cleanNew.length > 6) {
      setPinError(
        lang === 'hi'
          ? 'लॉकर PIN 4 से 6 अंकों का होना चाहिए।'
          : 'Locker PIN must be 4 to 6 digits.'
      );
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setPinError(
        lang === 'hi' ? 'दोनों नए PIN मेल नहीं खा रहे हैं।' : 'New PINs do not match.'
      );
      return;
    }
    setSaving(true);
    try {
      const digest = await createLockerPinDigest(cleanNew);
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
      onConfigUpdated?.(saved);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      onToast(
        hasPin
          ? lang === 'hi'
            ? 'लॉकर PIN सफलतापूर्वक बदल दिया गया।'
            : 'Locker PIN changed successfully.'
          : lang === 'hi'
          ? 'लॉकर PIN सेट हो गया! अब आप ऊपर से लॉकर ON कर सकते हैं।'
          : 'Locker PIN set! You can now turn the Locker ON above.'
      );
    } catch (err) {
      setPinError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleEnrollBio = async () => {
    setBioBusy(true);
    setBioError('');
    try {
      const ok = await enrollLockerBiometric(garageId, actorUid, actorEmail);
      if (ok) {
        setBioEnrolled(true);
        onToast(
          lang === 'hi'
            ? 'इस डिवाइस पर फिंगरप्रिंट लॉक जुड़ गया!'
            : 'Fingerprint enrolled on this device!'
        );
      }
    } catch (err) {
      if (isWebAuthnPolicyError(err)) {
        setBioAvailability((prev) => ({
          ...prev,
          supported: false,
          canCreate: false,
          canGet: false,
          reason: prev.inIframe ? 'iframe_blocked' : 'policy_blocked',
        }));
      }
      const friendly = getBiometricErrorMessage(err, lang);
      setBioError(friendly);
      onToast(friendly);
    } finally {
      setBioBusy(false);
    }
  };

  const handleTestBio = async () => {
    setBioBusy(true);
    setBioError('');
    try {
      const ok = await verifyLockerBiometric(garageId, actorUid);
      if (ok) {
        onToast(
          lang === 'hi'
            ? 'फिंगरप्रिंट सफलतापूर्वक सत्यापित हुआ!'
            : 'Fingerprint verified successfully!'
        );
      }
    } catch (err) {
      if (isWebAuthnPolicyError(err)) {
        setBioAvailability((prev) => ({
          ...prev,
          supported: false,
          canCreate: false,
          canGet: false,
          reason: prev.inIframe ? 'iframe_blocked' : 'policy_blocked',
        }));
      }
      const friendly = getBiometricErrorMessage(err, lang);
      setBioError(friendly);
      onToast(friendly);
    } finally {
      setBioBusy(false);
    }
  };

  const handleCopyAppUrl = async () => {
    try {
      if (navigator.clipboard?.writeText && appUrl) {
        await navigator.clipboard.writeText(appUrl);
      } else {
        const input = document.createElement('textarea');
        input.value = appUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiedLink(true);
      onToast(lang === 'hi' ? 'ऐप लिंक कॉपी हो गया।' : 'App link copied.');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onToast(lang === 'hi' ? 'लिंक कॉपी नहीं हो सका।' : 'Could not copy link.');
    }
  };

  const handleRemoveBio = () => {
    clearLockerBiometric(garageId, actorUid);
    setBioEnrolled(false);
    onToast(
      lang === 'hi'
        ? 'इस डिवाइस से फिंगरप्रिंट हटा दिया गया।'
        : 'Fingerprint removed from this device.'
    );
  };

  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <SettingsSubHeader
          title={lang === 'hi' ? 'पेमेंट लॉकर सेटिंग' : 'Payment Locker Settings'}
          backLabel={lang === 'hi' ? 'वापस' : 'Back'}
          onBack={onBack}
          onClose={onClose}
        />
        <SettingsCard
          icon={Lock}
          iconTone="amber"
          title={lang === 'hi' ? 'केवल Admin अनुमति' : 'Admin Only Setting'}
        >
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {lang === 'hi'
              ? 'पेमेंट लॉकर की सेटिंग्स, PIN और लॉक प्रकार केवल गैराज Admin ही बदल सकते हैं। अगर आपको लॉकर खोलने की अनुमति मिली है, तो डैशबोर्ड पर Admin द्वारा दिए गए PIN से अनलॉक करें।'
              : 'Only the Garage Admin can configure the Payment Locker, PIN, or lock type. If you have access, unlock on the Dashboard using the Admin PIN.'}
          </p>
        </SettingsCard>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-6">
      <SettingsSubHeader
        title={lang === 'hi' ? 'पेमेंट लॉकर (Payment Locker)' : 'Payment Locker Settings'}
        subtitle={
          lang === 'hi'
            ? 'डैशबोर्ड की बिलिंग, कलेक्शन और बकाया राशि को PIN व फिंगरप्रिंट से सुरक्षित रखें।'
            : 'Protect Dashboard billing, collection & due amounts with PIN and Fingerprint.'
        }
        backLabel={lang === 'hi' ? 'वापस' : 'Back'}
        onBack={onBack}
        onClose={onClose}
      />

      {/* Master On / Off Card */}
      <SettingsCard
        icon={Lock}
        iconTone={config.enabled ? 'emerald' : 'slate'}
        title={lang === 'hi' ? 'पेमेंट लॉकर चालू / बंद (ON / OFF)' : 'Payment Locker ON / OFF'}
        description={
          lang === 'hi'
            ? 'ON रहने पर लॉकर अनलॉक किए बिना कोई भी पेमेंट राशि डैशबोर्ड पर नहीं दिखेगी।'
            : 'When ON, Dashboard payment totals & quick-button amounts stay hidden until unlocked.'
        }
        badge={
          <StatusBadge tone={config.enabled ? 'green' : 'slate'}>
            {config.enabled ? 'ON' : 'OFF'}
          </StatusBadge>
        }
      >
        <div className="flex items-center justify-between gap-4">
          <div className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
            {config.enabled
              ? isUnlocked
                ? lang === 'hi'
                  ? 'स्थिति: अभी अनलॉक है'
                  : 'Status: Currently Unlocked'
                : lang === 'hi'
                ? 'स्थिति: अभी लॉक है (सुरक्षित)'
                : 'Status: Currently Locked (Protected)'
              : lang === 'hi'
              ? 'लॉकर बंद है — सभी राशि सामान्य रूप से दिखती हैं'
              : 'Locker is OFF — amounts display normally'}
          </div>
          <SettingsToggle
            checked={config.enabled}
            disabled={saving}
            onChange={handleToggleEnabled}
            ariaLabel="Toggle Payment Locker"
          />
        </div>

        {config.enabled && isUnlocked && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onLockNow}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-bold cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-950"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'अभी लॉक करें' : 'Lock Now'}</span>
            </button>
          </div>
        )}
      </SettingsCard>

      {/* Lock Type Selector */}
      <SettingsCard
        icon={Fingerprint}
        iconTone="purple"
        title={lang === 'hi' ? 'लॉक प्रकार (Lock Type)' : 'Lock Type'}
        description={
          lang === 'hi'
            ? 'चुनें कि Admin लॉकर कैसे खोलेगा। अनुमति प्राप्त स्टाफ/मैनेजर हमेशा सिर्फ Admin के PIN से ही खोल पाएंगे।'
            : 'Choose how Admin unlocks the Locker. Authorized staff/managers can ONLY use Admin’s PIN.'
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              {
                id: 'pin' as LockerLockType,
                title: lang === 'hi' ? 'सिर्फ PIN' : 'PIN Only',
                desc: lang === 'hi' ? '4–6 अंकों का PIN' : '4–6 digit PIN',
              },
              {
                id: 'fingerprint' as LockerLockType,
                title: lang === 'hi' ? 'फिंगरप्रिंट (Admin)' : 'Fingerprint (Admin)',
                desc: lang === 'hi' ? 'PIN बैकअप साथ' : 'PIN as fallback',
              },
              {
                id: 'pin_and_fingerprint' as LockerLockType,
                title: lang === 'hi' ? 'PIN + फिंगरप्रिंट' : 'PIN + Fingerprint',
                desc: lang === 'hi' ? 'दोनों विकल्प उपलब्ध' : 'Either method works',
              },
            ] as const
          ).map((opt) => {
            const active = config.lockType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={saving}
                onClick={() => handleChangeLockType(opt.id)}
                className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 hover:border-blue-300'
                }`}
              >
                <div className="text-xs sm:text-sm font-bold">{opt.title}</div>
                <div className="mt-0.5 text-[11px] opacity-75">{opt.desc}</div>
              </button>
            );
          })}
        </div>

        {/* Device Fingerprint Enrollment */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Fingerprint className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                {lang === 'hi'
                  ? 'इस डिवाइस पर फिंगरप्रिंट लॉक'
                  : 'Device Fingerprint Setup'}
              </span>
            </div>
            <StatusBadge
              tone={
                bioEnrolled
                  ? 'green'
                  : bioSupported
                  ? 'amber'
                  : bioPolicyBlocked
                  ? 'amber'
                  : 'slate'
              }
            >
              {bioEnrolled
                ? lang === 'hi'
                  ? 'सेट है'
                  : 'Ready'
                : bioSupported
                ? lang === 'hi'
                  ? 'सेट नहीं'
                  : 'Not Set'
                : bioPolicyBlocked
                ? lang === 'hi'
                  ? 'नए टैब में खोलें'
                  : 'Open Full App'
                : lang === 'hi'
                ? 'उपलब्ध नहीं'
                : 'Unsupported'}
            </StatusBadge>
          </div>

          {bioPolicyBlocked ? (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 p-3 space-y-2.5">
              <p className="text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
                {lang === 'hi'
                  ? 'प्रीव्यू विंडो (iframe) में ब्राउज़र सुरक्षा नीति की वजह से Fingerprint ब्लॉक रहता है। फोन के असली फिंगरप्रिंट सेंसर से लॉक सेट करने के लिए ऐप को सीधे नए Chrome टैब में खोलें या मोबाइल पर इंस्टॉल (PWA) करें। तब तक PIN लॉक पूरी तरह काम करेगा।'
                  : 'Browser security policy blocks Fingerprint inside this preview window. To register and use your phone’s Fingerprint sensor, open this app directly in a new Chrome tab or install it as an app (PWA). PIN lock works everywhere right now.'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {appUrl && (
                  <a
                    href={appUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-[11px] font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{lang === 'hi' ? 'नए टैब में खोलें' : 'Open in New Tab'}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleCopyAppUrl}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-semibold cursor-pointer hover:bg-amber-100/60 dark:hover:bg-amber-950"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>
                    {copiedLink
                      ? lang === 'hi'
                        ? 'कॉपी हो गया'
                        : 'Copied'
                      : lang === 'hi'
                      ? 'ऐप लिंक कॉपी करें'
                      : 'Copy App Link'}
                  </span>
                </button>
              </div>
            </div>
          ) : !bioSupported ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {lang === 'hi'
                ? 'इस ब्राउज़र/डिवाइस पर फिंगरप्रिंट सेंसर उपलब्ध नहीं है। आप सुरक्षित रूप से PIN से लॉकर चला सकते हैं।'
                : 'Platform fingerprint/biometric sensor is not available in this browser/device. PIN lock works everywhere.'}
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {!bioEnrolled ? (
                <button
                  type="button"
                  disabled={bioBusy}
                  onClick={handleEnrollBio}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Fingerprint className="w-4 h-4" />
                  <span>
                    {lang === 'hi' ? 'फिंगरप्रिंट जोड़ें' : 'Register Fingerprint'}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={bioBusy}
                    onClick={handleTestBio}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{lang === 'hi' ? 'टेस्ट करें' : 'Test'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={bioBusy}
                    onClick={handleRemoveBio}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{lang === 'hi' ? 'हटाएं' : 'Remove'}</span>
                  </button>
                </>
              )}
            </div>
          )}

          {!bioPolicyBlocked && bioError && (
            <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
              {bioError}
            </p>
          )}
        </div>
      </SettingsCard>

      {/* Auto-Lock vs Manual Lock Behavior */}
      <SettingsCard
        icon={Clock}
        iconTone="blue"
        title={lang === 'hi' ? 'लॉक / अनलॉक मोड (Manual / Auto)' : 'Lock Behavior (Manual / Auto)'}
        description={
          lang === 'hi'
            ? 'तय करें कि अनलॉक होने के बाद लॉकर मैनुअली लॉक हो या अपने आप।'
            : 'Choose whether the Locker locks manually or automatically.'
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              {
                id: 'manual' as LockerAutoLockMode,
                title: lang === 'hi' ? 'मैनुअल (Manual)' : 'Manual',
                desc:
                  lang === 'hi'
                    ? 'जब आप Lock दबाएं या लॉगआउट करें तभी लॉक होगा'
                    : 'Stays unlocked until you tap Lock or log out',
              },
              {
                id: 'on_leave' as LockerAutoLockMode,
                title: lang === 'hi' ? 'ऐप छोड़ते ही ऑटो-लॉक' : 'Auto on Leave',
                desc:
                  lang === 'hi'
                    ? 'स्क्रीन बदलने या ऐप बंद करते ही लॉक'
                    : 'Locks immediately when switching tab/app',
              },
              {
                id: 'timer' as LockerAutoLockMode,
                title: lang === 'hi' ? 'ऑटो-लॉक टाइमर' : 'Auto Timer',
                desc:
                  lang === 'hi'
                    ? 'निश्चित समय बाद अपने-आप लॉक'
                    : 'Locks automatically after inactivity',
              },
            ] as const
          ).map((opt) => {
            const active = config.autoLockMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={saving}
                onClick={() => handleChangeAutoLockMode(opt.id)}
                className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 hover:border-blue-300'
                }`}
              >
                <div className="text-xs sm:text-sm font-bold">{opt.title}</div>
                <div className="mt-0.5 text-[11px] opacity-75">{opt.desc}</div>
              </button>
            );
          })}
        </div>

        {config.autoLockMode === 'timer' && (
          <div className="pt-2 space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'hi' ? 'कितने मिनट बाद ऑटो-लॉक हो:' : 'Auto-lock after inactivity:'}
            </div>
            <div className="flex flex-wrap gap-2">
              {TIMER_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={saving}
                  onClick={() => handleChangeTimer(m)}
                  className={`h-9 px-3.5 rounded-xl border text-xs font-bold cursor-pointer tabular-nums ${
                    config.autoLockMinutes === m
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : 'bg-white dark:bg-[#0B0F19] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                  }`}
                >
                  {m} {lang === 'hi' ? 'मिनट' : 'min'}
                </button>
              ))}
            </div>
          </div>
        )}
      </SettingsCard>

      {/* Set / Change Locker PIN */}
      <SettingsCard
        icon={KeyRound}
        iconTone="amber"
        title={
          hasPin
            ? lang === 'hi'
              ? 'लॉकर PIN बदलें'
              : 'Change Locker PIN'
            : lang === 'hi'
            ? 'लॉकर PIN सेट करें'
            : 'Set Locker PIN'
        }
        description={
          lang === 'hi'
            ? '4 से 6 अंकों का गुप्त PIN सेट करें। यह PIN सुरक्षित रूप से एन्क्रिप्ट (SHA-256) होकर सेव होता है।'
            : 'Set a 4–6 digit secret PIN stored as a salted SHA-256 hash.'
        }
        badge={
          <StatusBadge tone={hasPin ? 'green' : 'amber'}>
            {hasPin
              ? lang === 'hi'
                ? 'PIN सेट है'
                : 'PIN Set'
              : lang === 'hi'
              ? 'सेट नहीं'
              : 'Not Set'}
          </StatusBadge>
        }
      >
        <form onSubmit={handleSavePin} className="space-y-3">
          {pinError && (
            <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {pinError}
            </div>
          )}

          {hasPin && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {lang === 'hi' ? 'मौजूदा PIN' : 'Current PIN'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••"
                className={`${inpClass} font-mono tracking-[0.35em]`}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {lang === 'hi' ? 'नया PIN (4–6 अंक)' : 'New PIN (4–6 digits)'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••"
                className={`${inpClass} font-mono tracking-[0.35em]`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {lang === 'hi' ? 'PIN दोबारा दर्ज करें' : 'Confirm PIN'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••"
                className={`${inpClass} font-mono tracking-[0.35em]`}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="submit"
              disabled={saving || newPin.length < 4 || newPin !== confirmPin}
              className="h-10 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              {hasPin
                ? lang === 'hi'
                  ? 'PIN बदलें'
                  : 'Update PIN'
                : lang === 'hi'
                ? 'PIN सेव करें'
                : 'Save PIN'}
            </button>

            {hasPin && (
              <button
                type="button"
                onClick={() => setForgotModalOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <MailCheck className="w-3.5 h-3.5" />
                <span>
                  {lang === 'hi'
                    ? 'PIN भूल गए? ईमेल से रीसेट करें'
                    : 'Forgot PIN? Reset via Email'}
                </span>
              </button>
            )}
          </div>
        </form>
      </SettingsCard>

      {/* Security Summary */}
      <SettingsCard
        icon={ShieldCheck}
        iconTone="emerald"
        title={lang === 'hi' ? 'सुरक्षा जानकारी' : 'Security Overview'}
      >
        <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-4">
          <li>
            {lang === 'hi'
              ? 'लॉक रहने पर Today’s Billing, Today’s Collection, Today’s Due, Total Due, General Dues, Dealer Due, Dues/General/Dealer बटन की राशि, चार्ट और बिल कॉलम छिपे रहते हैं।'
              : 'While locked, all 6 Payment Locker cards, quick-button amounts, trend chart, and bill/due columns stay hidden.'}
          </li>
          <li>
            {lang === 'hi'
              ? '5 बार गलत PIN डालने पर लॉकर अपने-आप 30 सेकंड के लिए लॉक हो जाता है (लगातार गलतियों पर 5 मिनट तक)।'
              : 'After 5 wrong PIN attempts, entry pauses automatically (30s to 5m lockout).'}
          </li>
          <li>
            {lang === 'hi'
              ? 'किस स्टाफ/मैनेजर को लॉकर खोलने की अनुमति हो, यह "स्टाफ और अनुमतियाँ" सेटिंग में जाकर सेट करें — स्टाफ अपना निजी PIN नहीं बना सकता, वह सिर्फ Admin का PIN उपयोग करेगा।'
              : 'Grant Locker access per staff member in Staff & Permissions. Staff can only use Admin’s PIN (never their own personal PIN).'}
          </li>
        </ul>
      </SettingsCard>

      <PaymentLockerModal
        open={forgotModalOpen}
        lang={lang}
        garageId={garageId}
        actorUid={actorUid}
        actorEmail={actorEmail}
        isAdmin={isAdmin}
        config={config}
        initialView="forgot"
        onClose={() => setForgotModalOpen(false)}
        onUnlocked={onUnlocked}
        onConfigUpdated={onConfigUpdated}
        onToast={onToast}
      />
    </div>
  );
};
