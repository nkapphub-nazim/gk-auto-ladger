import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import type { Language, UserPermissions, VehicleEntry } from '../types/garage';
import { formatDateDisplay, formatINR, getStrings, statusLabels } from '../lib/i18n';
import { isEntryVisibleToRole, maskEntryForRole } from '../lib/permissions';
import { mergeEntriesById, searchEntriesOnServer } from '../lib/garageStore';

interface SearchViewProps {
  lang: Language;
  uid?: string;
  allowDelivered?: boolean;
  entries: VehicleEntry[];
  perms?: UserPermissions;
  isAdmin?: boolean;
  serverToday?: string;
  onSelectEntry: (entry: VehicleEntry) => void;
}

export const SearchView: React.FC<SearchViewProps> = ({
  lang,
  uid,
  allowDelivered = true,
  entries,
  perms,
  isAdmin = true,
  serverToday,
  onSelectEntry,
}) => {
  const t = getStrings(lang);
  const [query, setQuery] = useState('');
  const [serverMatches, setServerMatches] = useState<VehicleEntry[]>([]);
  const [searchingServer, setSearchingServer] = useState(false);

  const hasQuery = query.trim().length > 0;

  useEffect(() => {
    const qClean = query.trim();
    if (!uid || qClean.length < 2) {
      setServerMatches([]);
      setSearchingServer(false);
      return;
    }
    let cancelled = false;
    setSearchingServer(true);
    const timer = window.setTimeout(() => {
      searchEntriesOnServer(uid, qClean, allowDelivered)
        .then((found) => {
          if (!cancelled) setServerMatches(found);
        })
        .catch(() => {
          if (!cancelled) setServerMatches([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingServer(false);
        });
    }, 320);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [uid, query, allowDelivered]);

  const combinedEntries = useMemo(
    () => (serverMatches.length > 0 ? mergeEntriesById([entries, serverMatches]) : entries),
    [entries, serverMatches]
  );

  const extraFromServerCount = useMemo(() => {
    if (serverMatches.length === 0) return 0;
    const localIds = new Set(entries.map((e) => e.id));
    return serverMatches.filter((m) => !localIds.has(m.id)).length;
  }, [entries, serverMatches]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const active = perms
      ? combinedEntries.filter((e) => isEntryVisibleToRole(e, perms, isAdmin))
      : combinedEntries.filter((e) => !e.isDeleted);
    const matched = active.filter((e) => {
      return (
        e.registrationNumber.toLowerCase().includes(q) ||
        e.vehicleName.toLowerCase().includes(q) ||
        e.vehicleCompany.toLowerCase().includes(q) ||
        e.ownerName.toLowerCase().includes(q) ||
        e.contactNumber.toLowerCase().includes(q) ||
        String(e.billNumber).includes(q) ||
        e.carBazarName.toLowerCase().includes(q) ||
        e.entryDate.includes(q) ||
        formatDateDisplay(e.entryDate).includes(q) ||
        e.workDetails.toLowerCase().includes(q)
      );
    });
    return matched.map((e) =>
      perms
        ? maskEntryForRole(e, perms, { isAdmin, serverToday })
        : { entry: e, showBill: true, showPaid: true, showDue: true, isDateRestricted: false }
    );
  }, [combinedEntries, query, perms, isAdmin, serverToday]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.search.title}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {hasQuery
            ? `${results.length} ${t.search.resultsCount}`
            : lang === 'hi'
            ? 'खोजने के लिए गाड़ी नंबर, नाम, मोबाइल या बिल नंबर लिखें (पुराने सभी साल शामिल)'
            : 'Type a vehicle number, name, mobile, or bill number to search across all years'}
        </p>
      </div>

      <div className="relative">
        <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.search.placeholder}
          autoFocus
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] pl-12 pr-10 py-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {hasQuery && (searchingServer || extraFromServerCount > 0) && (
        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 px-1">
          {searchingServer ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              <span>
                {lang === 'hi' ? 'पुराने रिकॉर्ड सर्वर पर खोजे जा रहे हैं...' : 'Searching older records on server...'}
              </span>
            </>
          ) : (
            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
              {lang === 'hi'
                ? `+${extraFromServerCount} पुराने रिकॉर्ड सर्वर से मिले`
                : `+${extraFromServerCount} older record(s) found on server`}
            </span>
          )}
        </div>
      )}

      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {!hasQuery ? (
          <div className="py-14 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
            <Search className="w-8 h-8 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
            <div>
              {lang === 'hi'
                ? 'परिणाम देखने के लिए ऊपर सर्च बॉक्स में कोई शब्द लिखें।'
                : 'Enter a keyword in the search box above to see matching entries.'}
            </div>
          </div>
        ) : results.length === 0 ? (
          <div className="py-14 text-center text-sm text-slate-500">
            {searchingServer
              ? lang === 'hi'
                ? 'खोज जारी है...'
                : 'Searching...'
              : t.search.noResults}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {results.map(({ entry: e, showBill, showPaid, showDue }) => (
              <button
                key={e.id}
                type="button"
                onClick={() => onSelectEntry(e)}
                className="w-full text-left p-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono font-bold text-blue-700 dark:text-blue-400">#{e.billNumber}</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{e.registrationNumber}</span>
                    <span className="font-semibold sm:font-bold text-[#D35F5F] dark:text-[#E57373]">· {e.vehicleName}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {e.ownerName} {e.contactNumber ? `· ${e.contactNumber}` : ''} · {e.customerType === 'CarBazar' ? e.carBazarName : 'General'} · {formatDateDisplay(e.entryDate)} · {statusLabels[e.status][lang]}
                  </div>
                </div>
                {(showBill || showPaid || showDue) && (
                  <div className="text-right font-mono tabular-nums text-xs shrink-0">
                    {showBill && (
                      <div className="text-slate-900 dark:text-slate-100 font-semibold">Bill: {formatINR(e.billAmount)}</div>
                    )}
                    {showPaid && (
                      <div className="text-emerald-700 dark:text-emerald-400">Paid: {formatINR(e.totalPaid)}</div>
                    )}
                    {showDue && (
                      <div className={e.dueAmount > 0 ? 'text-red-600 font-bold' : 'text-slate-400'}>Due: {formatINR(e.dueAmount)}</div>
                    )}
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
