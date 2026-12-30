import React, { useState } from 'react';
import { Info, X } from 'lucide-react';
import type { Language } from '../types/garage';
import { useBackHandler } from '../lib/backStack';

interface InfoButtonProps {
  title: string;
  body: string;
  steps?: string[];
  stepsLabel?: string;
  note?: string;
  lang: Language;
  className?: string;
}

/**
 * Compact circular (i) information button that opens a clean mobile-safe
 * modal sheet so help text never clips inside overflow-hidden cards.
 */
export const InfoButton: React.FC<InfoButtonProps> = ({
  title,
  body,
  steps,
  stepsLabel,
  note,
  lang,
  className = '',
}) => {
  const [open, setOpen] = useState(false);

  useBackHandler(open, () => setOpen(false));

  return (
    <>
      <button
        type="button"
        aria-label={`${title} ${lang === 'hi' ? 'जानकारी' : 'info'}`}
        title={lang === 'hi' ? 'जानकारी देखें' : 'View info'}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={`inline-flex items-center justify-center w-5 h-5 rounded-full border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/70 transition-colors cursor-pointer shrink-0 align-middle ${className}`}
      >
        <Info className="w-3 h-3" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 backdrop-blur-[1px] p-4 no-print normal-case tracking-normal font-normal text-left"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                  <Info className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug pt-0.5">
                  {title}
                </h3>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                }}
                aria-label={lang === 'hi' ? 'बंद करें' : 'Close'}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {body}
            </p>

            {steps && steps.length > 0 && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                {stepsLabel && (
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    {stepsLabel}
                  </div>
                )}
                <ol className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {steps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="w-4 h-4 rounded-full bg-blue-700 text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="leading-snug">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {note && (
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                {note}
              </div>
            )}

            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                }}
                className="h-9 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'hi' ? 'समझ गया' : 'Got it'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
