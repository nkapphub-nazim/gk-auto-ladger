import React from 'react';
import { AlertTriangle, Clock, CreditCard, XCircle } from 'lucide-react';
import type { BillingAccount, Language } from '../types/garage';
import { computeRemainingTime } from '../lib/serverClock';

interface BillingStatusBannerProps {
  lang: Language;
  billing: BillingAccount;
  serverNowMs: number;
  clockSkewDetected: boolean;
  onOpenPayment: () => void;
}

export const BillingStatusBanner: React.FC<BillingStatusBannerProps> = ({
  lang,
  billing,
  serverNowMs,
  clockSkewDetected,
  onOpenPayment,
}) => {
  const isPaid = billing.subscriptionStatus === 'ACTIVE_PAID';
  const targetEndMs = isPaid ? billing.paidEndsMs : billing.trialEndsMs;
  const remaining = computeRemainingTime(targetEndMs, serverNowMs);
  const showTrialBar = !isPaid || remaining.daysLeft <= 7;
  const underVerification = billing.latestReceiptStatus === 'under_verification';
  const rejected = billing.latestReceiptStatus === 'rejected';

  if (!clockSkewDetected && !underVerification && !rejected && !showTrialBar) {
    return null;
  }

  return (
    <div className="space-y-2 mb-3">
      {clockSkewDetected && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-3 py-2 flex items-center gap-2 text-xs text-rose-800 dark:text-rose-200">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span className="font-medium">
            {lang === 'hi'
              ? 'डिवाइस की घड़ी गलत है — नेटवर्क समय का उपयोग हो रहा है।'
              : 'Device clock mismatch — using network time.'}
          </span>
        </div>
      )}

      {underVerification && (
        <button
          type="button"
          onClick={onOpenPayment}
          className="w-full rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200 cursor-pointer hover:bg-amber-100/70 dark:hover:bg-amber-950/60 transition-colors"
        >
          <span className="flex items-center gap-2 font-semibold truncate">
            <Clock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            {lang === 'hi'
              ? 'भुगतान सत्यापन के अधीन है'
              : 'Payment Under Verification'}
          </span>
          <span className="text-[11px] underline shrink-0">
            {lang === 'hi' ? 'देखें' : 'View'}
          </span>
        </button>
      )}

      {rejected && (
        <button
          type="button"
          onClick={onOpenPayment}
          className="w-full rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-3 py-2 flex items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-200 cursor-pointer hover:bg-rose-100/70 dark:hover:bg-rose-950/60 transition-colors"
        >
          <span className="flex items-center gap-2 font-semibold truncate">
            <XCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            {lang === 'hi'
              ? 'भुगतान रसीद अस्वीकृत — दोबारा भेजें'
              : 'Receipt rejected — please re-upload'}
          </span>
          <span className="text-[11px] underline shrink-0">
            {lang === 'hi' ? 'सुधारें' : 'Retry'}
          </span>
        </button>
      )}

      {showTrialBar && !underVerification && (
        <div
          className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
            remaining.daysLeft <= 3
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
              : 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/60 text-blue-900 dark:text-blue-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="font-semibold truncate">
              {isPaid
                ? lang === 'hi'
                  ? `प्लान समाप्ति: ${remaining.labelHi}`
                  : `Plan renewal: ${remaining.labelEn}`
                : lang === 'hi'
                ? `फ्री ट्रायल: ${remaining.labelHi}`
                : `Free Trial: ${remaining.labelEn}`}
            </span>
            <span className="hidden sm:inline font-mono text-[10px] opacity-75">
              {billing.adminId}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenPayment}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
          >
            <CreditCard className="w-3 h-3" />
            {lang === 'hi' ? 'अपग्रेड / भुगतान' : 'Pay / Upgrade'}
          </button>
        </div>
      )}
    </div>
  );
};
