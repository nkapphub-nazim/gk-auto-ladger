import React, { useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  CreditCard,
  LogOut,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { BillingAccount, Language, PlatformConfig } from '../types/garage';
import { computeRemainingTime } from '../lib/serverClock';

interface TrialOnboardingScreenProps {
  lang: Language;
  billing: BillingAccount;
  platformConfig: PlatformConfig;
  serverNowMs: number;
  onStartTrial: () => Promise<void>;
  onChoosePayNow: () => void;
  onSignOut: () => void;
  onToast: (msg: string) => void;
}

export const TrialOnboardingScreen: React.FC<TrialOnboardingScreenProps> = ({
  lang,
  billing,
  platformConfig,
  serverNowMs,
  onStartTrial,
  onChoosePayNow,
  onSignOut,
  onToast,
}) => {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const remaining = computeRemainingTime(billing.trialEndsMs, serverNowMs);
  const trialDays = billing.trialDaysGranted || platformConfig.defaultTrialDays || 14;
  const trialEndStr = billing.trialEndsMs
    ? new Date(billing.trialEndsMs).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '';

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(billing.adminId);
      setCopied(true);
      onToast(lang === 'hi' ? 'Admin ID कॉपी हो गया' : 'Admin ID copied');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast(billing.adminId);
    }
  };

  const handleStartTrial = async () => {
    setBusy(true);
    try {
      await onStartTrial();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-[#0B0F17] flex items-center justify-center p-4 pt-safe pb-safe">
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
        <div className="bg-gradient-to-br from-blue-600 to-indigo-700 px-6 py-6 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center shrink-0">
                <Sparkles className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold leading-tight">
                  {lang === 'hi' ? 'स्वागत है!' : 'Welcome to GK Auto Ledger'}
                </h1>
                <p className="text-xs text-blue-100 mt-0.5 truncate max-w-[260px]">
                  {billing.garageName}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
              title={lang === 'hi' ? 'लॉग आउट' : 'Sign Out'}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-5 rounded-2xl bg-white/12 border border-white/20 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-blue-100 font-semibold">
                {lang === 'hi' ? 'आपकी स्थायी Admin ID' : 'Your Permanent Admin ID'}
              </p>
              <p className="text-lg font-mono font-bold tracking-wider mt-0.5">
                {billing.adminId}
              </p>
            </div>
            <button
              type="button"
              onClick={copyId}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? (lang === 'hi' ? 'कॉपी हुआ' : 'Copied') : lang === 'hi' ? 'कॉपी' : 'Copy'}
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-4 flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                {lang === 'hi'
                  ? `${trialDays} दिन का फ्री ट्रायल तैयार है`
                  : `${trialDays}-Day Free Trial Is Ready`}
              </p>
              <p className="text-xs text-emerald-700 dark:text-emerald-300/90 mt-0.5">
                {lang === 'hi'
                  ? `शेष समय: ${remaining.labelHi}${trialEndStr ? ` (${trialEndStr} तक)` : ''}`
                  : `Remaining: ${remaining.labelEn}${trialEndStr ? ` (ends ${trialEndStr})` : ''}`}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {lang === 'hi'
              ? 'आपका गैराज खाता तुरंत उपयोग के लिए सक्रिय है। किसी भी अनुमोदन की प्रतीक्षा किए बिना अभी शुरू करें या भुगतान प्लान चुनें।'
              : 'Your garage account is active immediately — no approval wait required. Start your free trial now or request a payment QR to upgrade.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleStartTrial}
              disabled={busy}
              className="w-full py-3.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {busy
                ? lang === 'hi'
                  ? 'खुल रहा है...'
                  : 'Opening...'
                : lang === 'hi'
                ? 'फ्री ट्रायल शुरू करें'
                : 'Start Free Trial'}
            </button>
            <button
              type="button"
              onClick={onChoosePayNow}
              disabled={busy}
              className="w-full py-3.5 px-4 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              {lang === 'hi' ? 'अभी भुगतान करें' : 'Pay Now'}
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            <ShieldCheck className="w-4 h-4 text-blue-500 shrink-0" />
            <span>
              {lang === 'hi'
                ? 'ट्रायल समय सुरक्षित नेटवर्क घड़ी से जांचा जाता है। भुगतान QR सुरक्षा कारणों से Super Admin की अनुमति के बाद ही खुलता है।'
                : 'Trial duration is verified by network time. The payment QR stays hidden until unlocked by Super Admin.'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
