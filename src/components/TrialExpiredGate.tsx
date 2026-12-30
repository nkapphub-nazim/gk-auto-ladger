import React from 'react';
import {
  Ban,
  Clock,
  CreditCard,
  Download,
  LogOut,
  Mail,
  Phone,
  ShieldAlert,
} from 'lucide-react';
import type { BillingAccount, Language, PlatformConfig } from '../types/garage';

interface TrialExpiredGateProps {
  lang: Language;
  billing: BillingAccount;
  platformConfig: PlatformConfig;
  isSuspended: boolean;
  onOpenPayment: () => void;
  onExportReadOnly?: () => void;
  onSignOut: () => void;
}

export const TrialExpiredGate: React.FC<TrialExpiredGateProps> = ({
  lang,
  billing,
  platformConfig,
  isSuspended,
  onOpenPayment,
  onExportReadOnly,
  onSignOut,
}) => {
  const underVerification = billing.latestReceiptStatus === 'under_verification';

  return (
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-[#0B0F17] flex items-center justify-center p-4 pt-safe pb-safe">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 shadow-xl p-6 space-y-5 text-center">
        <div
          className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center ${
            isSuspended
              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
          }`}
        >
          {isSuspended ? <Ban className="w-7 h-7" /> : <Clock className="w-7 h-7" />}
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isSuspended
              ? lang === 'hi'
                ? 'खाता निलंबित है'
                : 'Account Suspended'
              : lang === 'hi'
              ? 'ट्रायल समाप्त — नवीनीकरण आवश्यक'
              : 'Trial Expired — Pay to Continue'}
          </h1>
          <p className="text-xs font-mono text-blue-600 dark:text-blue-400 font-semibold">
            {billing.adminId} · {billing.garageName}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed pt-1">
            {isSuspended
              ? lang === 'hi'
                ? 'यह खाता Super Admin द्वारा रोका गया है। कृपया सहायता के लिए संपर्क करें।'
                : 'This garage account has been suspended by Super Admin. Please contact support to restore access.'
              : underVerification
              ? lang === 'hi'
                ? 'आपकी भुगतान रसीद सत्यापन के अधीन है। पुष्टि होते ही आपका डेटा और बिलिंग तुरंत अनलॉक हो जाएंगे।'
                : 'Your payment receipt is under verification. Your data is safe and access will unlock once approved.'
              : lang === 'hi'
              ? 'आपका सारा डेटा सुरक्षित है। नई एंट्री व बिलिंग जारी रखने के लिए भुगतान करें या Super Admin से संपर्क करें।'
              : 'All your garage records are safely preserved. Complete payment or contact Super Admin to resume billing and edits.'}
          </p>
        </div>

        {!isSuspended && (
          <button
            type="button"
            onClick={onOpenPayment}
            className="w-full py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <CreditCard className="w-4 h-4" />
            {underVerification
              ? lang === 'hi'
                ? 'सत्यापन स्थिति देखें'
                : 'View Verification Status'
              : lang === 'hi'
              ? 'अभी भुगतान / नवीनीकरण करें'
              : 'Pay Now / Renew'}
          </button>
        )}

        {platformConfig.allowExpiredExport && onExportReadOnly && (
          <button
            type="button"
            onClick={onExportReadOnly}
            className="w-full py-2.5 px-4 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" />
            {lang === 'hi' ? 'अपना डेटा बैकअप (JSON) डाउनलोड करें' : 'Download Read-Only Backup (JSON)'}
          </button>
        )}

        <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3.5 text-left space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold flex items-center gap-1.5 text-slate-900 dark:text-slate-100">
              <ShieldAlert className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>{lang === 'hi' ? 'Super Admin सहायता' : 'Contact Super Admin'}</span>
            </p>
            {platformConfig.supportName && (
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                {platformConfig.supportName}
              </span>
            )}
          </div>
          {platformConfig.supportEmail && (
            <a
              href={`mailto:${platformConfig.supportEmail}`}
              className="flex items-center gap-2 text-blue-600 dark:text-blue-400 hover:underline font-mono break-all"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span>{platformConfig.supportEmail}</span>
            </a>
          )}
          {platformConfig.supportPhone && (
            <a
              href={`tel:${platformConfig.supportPhone.replace(/\s+/g, '')}`}
              className="flex items-center gap-2 text-slate-700 dark:text-slate-300 hover:underline font-mono"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>{platformConfig.supportPhone}</span>
            </a>
          )}
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          {lang === 'hi' ? 'लॉग आउट' : 'Sign Out'}
        </button>
      </div>
    </div>
  );
};
