import React from 'react';
import { MessageCircle, X } from 'lucide-react';
import type { Language } from '../types/garage';
import { useBackHandler } from '../lib/backStack';

interface WhatsAppConfirmModalProps {
  open: boolean;
  vehicleLabel: string;
  ownerLabel: string;
  phoneLabel: string;
  waUrl: string;
  lang: Language;
  onConfirmClick: () => void;
  onCancel: () => void;
}

/**
 * Confirmation gate before opening wa.me so accidental mobile taps near the
 * bottom of the screen never launch WhatsApp or record a sent reminder.
 */
export const WhatsAppConfirmModal: React.FC<WhatsAppConfirmModalProps> = ({
  open,
  vehicleLabel,
  ownerLabel,
  phoneLabel,
  waUrl,
  lang,
  onConfirmClick,
  onCancel,
}) => {
  useBackHandler(open, onCancel);

  if (!open || !waUrl) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-[1px] p-4 no-print"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'hi' ? 'WhatsApp रिमाइंडर भेजें?' : 'Send WhatsApp Reminder?'}
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {lang === 'hi'
                  ? `क्या आप इस ग्राहक के लिए WhatsApp पर सर्विस रिमाइंडर मैसेज खोलना चाहते हैं?`
                  : `Open WhatsApp with the pre-filled service reminder message for this customer?`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
            aria-label={lang === 'hi' ? 'बंद करें' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs space-y-0.5">
          <div className="font-bold font-mono text-slate-900 dark:text-slate-100">{vehicleLabel}</div>
          <div className="text-slate-700 dark:text-slate-300 truncate">{ownerLabel || '—'}</div>
          <div className="font-mono text-slate-500 dark:text-slate-400">{phoneLabel || '—'}</div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
          </button>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onConfirmClick}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            {lang === 'hi' ? 'WhatsApp खोलें' : 'Open WhatsApp'}
          </a>
        </div>
      </div>
    </div>
  );
};
