import React, { useState } from 'react';
import { RotateCcw, Trash2, X } from 'lucide-react';
import type { CarBazarAccount, Language, VehicleEntry } from '../types/garage';
import { formatDateDisplay, formatINR, getStrings } from '../lib/i18n';
import {
  permanentDeleteCarBazar,
  permanentDeleteEntry,
  restoreEntry,
  toggleCarBazarDelete,
} from '../lib/garageStore';
import { ConfirmModal } from './ConfirmModal';

interface RecycleBinViewProps {
  lang: Language;
  uid: string;
  userEmail: string;
  entries: VehicleEntry[];
  carBazars: CarBazarAccount[];
  canRestore?: boolean;
  canPermanentDelete?: boolean;
  canDelete?: boolean;
  needsEmailVerification?: boolean;
  onResendVerification?: () => Promise<void> | void;
  onRequestAdminUnlock?: () => void;
  onClose?: () => void;
  onToast: (msg: string) => void;
}

export const RecycleBinView: React.FC<RecycleBinViewProps> = ({
  lang,
  uid,
  userEmail,
  entries,
  carBazars,
  canRestore,
  canPermanentDelete,
  canDelete = true,
  needsEmailVerification = false,
  onResendVerification,
  onRequestAdminUnlock,
  onClose,
  onToast,
}) => {
  const allowRestore = canRestore ?? canDelete;
  const allowPermDelete = (canPermanentDelete ?? canDelete) && !needsEmailVerification;
  const t = getStrings(lang);
  const deletedEntries = entries.filter((e) => e.isDeleted);
  const deletedBazars = carBazars.filter((c) => c.isDeleted);
  const [confirmTarget, setConfirmTarget] = useState<{ kind: 'entry' | 'bazar'; id: string; label: string } | null>(null);

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.recycleBin.title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.recycleBin.subtitle}</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            title={t.common.close}
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {needsEmailVerification && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            {lang === 'hi'
              ? 'सुरक्षा के लिए: Recycle Bin से हमेशा के लिए (Permanent Delete) हटाने से पहले कृपया अपना ईमेल वेरिफाई करें।'
              : 'For security: Please verify your email address before permanently deleting records from Recycle Bin.'}
          </span>
          {onResendVerification && (
            <button
              type="button"
              onClick={() => onResendVerification()}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
            >
              {t.auth.resendVerify}
            </button>
          )}
        </div>
      )}

      {!allowRestore && !allowPermDelete && !needsEmailVerification && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
          <span>{lang === 'hi' ? 'केवल देखने की अनुमति (View Only)।' : 'View-only access for Recycle Bin.'}</span>
          {onRequestAdminUnlock && (
            <button
              type="button"
              onClick={onRequestAdminUnlock}
              className="px-3 py-1 rounded bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
            >
              {t.settings.unlockAdmin}
            </button>
          )}
        </div>
      )}

      {deletedEntries.length === 0 && deletedBazars.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-14 text-center text-sm text-slate-500">
          {t.recycleBin.empty}
        </div>
      ) : (
        <div className="space-y-4">
          {deletedEntries.length > 0 && (
            <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {deletedEntries.map((e) => (
                <div key={e.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      #{e.billNumber} · {e.registrationNumber} · {e.vehicleName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {e.ownerName} · {formatDateDisplay(e.entryDate)} · {formatINR(e.billAmount)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {allowRestore && (
                      <button
                        type="button"
                        onClick={async () => {
                          await restoreEntry(uid, e, userEmail);
                          onToast(lang === 'hi' ? 'एंट्री वापस Restore हो गई!' : 'Entry restored!');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> {t.recycleBin.restore}
                      </button>
                    )}
                    {allowPermDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmTarget({ kind: 'entry', id: e.id, label: `Bill #${e.billNumber} (${e.registrationNumber})` });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> {t.recycleBin.permanentDelete}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {deletedBazars.length > 0 && (
            <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {deletedBazars.map((c) => (
                <div key={c.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</div>
                    <div className="text-xs text-slate-500">
                      {lang === 'hi' ? 'डीलर खाता' : 'Dealer Account'} · {c.ownerName}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {allowRestore && (
                      <button
                        type="button"
                        onClick={async () => {
                          await toggleCarBazarDelete(uid, c, false);
                          onToast(
                            lang === 'hi'
                              ? 'डीलर खाता वापस Restore हो गया!'
                              : 'Dealer Account restored!'
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> {t.recycleBin.restore}
                      </button>
                    )}
                    {allowPermDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmTarget({ kind: 'bazar', id: c.id, label: c.name });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> {t.recycleBin.permanentDelete}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={!!confirmTarget}
        danger
        title={t.recycleBin.permanentDelete}
        message={`${confirmTarget?.label || ''} — ${t.recycleBin.permanentConfirm}`}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        onConfirm={async () => {
          if (!confirmTarget) return;
          if (confirmTarget.kind === 'entry') await permanentDeleteEntry(uid, confirmTarget.id);
          else await permanentDeleteCarBazar(uid, confirmTarget.id);
          setConfirmTarget(null);
          onToast(lang === 'hi' ? 'हमेशा के लिए हटाया गया।' : 'Permanently deleted.');
        }}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
};
