import React, { useState } from 'react';
import { CalendarOff, Clock, Lock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import type { GarageAccessSchedule, Language } from '../types/garage';
import { formatDisplayDate, WEEKDAY_LABELS, type StaffAccessEvaluation } from '../lib/accessControl';

interface StaffAccessOffScreenProps {
  lang: Language;
  garageName: string;
  userName: string;
  roleLabel: 'Staff' | 'Manager';
  schedule: GarageAccessSchedule;
  evaluation: StaffAccessEvaluation;
  onRefresh: () => Promise<void>;
  onSignOut: () => void;
}

export const StaffAccessOffScreen: React.FC<StaffAccessOffScreenProps> = ({
  lang,
  garageName,
  userName,
  roleLabel,
  schedule,
  evaluation,
  onRefresh,
  onSignOut,
}) => {
  const [checking, setChecking] = useState(false);

  const handleRefresh = async () => {
    setChecking(true);
    try {
      await onRefresh();
    } finally {
      setChecking(false);
    }
  };

  const title = lang === 'hi' ? evaluation.reasonTitleHi : evaluation.reasonTitleEn;
  const desc = lang === 'hi' ? evaluation.reasonDescHi : evaluation.reasonDescEn;

  const isDateOff = evaluation.reason === 'holiday' || evaluation.reason === 'weekly_off';
  const isTimeOff = evaluation.reason === 'outside_hours';

  const offDayLabels = schedule.weeklyOffDays
    .map((d) => {
      const meta = WEEKDAY_LABELS[d];
      return meta ? (lang === 'hi' ? meta.fullHi : meta.fullEn) : '';
    })
    .filter(Boolean)
    .join(', ');

  return (
    <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-[#0B0F19] flex items-center justify-center p-4 sm:p-6 pt-safe pb-safe">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
        {/* Top Accent Strip */}
        <div
          className={`px-6 pt-8 pb-6 text-center border-b border-slate-100 dark:border-slate-800 ${
            evaluation.reason === 'force_off' || evaluation.reason === 'master_off'
              ? 'bg-red-50/70 dark:bg-red-950/25'
              : 'bg-amber-50/70 dark:bg-amber-950/25'
          }`}
        >
          <div
            className={`w-16 h-16 rounded-2xl mx-auto flex items-center justify-center mb-4 ${
              evaluation.reason === 'force_off' || evaluation.reason === 'master_off'
                ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400'
                : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400'
            }`}
          >
            {isDateOff ? (
              <CalendarOff className="w-8 h-8" />
            ) : isTimeOff ? (
              <Clock className="w-8 h-8" />
            ) : (
              <Lock className="w-8 h-8" />
            )}
          </div>

          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            {garageName} · {roleLabel === 'Manager' ? (lang === 'hi' ? 'मैनेजर' : 'Manager') : lang === 'hi' ? 'स्टाफ' : 'Staff'}
          </div>

          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 leading-snug">
            {title}
          </h1>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
            {desc}
          </p>
        </div>

        <div className="p-5 space-y-4">
          {/* Account & Current Time Summary */}
          <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">
                {lang === 'hi' ? 'लॉगिन अकाउंट' : 'Signed In As'}
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {userName}
              </span>
            </div>

            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">
                {lang === 'hi' ? 'अभी का समय (नेटवर्क)' : 'Current Network Time'}
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatDisplayDate(evaluation.currentDateIso)} · {evaluation.currentTimeStr}
              </span>
            </div>

            {schedule.scheduleEnabled && (
              <>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {lang === 'hi' ? 'गैराज का समय' : 'Working Hours'}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {evaluation.hoursLabel}
                  </span>
                </div>

                {offDayLabels && (
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      {lang === 'hi' ? 'साप्ताहिक अवकाश' : 'Weekly Off'}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                      {offDayLabels}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Optional Custom Message from Admin */}
          {evaluation.adminNote && (
            <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/60 px-3.5 py-3 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
              <div className="text-xs text-blue-900 dark:text-blue-200 leading-relaxed min-w-0">
                <div className="font-semibold mb-0.5">
                  {lang === 'hi' ? 'एडमिन का संदेश' : 'Message from Admin'}
                </div>
                <div className="break-words">{evaluation.adminNote}</div>
              </div>
            </div>
          )}

          {evaluation.overtimeExpired && (
            <div className="text-[11px] text-center text-amber-700 dark:text-amber-400 font-medium">
              {lang === 'hi'
                ? 'आपका ओवरटाइम समय समाप्त हो चुका है। आगे काम के लिए एडमिन से संपर्क करें।'
                : 'Your overtime access window has ended. Contact the Admin to extend.'}
            </div>
          )}

          {/* Help Text */}
          <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 leading-relaxed">
            {lang === 'hi'
              ? 'ओवरटाइम या छुट्टी के दिन काम के लिए कृपया अपने गैराज एडमिन से अपना एक्सेस चालू करवाएं।'
              : 'Need overtime or holiday access? Ask your Garage Admin to turn ON access for your account.'}
          </p>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              disabled={checking}
              onClick={handleRefresh}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              <span>
                {checking
                  ? lang === 'hi'
                    ? 'जांच हो रही...'
                    : 'Checking...'
                  : lang === 'hi'
                  ? 'दोबारा जांचें'
                  : 'Check Again'}
              </span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{lang === 'hi' ? 'साइन आउट' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
