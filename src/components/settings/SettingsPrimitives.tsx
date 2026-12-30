import React from 'react';
import { ArrowLeft, X } from 'lucide-react';
import type { Language } from '../../types/garage';

export type SettingsSubPage =
  | 'profile'
  | 'general'
  | 'garage'
  | 'security'
  | 'locker'
  | 'staff'
  | 'backup'
  | 'preferences'
  | 'about';

export const inpClass =
  'w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors';

export const SettingsSubHeader: React.FC<{
  title: string;
  subtitle?: string;
  backLabel: string;
  closeLabel?: string;
  onBack: () => void;
  onClose?: () => void;
  hideBackOnDesktop?: boolean;
}> = ({
  title,
  subtitle,
  backLabel,
  closeLabel = 'Close',
  onBack,
  onClose,
  hideBackOnDesktop = false,
}) => (
  <div className="sticky top-[104px] lg:top-0 z-20 -mx-1 px-1 py-2.5 bg-slate-50/95 dark:bg-[#0B0F19]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-3 mb-4">
    <button
      type="button"
      onClick={onBack}
      aria-label={backLabel}
      className={`inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 ${
        hideBackOnDesktop ? 'lg:hidden' : ''
      }`}
    >
      <ArrowLeft className="w-5 h-5" />
    </button>
    <div className="min-w-0 flex-1">
      <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
        {title}
      </h3>
      {subtitle && (
        <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
          {subtitle}
        </p>
      )}
    </div>
    <button
      type="button"
      onClick={onClose || onBack}
      aria-label={closeLabel}
      title={closeLabel}
      className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
    >
      <X className="w-5 h-5" />
    </button>
  </div>
);

export const SettingsCard: React.FC<{
  icon?: React.ComponentType<{ className?: string }>;
  iconTone?: 'blue' | 'emerald' | 'amber' | 'red' | 'purple' | 'slate';
  title?: string;
  description?: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({
  icon: Icon,
  iconTone = 'blue',
  title,
  description,
  badge,
  children,
  className = '',
}) => {
  const toneClasses =
    iconTone === 'emerald'
      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
      : iconTone === 'amber'
      ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
      : iconTone === 'red'
      ? 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400'
      : iconTone === 'purple'
      ? 'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300'
      : iconTone === 'slate'
      ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
      : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300';

  return (
    <section
      className={`rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xs ${className}`}
    >
      {(title || Icon) && (
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3 min-w-0">
            {Icon && (
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${toneClasses}`}>
                <Icon className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              {title && (
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                  {title}
                </h4>
              )}
              {description && (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {description}
                </p>
              )}
            </div>
          </div>
          {badge && <div className="shrink-0">{badge}</div>}
        </div>
      )}
      {children}
    </section>
  );
};

export const StatusBadge: React.FC<{
  tone: 'green' | 'amber' | 'red' | 'blue' | 'slate';
  children: React.ReactNode;
}> = ({ tone, children }) => {
  const cls =
    tone === 'green'
      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
      : tone === 'amber'
      ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
      : tone === 'red'
      ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
      : tone === 'blue'
      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
      : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300';

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold leading-tight whitespace-nowrap ${cls}`}
    >
      {children}
    </span>
  );
};

export const SettingsToggle: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}> = ({ checked, disabled = false, onChange, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
      checked
        ? 'bg-blue-700 border-blue-700'
        : 'bg-slate-200 dark:bg-slate-700 border-slate-200 dark:border-slate-700'
    }`}
  >
    <span
      className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
        checked ? 'translate-x-5' : 'translate-x-0.5'
      }`}
    />
  </button>
);

export interface FriendlyAuthIssue {
  title: string;
  detail: string;
  raw?: string;
  isConsoleConfig?: boolean;
  needsReauth?: boolean;
}

export function friendlyPhoneError(
  err: unknown,
  lang: Language,
  isSuperAdmin: boolean
): FriendlyAuthIssue {
  const raw = err instanceof Error ? err.message : String(err || '');
  const code = (err as { code?: string })?.code || '';
  const combined = `${code} ${raw}`.toLowerCase();

  if (
    combined.includes('region') ||
    combined.includes('sms unable to be sent') ||
    (combined.includes('operation-not-allowed') && !combined.includes('provider is disabled'))
  ) {
    if (!isSuperAdmin) {
      return {
        isConsoleConfig: false,
        title: lang === 'hi' ? 'मोबाइल OTP सेवा अभी उपलब्ध नहीं है' : 'Mobile OTP service is currently unavailable',
        detail:
          lang === 'hi'
            ? 'कृपया सहायता के लिए GK Auto Ledger सपोर्ट से संपर्क करें।'
            : 'Please contact GK Auto Ledger support.',
      };
    }
    return {
      isConsoleConfig: true,
      title:
        lang === 'hi'
          ? 'Firebase में India (+91) SMS Region Policy चालू नहीं है'
          : 'India (+91) is blocked by Firebase SMS Region Policy',
      detail:
        lang === 'hi'
          ? 'Firebase Console → Authentication → Settings → SMS region policy → "Allow" चुनें और India (+91) जोड़कर Save करें।'
          : 'Open Firebase Console → Authentication → Settings → SMS region policy → choose Allow, add India (+91), and click Save.',
      raw,
    };
  }
  if (combined.includes('operation-not-allowed')) {
    if (!isSuperAdmin) {
      return {
        title: lang === 'hi' ? 'मोबाइल OTP सेवा अभी उपलब्ध नहीं है' : 'Mobile OTP service is currently unavailable',
        detail:
          lang === 'hi'
            ? 'कृपया सहायता के लिए GK Auto Ledger सपोर्ट से संपर्क करें।'
            : 'Please contact GK Auto Ledger support.',
      };
    }
    return {
      isConsoleConfig: true,
      title:
        lang === 'hi'
          ? 'मोबाइल OTP सुविधा Firebase Console में बंद है'
          : 'Phone OTP Sign-In is disabled in Firebase Console',
      detail:
        lang === 'hi'
          ? 'Firebase Console → Authentication → Sign-in method → Phone को Enable करें और Settings → SMS region policy में India (+91) Allow करें।'
          : 'In Firebase Console → Authentication → Sign-in method → enable Phone, and allow India (+91) under Settings → SMS region policy.',
      raw,
    };
  }
  if (combined.includes('billing-not-enabled')) {
    if (!isSuperAdmin) {
      return {
        title: lang === 'hi' ? 'मोबाइल OTP सेवा अभी उपलब्ध नहीं है' : 'Mobile OTP service is currently unavailable',
        detail:
          lang === 'hi'
            ? 'कृपया सहायता के लिए GK Auto Ledger सपोर्ट से संपर्क करें।'
            : 'Please contact GK Auto Ledger support.',
      };
    }
    return {
      isConsoleConfig: true,
      title: lang === 'hi' ? 'SMS के लिए Firebase बिलिंग चालू नहीं है' : 'Firebase billing is required for live SMS OTP',
      detail:
        lang === 'hi'
          ? 'लाइव मोबाइल OTP भेजने के लिए Firebase Blaze प्लान सक्षम करें या टेस्ट नंबर जोड़ें।'
          : 'Enable billing (Blaze plan) in Firebase Console or configure test phone numbers.',
      raw,
    };
  }
  if (combined.includes('captcha-check-failed') || combined.includes('invalid-app-credential')) {
    if (!isSuperAdmin) {
      return {
        title: lang === 'hi' ? 'सुरक्षा सत्यापन पूरा नहीं हुआ' : 'Security check failed',
        detail:
          lang === 'hi'
            ? 'कृपया पेज रिफ्रेश करके दोबारा प्रयास करें।'
            : 'Please refresh and try again.',
      };
    }
    return {
      isConsoleConfig: true,
      title: lang === 'hi' ? 'सुरक्षा सत्यापन (reCAPTCHA) विफल हुआ' : 'Security check (reCAPTCHA) failed',
      detail:
        lang === 'hi'
          ? 'Firebase Console → Authentication → Settings → Authorized domains में वर्तमान डोमेन जोड़ें।'
          : 'Verify the current domain is listed under Firebase Console → Authentication → Settings → Authorized domains.',
      raw,
    };
  }
  if (combined.includes('invalid-phone-number')) {
    return {
      title: lang === 'hi' ? 'गलत मोबाइल नंबर' : 'Invalid mobile number',
      detail: lang === 'hi' ? 'कृपया सही 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।' : 'Please enter a valid 10-digit mobile number.',
    };
  }
  if (combined.includes('too-many-requests')) {
    return {
      title: lang === 'hi' ? 'बहुत अधिक प्रयास किए गए' : 'Too many attempts',
      detail: lang === 'hi' ? 'कृपया कुछ देर बाद पुनः प्रयास करें।' : 'Please wait a few minutes before requesting another OTP.',
    };
  }
  if (combined.includes('credential-already-in-use')) {
    return {
      title: lang === 'hi' ? 'यह नंबर पहले से दूसरे खाते से जुड़ा है' : 'Number already linked to another account',
      detail:
        lang === 'hi'
          ? 'कृपया कोई अन्य मोबाइल नंबर उपयोग करें या पुराने खाते में लॉगिन करें।'
          : 'This mobile number is already linked to a different account.',
    };
  }
  return {
    title: lang === 'hi' ? 'OTP लिंक नहीं हो सका' : 'Could not link mobile OTP',
    detail: isSuperAdmin
      ? raw || (lang === 'hi' ? 'कृपया दोबारा प्रयास करें।' : 'Please try again.')
      : lang === 'hi'
      ? 'मोबाइल OTP सेवा अभी उपलब्ध नहीं है। कृपया सहायता के लिए संपर्क करें।'
      : 'Mobile OTP service is currently unavailable. Please contact support.',
    raw: isSuperAdmin ? raw : undefined,
  };
}

export function friendlyMfaError(
  err: unknown,
  lang: Language,
  isSuperAdmin: boolean
): FriendlyAuthIssue {
  const raw = err instanceof Error ? err.message : String(err || '');
  const code = (err as { code?: string })?.code || '';
  const combined = `${code} ${raw}`.toLowerCase();

  if (combined.includes('requires-recent-login')) {
    return {
      needsReauth: true,
      title:
        lang === 'hi'
          ? 'सुरक्षा के लिए हालिया लॉगिन पुष्टि ज़रूरी है'
          : 'Recent sign-in confirmation required',
      detail:
        lang === 'hi'
          ? '2FA सेटअप या बदलने से पहले कृपया नीचे अपना पासवर्ड या Google अकाउंट दोबारा पुष्टि करें।'
          : 'Before enrolling or changing 2FA, please re-confirm your password or Google account below.',
    };
  }
  if (combined.includes('unverified-email')) {
    return {
      title:
        lang === 'hi'
          ? '2FA चालू करने से पहले ईमेल वेरिफाई करें'
          : 'Verify your email before enabling 2FA',
      detail:
        lang === 'hi'
          ? 'ऊपर दिए गए "ईमेल सत्यापन" भाग से अपना ईमेल वेरिफाई करें और स्थिति रिफ्रेश करें।'
          : 'Please verify your email address in the Email Verification section above and tap Refresh.',
    };
  }
  if (combined.includes('operation-not-allowed') || combined.includes('totp') && combined.includes('not enabled')) {
    return {
      isConsoleConfig: isSuperAdmin,
      title:
        lang === 'hi'
          ? '2FA (MFA) अभी Firebase Console में चालू नहीं है'
          : '2FA (MFA) is not yet enabled in Firebase Console',
      detail: isSuperAdmin
        ? lang === 'hi'
          ? 'सामान्य लॉगिन सुरक्षित रूप से जारी है। वैकल्पिक 2FA चालू करने के लिए: Firebase Console → Authentication → Settings → Multi-factor authentication में TOTP (Authenticator App) या SMS सक्षम करें।'
          : 'Normal login continues working normally. To enable optional 2FA later, open Firebase Console → Authentication → Settings → Multi-factor authentication and enable TOTP (Authenticator App) or SMS (requires Identity Platform upgrade).'
        : lang === 'hi'
        ? '2FA सुविधा अभी व्यवस्थापक द्वारा सक्रिय नहीं की गई है। आपका सामान्य लॉगिन सुरक्षित रूप से काम करता रहेगा।'
        : '2FA is not currently enabled for this app. You can continue using normal sign-in safely.',
      raw: isSuperAdmin ? raw : undefined,
    };
  }
  if (combined.includes('billing-not-enabled')) {
    return {
      isConsoleConfig: isSuperAdmin,
      title:
        lang === 'hi'
          ? 'SMS 2FA के लिए Firebase Blaze बिलिंग आवश्यक है'
          : 'Firebase billing is required for SMS 2FA',
      detail: isSuperAdmin
        ? lang === 'hi'
          ? 'आप बिना SMS खर्च के Authenticator ऐप (TOTP) 2FA का उपयोग कर सकते हैं, या SMS के लिए Blaze प्लान सक्षम करें।'
          : 'You can use the free Authenticator App (TOTP) option instead, or enable the Blaze plan for live SMS 2FA.'
        : lang === 'hi'
        ? 'SMS 2FA अभी उपलब्ध नहीं है। कृपया Authenticator ऐप विकल्प चुनें।'
        : 'SMS 2FA is unavailable right now. Please use the Authenticator App option instead.',
      raw: isSuperAdmin ? raw : undefined,
    };
  }
  if (combined.includes('invalid-verification-code')) {
    return {
      title: lang === 'hi' ? 'गलत 6-अंकों का कोड' : 'Invalid 6-digit verification code',
      detail:
        lang === 'hi'
          ? 'कृपया अपने Authenticator ऐप या SMS से ताज़ा 6-अंकों का कोड देखकर दोबारा डालें।'
          : 'Please check the latest 6-digit code in your Authenticator app or SMS and try again.',
    };
  }
  if (combined.includes('maximum-second-factor-count-exceeded')) {
    return {
      title: lang === 'hi' ? 'अधिकतम 2FA तरीके जुड़े हुए हैं' : 'Maximum 2FA factors already enrolled',
      detail:
        lang === 'hi'
          ? 'नया जोड़ने से पहले किसी पुराने सुरक्षा कारक को हटाएं।'
          : 'Please remove an existing factor before adding another.',
    };
  }
  if (combined.includes('too-many-requests')) {
    return {
      title: lang === 'hi' ? 'बहुत अधिक प्रयास किए गए' : 'Too many attempts',
      detail:
        lang === 'hi'
          ? 'कृपया कुछ मिनट बाद पुनः प्रयास करें।'
          : 'Please wait a few minutes and try again.',
    };
  }
  return {
    title: lang === 'hi' ? '2FA अपडेट पूरा नहीं हो सका' : 'Could not complete 2FA action',
    detail: isSuperAdmin
      ? raw || (lang === 'hi' ? 'कृपया बाद में दोबारा प्रयास करें।' : 'Please try again later.')
      : lang === 'hi'
      ? 'कृपया दोबारा प्रयास करें या सहायता से संपर्क करें।'
      : 'Please try again or contact support.',
    raw: isSuperAdmin ? raw : undefined,
  };
}
