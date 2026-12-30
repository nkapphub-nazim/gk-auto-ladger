import React from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-react';
import type { Language } from '../types/garage';
import {
  getDefaultKeyForField,
  getEntrySortFieldOptions,
  getFlippedSortKey,
  getSortDirectionLabel,
  getSortField,
  isSortDescending,
  type EntrySortField,
  type EntrySortKey,
} from '../lib/entrySort';

interface EntrySortSelectProps {
  lang: Language;
  value: EntrySortKey;
  onChange: (next: EntrySortKey) => void;
  includeDelivery?: boolean;
  allowAmount?: boolean;
  allowDue?: boolean;
  compact?: boolean;
}

export const EntrySortSelect: React.FC<EntrySortSelectProps> = ({
  lang,
  value,
  onChange,
  includeDelivery = false,
  allowAmount = true,
  allowDue = true,
  compact = false,
}) => {
  const fieldOptions = getEntrySortFieldOptions(lang, {
    includeDelivery,
    allowAmount,
    allowDue,
  });

  const currentField = getSortField(value);
  const isAllowed = fieldOptions.some((o) => o.field === currentField);
  const effectiveKey: EntrySortKey = isAllowed ? value : 'date_desc';
  const effectiveField: EntrySortField = isAllowed ? currentField : 'date';
  const flipped = getFlippedSortKey(effectiveKey);
  const desc = isSortDescending(effectiveKey);
  const dirLabel = getSortDirectionLabel(effectiveKey, lang);
  const nextDirLabel = getSortDirectionLabel(flipped, lang);

  return (
    <div className="inline-flex items-center gap-1 min-w-0">
      <div className="relative inline-flex items-center min-w-0">
        <select
          value={effectiveField}
          onChange={(e) => onChange(getDefaultKeyForField(e.target.value as EntrySortField))}
          aria-label={lang === 'hi' ? 'क्रम बदलें (Sort)' : 'Sort entries'}
          className={`rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-slate-700 dark:text-slate-200 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer max-w-full ${
            compact ? 'h-8 px-2 text-[11px]' : 'h-9 px-2.5 text-xs'
          }`}
        >
          {fieldOptions.map((opt) => (
            <option key={opt.field} value={opt.field}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        onClick={() => onChange(flipped)}
        title={`${dirLabel} → ${nextDirLabel}`}
        aria-label={
          lang === 'hi'
            ? `क्रम बदलें: अभी ${dirLabel}, बदलकर ${nextDirLabel} करें`
            : `Toggle order: currently ${dirLabel}, switch to ${nextDirLabel}`
        }
        className={`inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 shrink-0 cursor-pointer transition-colors ${
          compact ? 'h-8 w-8' : 'h-9 w-9'
        }`}
      >
        {desc ? (
          <ArrowDownWideNarrow className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        ) : (
          <ArrowUpNarrowWide className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        )}
      </button>
    </div>
  );
};
