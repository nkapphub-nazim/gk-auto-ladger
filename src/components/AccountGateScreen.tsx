import React, { useState } from 'react';
import {
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { InfoButton } from './InfoButton';
import { signOutUser } from '../lib/firebase';
import {
  lookupJoinCodeStatus,
  registerAdminAccount,
  registerStaffAccountByJoinCode,
  resubmitRejectedAdminAccount,
} from '../lib/accountStore';
import { DEFAULT_PLATFORM_CONFIG } from '../lib/billingStore';
import { looksLikeJoinCode, normalizeJoinCode } from '../lib/permissions';
import type { AccountRole, AppAccount, Language, PlatformConfig } from '../types/garage';
import { FormLegend, RequiredMark } from './FormFieldHelpers';

const EMBLEM_IMG = '/pwa-192x192.png';

function toWaDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

interface OnboardingGateProps {
  user: User;
  lang: Language;
  defaultRole?: AccountRole;
  defaultGarageName?: string;
  defaultJoinCode?: string;
  defaultDisplayName?: string;
  initialError?: string;
  onComplete: (account: AppAccount) => void;
}

/**
 * Shown to newly signed-in Google / Mobile OTP / Email users who do not yet have
 * an appAccounts/{uid} registry record. Enforces explicit Admin vs User (Staff) choice
 * and strictly 1 Admin per Garage.
 */
export const AccountOnboardingScreen: React.FC<OnboardingGateProps> = ({
  user,
  lang,
  defaultRole = 'admin',
  defaultGarageName = '',
  defaultJoinCode = '',
  defaultDisplayName = '',
  initialError = '',
  onComplete,
}) => {
  const [role, setRole] = useState<AccountRole>(defaultRole);
  const [displayName, setDisplayName] = useState(
    defaultDisplayName || user.displayName || user.email?.split('@')[0] || ''
  );
  const [garageName, setGarageName] = useState(defaultGarageName || '');
  const [joinCode, setJoinCode] = useState(defaultJoinCode || '');
  const [verifiedGarage, setVerifiedGarage] = useState<{ garageName: string; code: string } | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(initialError);

  const handleCheckCode = async () => {
    setError('');
    setVerifiedGarage(null);
    const code = normalizeJoinCode(joinCode);
    if (code.length < 4) {
      setError(
        lang === 'hi'
          ? 'कृपया सही Garage Join Code दर्ज करें।'
          : 'Please enter a valid Garage Join Code.'
      );
      return;
    }
    setCheckingCode(true);
    try {
      const res = await lookupJoinCodeStatus(code);
      if (res.status === 'used') {
        setError(
          lang === 'hi'
            ? 'यह Join Code पहले ही उपयोग हो चुका है। कृपया अपने गैराज Admin से नया Join Code मांगें।'
            : 'This Join Code has already been used. Please ask your Garage Admin for a new Join Code.'
        );
        return;
      }
      if (res.status !== 'valid') {
        setError(
          lang === 'hi'
            ? 'यह Join Code अमान्य है। अपने गैराज Admin से सही कोड लें।'
            : 'This Join Code is invalid. Please check with your Garage Admin.'
        );
        return;
      }
      setVerifiedGarage({ garageName: res.record.garageName, code: res.record.code });
    } finally {
      setCheckingCode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!displayName.trim()) {
      setError(lang === 'hi' ? 'कृपया अपना नाम दर्ज करें।' : 'Please enter your name.');
      return;
    }
    setSubmitting(true);
    try {
      if (role === 'admin') {
        if (!garageName.trim()) {
          setError(
            lang === 'hi' ? 'कृपया अपने गैराज का नाम दर्ज करें।' : 'Please enter your garage name.'
          );
          setSubmitting(false);
          return;
        }
        if (looksLikeJoinCode(garageName)) {
          setError(
            lang === 'hi'
              ? 'यह एक Join Code जैसा लग रहा है। अगर आप स्टाफ हैं तो ऊपर "User (स्टाफ)" चुनें, या अपने असली गैराज का नाम दर्ज करें।'
              : 'This looks like a Staff Join Code. If you are joining as staff, select "User (Staff)" above — otherwise enter your real Garage Name.'
          );
          setSubmitting(false);
          return;
        }
        const created = await registerAdminAccount(user, {
          garageName: garageName.trim(),
          displayName: displayName.trim(),
        });
        onComplete(created);
      } else {
        const code = normalizeJoinCode(joinCode);
        if (code.length < 4) {
          setError(
            lang === 'hi'
              ? 'कृपया अपने गैराज Admin से मिला Join Code दर्ज करें।'
              : 'Please enter the Join Code provided by your Garage Admin.'
          );
          setSubmitting(false);
          return;
        }
        const created = await registerStaffAccountByJoinCode(user, {
          joinCode: code,
          displayName: displayName.trim(),
        });
        onComplete(created);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'JOIN_CODE_ALREADY_USED') {
        setError(
          lang === 'hi'
            ? 'यह Join Code पहले ही उपयोग हो चुका है। कृपया अपने गैराज Admin से नया Join Code मांगें।'
            : 'This Join Code has already been used. Please ask your Garage Admin for a new Join Code.'
        );
      } else if (msg === 'INVALID_JOIN_CODE') {
        setError(
          lang === 'hi'
            ? 'यह Join Code गलत या बंद है। कृपया Admin से नया कोड मांगें।'
            : 'Invalid or inactive Join Code. Please request a new code from your Garage Admin.'
        );
      } else {
        setError(
          lang === 'hi'
            ? 'अकाउंट रजिस्टर करने में समस्या आई। कृपया पुनः प्रयास करें।'
            : 'Could not complete account setup. Please try again.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-[#0B0F19] flex items-center justify-center p-4 pt-safe pb-safe">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
        <div className="bg-blue-700 px-6 py-5 flex items-center gap-3.5 text-white">
          <img
            src={EMBLEM_IMG}
            alt="GK Auto Ledger"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-xl object-cover border border-white/30 shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold tracking-tight">
              {lang === 'hi' ? 'अकाउंट सेटअप' : 'Complete Account Setup'}
            </h1>
            <p className="text-xs text-blue-100 truncate">
              {user.email || user.phoneNumber || user.displayName}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          <FormLegend lang={lang} />
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              {lang === 'hi' ? 'आप किस प्रकार का अकाउंट बना रहे हैं?' : 'Select Account Type'}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setRole('admin');
                  setError('');
                }}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  role === 'admin'
                    ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-100 ring-1 ring-blue-700'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-700 dark:text-slate-300'
                }`}
              >
                <ShieldCheck className="w-5 h-5 mb-1.5 text-blue-700 dark:text-blue-400" />
                <div className="text-xs font-bold">
                  {lang === 'hi' ? 'Admin (गैराज मालिक)' : 'Admin (Owner)'}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {lang === 'hi' ? '1 गैराज = 1 Admin' : '1 Garage = 1 Admin'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRole('user');
                  setError('');
                }}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  role === 'user'
                    ? 'border-purple-700 bg-purple-50 dark:bg-purple-950/50 text-purple-900 dark:text-purple-100 ring-1 ring-purple-700'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-700 dark:text-slate-300'
                }`}
              >
                <Users className="w-5 h-5 mb-1.5 text-purple-700 dark:text-purple-400" />
                <div className="text-xs font-bold">
                  {lang === 'hi' ? 'User (स्टाफ / सदस्य)' : 'User (Staff)'}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {lang === 'hi' ? 'Join Code से जुड़ें' : 'Join via Garage Code'}
                </div>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {lang === 'hi' ? 'आपका पूरा नाम' : 'Full Name'}<RequiredMark />
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={lang === 'hi' ? 'जैसे: रमेश शर्मा' : 'e.g. Ramesh Sharma'}
              className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {role === 'admin' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {lang === 'hi' ? 'गैराज का नाम' : 'Garage Name'}<RequiredMark />
              </label>
              <input
                type="text"
                required
                value={garageName}
                onChange={(e) => setGarageName(e.target.value)}
                placeholder={lang === 'hi' ? 'जैसे: श्री राम कार गैराज' : 'e.g. Shree Ram Car Garage'}
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3.5 text-sm text-slate-900 dark:text-slate-100"
              />
              <p className="mt-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 leading-relaxed">
                {lang === 'hi'
                  ? 'रजिस्ट्रेशन के तुरंत बाद आपका फ्री ट्रायल व स्थायी Admin ID चालू हो जाएगी। हर गैराज में केवल 1 Admin रहेगा।'
                  : 'Your Free Trial and permanent Admin ID start immediately after signup — no approval wait. Strictly 1 Admin per garage.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>
                  {lang === 'hi' ? 'गैराज Join Code' : 'Garage Join Code'}<RequiredMark />
                </span>
                <InfoButton
                  lang={lang}
                  title={
                    lang === 'hi'
                      ? 'गैराज Join Code क्या है और कहाँ से मिलेगा?'
                      : 'What is Garage Join Code & where to get it?'
                  }
                  body={
                    lang === 'hi'
                      ? 'यह एक विशेष सुरक्षा कोड है जो आपके स्टाफ खाते को सीधे आपके मालिक (Garage Admin) के गैराज डेटाबेस से जोड़ता है। बिना सही Join Code के आप स्टाफ के रूप में रजिस्टर नहीं कर सकते।'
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
                          'Admin अपने ऐप में लॉगिन करें और नीचे/ऊपर दिए "Menu (मेन्यू)" पर टैप करें।',
                          '"सेटिंग्स (Settings)" खोलें।',
                          '"स्टाफ और अनुमतियाँ" (Staff & Permissions) पर जाएं।',
                          '"टीम व अधिकार" टैब में ऊपर ही "स्टाफ Join Code" दिखेगा — वहाँ से "कॉपी" बटन दबाकर ले लें।',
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
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(normalizeJoinCode(e.target.value));
                    setVerifiedGarage(null);
                  }}
                  placeholder="GK-XXXXXX"
                  className="flex-1 h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3.5 text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 uppercase"
                />
                <button
                  type="button"
                  disabled={checkingCode}
                  onClick={handleCheckCode}
                  className="px-3.5 h-11 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  {checkingCode ? '...' : lang === 'hi' ? 'जांचें' : 'Verify'}
                </button>
              </div>
              {verifiedGarage && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'hi' ? 'गैराज मिला:' : 'Garage found:'}{' '}
                    <strong>{verifiedGarage.garageName}</strong>
                  </span>
                </div>
              )}
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {lang === 'hi'
                  ? '1 Join Code से केवल 1 स्टाफ ही अकाउंट बना सकता है। उपयोग के बाद Admin का कोड अपने आप नया हो जाता है। स्टाफ अकाउंट के लिए केवल गैराज Admin की मंजूरी ज़रूरी है।'
                  : '1 Join Code can only be used by 1 staff member (auto-refreshes after use). Staff accounts only require Garage Admin approval.'}
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
          >
            {submitting
              ? lang === 'hi' ? 'सबमिट हो रहा है...' : 'Submitting...'
              : lang === 'hi' ? 'मंजूरी के लिए अनुरोध भेजें' : 'Submit for Approval'}
          </button>

          <button
            type="button"
            onClick={() => signOutUser()}
            className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {lang === 'hi' ? 'लॉगआउट' : 'Logout'}
          </button>
        </form>
      </div>
    </div>
  );
};

interface AccountStatusGateProps {
  account: AppAccount;
  lang: Language;
  platformConfig?: PlatformConfig;
  onRefresh: () => void;
  onResubmitted?: (updated: AppAccount) => void;
  refreshing?: boolean;
}

/**
 * Full-screen Pending Approval / Rejected / Blocked gate shown BEFORE any garage data loads.
 */
export const AccountStatusGateScreen: React.FC<AccountStatusGateProps> = ({
  account,
  lang,
  platformConfig,
  onRefresh,
  onResubmitted,
  refreshing = false,
}) => {
  const cfg = platformConfig || DEFAULT_PLATFORM_CONFIG;
  const supportName = (cfg.supportName || '').trim();
  const supportEmail = (cfg.supportEmail || '').trim();
  const supportPhone = (cfg.supportPhone || '').trim();
  const supportWhatsapp = (cfg.supportWhatsapp || supportPhone || '').trim();
  const waDigits = toWaDigits(supportWhatsapp);
  const waMsg = encodeURIComponent(
    lang === 'hi'
      ? `नमस्ते${supportName ? ` ${supportName}` : ''}, मेरे GK Auto Ledger अकाउंट (${account.email || account.phone || account.displayName}) के लिए सहायता चाहिए।`
      : `Hello${supportName ? ` ${supportName}` : ''}, I need support for my GK Auto Ledger account (${account.email || account.phone || account.displayName}).`
  );

  const [showReapplyForm, setShowReapplyForm] = useState(false);
  const [reDisplayName, setReDisplayName] = useState(account.displayName || '');
  const [reGarageName, setReGarageName] = useState(account.garageName || '');
  const [reSubmitting, setReSubmitting] = useState(false);
  const [reError, setReError] = useState('');

  const isBlocked = account.status === 'blocked';
  const isRejected = account.status === 'rejected';
  const waitingForGarageAdmin =
    account.role === 'user' && !account.garageApproved && !isBlocked && !isRejected;

  const handleResubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReError('');
    if (!reDisplayName.trim() || !reGarageName.trim()) {
      setReError(
        lang === 'hi'
          ? 'कृपया अपना नाम और गैराज का नाम दोनों दर्ज करें।'
          : 'Please enter both your name and garage name.'
      );
      return;
    }
    setReSubmitting(true);
    try {
      const updated = await resubmitRejectedAdminAccount(account, {
        displayName: reDisplayName.trim(),
        garageName: reGarageName.trim(),
      });
      setShowReapplyForm(false);
      onResubmitted?.(updated);
    } catch {
      setReError(
        lang === 'hi'
          ? 'अनुरोध दोबारा भेजने में समस्या आई। कृपया पुनः प्रयास करें।'
          : 'Could not resubmit your account request. Please try again.'
      );
    } finally {
      setReSubmitting(false);
    }
  };

  if (isRejected) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 dark:bg-[#0B0F19] flex items-center justify-center p-4 pt-safe pb-safe">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-rose-200 dark:border-rose-900 shadow-2xl overflow-hidden">
          <div className="bg-rose-700 px-6 py-6 text-center text-white">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center mb-3">
              <XCircle className="w-8 h-8" />
            </div>
            <h1 className="text-xl font-extrabold tracking-tight">
              {lang === 'hi' ? 'अकाउंट अनुरोध अस्वीकार (Rejected)' : 'Account Request Rejected'}
            </h1>
            <p className="text-xs text-rose-100 mt-1.5 leading-relaxed">
              {lang === 'hi'
                ? 'आपका Admin अकाउंट अनुरोध Super Admin द्वारा अस्वीकार कर दिया गया है। दोबारा अनुरोध भेजने के लिए कृपया अपना अकाउंट फिर से बनाएं।'
                : 'Your Admin account request was rejected by the Super Admin. Please create your account again to submit a new request.'}
            </p>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            {account.statusNote && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-200">
                <div className="font-bold mb-0.5">
                  {lang === 'hi' ? 'Super Admin संदेश:' : 'Reason from Super Admin:'}
                </div>
                <div>{account.statusNote}</div>
              </div>
            )}

            {!showReapplyForm ? (
              <>
                <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">{lang === 'hi' ? 'ईमेल / मोबाइल' : 'Email / Phone'}</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {account.email || account.phone || '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">{lang === 'hi' ? 'गैराज' : 'Garage'}</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {account.garageName || '—'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowReapplyForm(true)}
                  className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  {lang === 'hi' ? 'दोबारा अकाउंट बनाएं (Re-create Account)' : 'Create Account Again'}
                </button>

                <button
                  type="button"
                  onClick={() => signOutUser()}
                  className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  {lang === 'hi' ? 'ठीक है / लॉगआउट करें' : 'OK / Back to Login'}
                </button>
              </>
            ) : (
              <form onSubmit={handleResubmit} className="space-y-3">
                <FormLegend lang={lang} />
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'hi' ? 'आपका पूरा नाम' : 'Full Name'}<RequiredMark />
                  </label>
                  <input
                    type="text"
                    required
                    value={reDisplayName}
                    onChange={(e) => setReDisplayName(e.target.value)}
                    className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3.5 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'hi' ? 'गैराज का नाम' : 'Garage Name'}<RequiredMark />
                  </label>
                  <input
                    type="text"
                    required
                    value={reGarageName}
                    onChange={(e) => setReGarageName(e.target.value)}
                    className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3.5 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                {reError && (
                  <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                    {reError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={reSubmitting}
                  className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
                >
                  {reSubmitting
                    ? lang === 'hi' ? 'अनुरोध भेजा जा रहा है...' : 'Submitting...'
                    : lang === 'hi' ? 'नया अनुरोध Super Admin को भेजें' : 'Submit New Request'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowReapplyForm(false)}
                  className="w-full h-9 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {lang === 'hi' ? 'वापस जाएं' : 'Back'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-slate-50 dark:bg-[#0B0F19] flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-md min-w-0 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
        <div
          className={`px-5 py-6 text-center text-white ${
            isBlocked ? 'bg-red-700' : waitingForGarageAdmin ? 'bg-purple-700' : 'bg-amber-600'
          }`}
        >
          <div className="w-12 h-12 sm:w-14 sm:h-14 mx-auto rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center mb-3">
            {isBlocked ? (
              <Ban className="w-6 h-6 sm:w-7 sm:h-7" />
            ) : waitingForGarageAdmin ? (
              <UserCheck className="w-6 h-6 sm:w-7 sm:h-7" />
            ) : (
              <Clock className="w-6 h-6 sm:w-7 sm:h-7" />
            )}
          </div>
          <h1 className="text-lg sm:text-xl font-extrabold tracking-tight leading-snug break-words">
            {isBlocked
              ? lang === 'hi' ? 'अकाउंट ब्लॉक / सस्पेंड किया गया' : 'Account Blocked / Suspended'
              : waitingForGarageAdmin
              ? lang === 'hi' ? 'गैराज Admin की मंजूरी बाकी है' : 'Awaiting Garage Admin Approval'
              : lang === 'hi' ? 'मंजूरी लंबित है (Pending Approval)' : 'Account Pending Approval'}
          </h1>
          <p className="text-xs text-white/90 mt-1.5 leading-relaxed break-words">
            {isBlocked
              ? lang === 'hi'
                ? 'आपके अकाउंट को Super Admin द्वारा रोका गया है। सहायता के लिए नीचे संपर्क करें।'
                : 'Your account has been suspended by the Super Admin. Contact support below.'
              : waitingForGarageAdmin
              ? lang === 'hi'
                ? 'आपका स्टाफ अकाउंट बन गया है। कृपया अपने गैराज Admin से आपको जोड़ने/Approve करने के लिए कहें।'
                : 'Your staff account is registered. Please ask your Garage Admin to approve your access.'
              : lang === 'hi'
              ? 'नया Admin अकाउंट बनाने के लिए धन्यवाद! Super Admin की मंजूरी मिलने के बाद आप ऐप का पूरा उपयोग कर पाएंगे।'
              : 'Thanks for registering! You can access the garage once the Super Admin approves your Admin account.'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Account Info Summary */}
          <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-start justify-between gap-3">
              <span className="text-slate-500 shrink-0">{lang === 'hi' ? 'नाम' : 'Name'}</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 text-right break-words min-w-0">
                {account.displayName || '—'}
              </span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <span className="text-slate-500 shrink-0">{lang === 'hi' ? 'ईमेल / मोबाइल' : 'Email / Phone'}</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 text-right break-all min-w-0">
                {account.email || account.phone || '—'}
              </span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <span className="text-slate-500 shrink-0">{lang === 'hi' ? 'भूमिका (Role)' : 'Role'}</span>
              <span className="inline-flex items-center gap-1 font-bold text-blue-700 dark:text-blue-400 text-right">
                {account.role === 'admin' ? <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> : <Users className="w-3.5 h-3.5 shrink-0" />}
                <span>{account.role === 'admin' ? 'Admin (Owner)' : 'User (Staff)'}</span>
              </span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <span className="text-slate-500 shrink-0">{lang === 'hi' ? 'गैराज' : 'Garage'}</span>
              <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-100 text-right min-w-0 break-words">
                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{account.garageName || '—'}</span>
              </span>
            </div>
            {account.joinCodeUsed && (
              <div className="flex items-start justify-between gap-3">
                <span className="text-slate-500 shrink-0">Join Code</span>
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800 dark:text-slate-200">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  {account.joinCodeUsed}
                </span>
              </div>
            )}
            {account.statusNote && (
              <div className="pt-2 mt-1 border-t border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-bold text-slate-500 mb-0.5">
                  {lang === 'hi' ? 'Admin संदेश:' : 'Note from Admin:'}
                </div>
                <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed break-words">
                  {account.statusNote}
                </div>
              </div>
            )}
          </div>

          {/* Refresh Status */}
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{lang === 'hi' ? 'स्थिति जांचें / रिफ्रेश करें' : 'Check Status / Refresh'}</span>
          </button>

          {/* Dynamic Contact Support Card */}
          {(supportEmail || supportPhone || waDigits) && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F19] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {lang === 'hi' ? 'सहायता के लिए संपर्क करें' : 'Contact Support'}
                </span>
                {supportName && (
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                    {supportName}
                  </span>
                )}
              </div>

              {supportEmail && (
                <a
                  href={`mailto:${supportEmail}`}
                  className="flex items-center gap-2.5 rounded-lg border border-blue-200 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/35 px-3 py-2 text-xs font-mono font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-950/60 transition-colors min-w-0"
                >
                  <Mail className="w-4 h-4 shrink-0" />
                  <span className="truncate">{supportEmail}</span>
                </a>
              )}

              {(supportPhone || waDigits) && (
                <div className={`grid gap-2 ${supportPhone && waDigits ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {supportPhone && (
                    <a
                      href={`tel:${supportPhone.replace(/\s+/g, '')}`}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131A26] hover:bg-slate-100 dark:hover:bg-slate-800 px-2.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors min-w-0"
                    >
                      <Phone className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                      <span className="font-mono text-[11px] truncate">{supportPhone}</span>
                    </a>
                  )}
                  {waDigits && (
                    <a
                      href={`https://wa.me/${waDigits}?text=${waMsg}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 px-2.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 transition-colors min-w-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">WhatsApp</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => signOutUser()}
            className="w-full h-10 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>{lang === 'hi' ? 'लॉगआउट करें' : 'Logout'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
