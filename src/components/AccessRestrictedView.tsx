import React from 'react';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import type { Language } from '../types/garage';

interface AccessRestrictedViewProps {
  lang: Language;
  title?: string;
  message?: string;
  onBack?: () => void;
  backLabel?: string;
}

export const AccessRestrictedView: React.FC<AccessRestrictedViewProps> = ({
  lang,
  title,
  message,
  onBack,
  backLabel,
}) => {
  return (
    <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-red-200 dark:border-red-900/60 p-6 sm:p-10 text-center max-w-lg mx-auto my-6 space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
        <ShieldAlert className="w-6 h-6" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
          {title ||
            (lang === 'hi'
              ? 'Admin द्वारा पहुँच प्रतिबंधित'
              : 'Access Restricted by Admin')}
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          {message ||
            (lang === 'hi'
              ? 'इस सेक्शन को देखने या उपयोग करने की अनुमति आपके खाते में सक्षम नहीं है। आवश्यकता होने पर अपने गैराज Admin से संपर्क करें।'
              : 'Your account does not have permission to view or use this section. Please contact your Garage Admin if you need access.')}
        </p>
      </div>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          {backLabel || (lang === 'hi' ? 'वापस जाएं' : 'Go Back')}
        </button>
      )}
    </div>
  );
};
