import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import type { Language } from '../types/garage';
import {
  PHONE_COUNTRIES,
  formatPhoneForStorage,
  getPhoneCountryByCode,
  parseStoredPhone,
  type PhoneCountry,
} from '../lib/phoneCountries';

interface PhoneNumberInputProps {
  lang: Language;
  value: string;
  countryCode: string;
  onCountryChange: (code: string) => void;
  onChange: (storedValue: string, nationalDigits: string, country: PhoneCountry) => void;
  hasError?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

export const PhoneNumberInput: React.FC<PhoneNumberInputProps> = ({
  lang,
  value,
  countryCode,
  onCountryChange,
  onChange,
  hasError = false,
  disabled = false,
  placeholder,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const country = getPhoneCountryByCode(countryCode);
  const parsed = useMemo(() => parseStoredPhone(value, countryCode), [value, countryCode]);
  const displayDigits = parsed.digits;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    const t = window.setTimeout(() => searchInputRef.current?.focus(), 40);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
      window.clearTimeout(t);
    };
  }, [open]);

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PHONE_COUNTRIES;
    return PHONE_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.nameHi.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.dialCode.replace('+', '').includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [query]);

  const handleSelectCountry = (next: PhoneCountry) => {
    setOpen(false);
    setQuery('');
    onCountryChange(next.code);
    const trimmed = displayDigits.slice(0, next.maxLength);
    onChange(formatPhoneForStorage(next, trimmed), trimmed, next);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Detect pasted international number starting with +
    if (raw.trim().startsWith('+')) {
      const nextParsed = parseStoredPhone(raw, country.code);
      if (nextParsed.country.code !== country.code) {
        onCountryChange(nextParsed.country.code);
      }
      onChange(
        formatPhoneForStorage(nextParsed.country, nextParsed.digits),
        nextParsed.digits,
        nextParsed.country
      );
      return;
    }

    let onlyDigits = raw.replace(/\D/g, '');
    // If pasting full Indian number with leading 91 (12 digits) or 0 (11 digits)
    if (country.code === 'IN') {
      if (onlyDigits.length === 12 && onlyDigits.startsWith('91')) {
        onlyDigits = onlyDigits.slice(2);
      } else if (onlyDigits.length === 11 && onlyDigits.startsWith('0')) {
        onlyDigits = onlyDigits.slice(1);
      }
    }
    const capped = onlyDigits.slice(0, country.maxLength);
    onChange(formatPhoneForStorage(country, capped), capped, country);
  };

  const isPartial = displayDigits.length > 0 && displayDigits.length < country.minLength;
  const isComplete =
    displayDigits.length >= country.minLength && displayDigits.length <= country.maxLength;

  const wrapperCls = hasError
    ? 'border-2 border-red-500 dark:border-red-500 bg-red-50/40 dark:bg-red-950/20 focus-within:ring-2 focus-within:ring-red-500'
    : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] focus-within:ring-2 focus-within:ring-blue-600';

  return (
    <div ref={wrapperRef} className="relative">
      <div className={`flex items-stretch rounded-lg transition-colors ${wrapperCls}`}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((prev) => !prev)}
          aria-haspopup="listbox"
          aria-expanded={open}
          title={lang === 'hi' ? `${country.nameHi} (${country.dialCode}) — देश बदलें` : `${country.name} (${country.dialCode}) — Change country`}
          className="flex items-center gap-1 pl-2 pr-1.5 border-r border-slate-200 dark:border-slate-700 text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 rounded-l-lg shrink-0 cursor-pointer disabled:opacity-60"
        >
          <span className="text-sm leading-none" aria-hidden="true">
            {country.flag}
          </span>
          <span className="tabular-nums">{country.dialCode}</span>
          <ChevronDown className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
        </button>

        <input
          type="tel"
          inputMode="numeric"
          disabled={disabled}
          value={displayDigits}
          onChange={handleInputChange}
          maxLength={country.maxLength + 5}
          placeholder={placeholder || country.placeholder}
          className="w-full min-w-0 bg-transparent px-2.5 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none rounded-r-lg"
        />

        {displayDigits.length > 0 && (
          <span
            className={`self-center pr-2 text-[10px] font-mono tabular-nums shrink-0 ${
              isComplete
                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                : isPartial
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-400'
            }`}
          >
            {displayDigits.length}/{country.maxLength}
          </span>
        )}
      </div>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 sm:right-auto sm:w-64 top-full mt-1.5 z-50 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] shadow-xl overflow-hidden"
        >
          <div className="p-2 border-b border-slate-100 dark:border-slate-800">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={lang === 'hi' ? 'देश या कोड खोजें...' : 'Search country or code...'}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            {filteredCountries.length === 0 ? (
              <div className="px-3 py-3 text-center text-xs text-slate-400">
                {lang === 'hi' ? 'कोई देश नहीं मिला' : 'No country found'}
              </div>
            ) : (
              filteredCountries.map((c) => {
                const selected = c.code === country.code;
                const digitLabel =
                  c.minLength === c.maxLength
                    ? `${c.maxLength}`
                    : `${c.minLength}-${c.maxLength}`;
                return (
                  <button
                    key={c.code}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => handleSelectCountry(c)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                      selected
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 font-semibold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="text-sm leading-none shrink-0" aria-hidden="true">
                        {c.flag}
                      </span>
                      <span className="truncate">{lang === 'hi' ? c.nameHi : c.name}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                      <span className="text-[10px] text-slate-400 dark:text-slate-500">
                        {digitLabel}d
                      </span>
                      <span className="text-slate-600 dark:text-slate-300 font-semibold">
                        {c.dialCode}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
