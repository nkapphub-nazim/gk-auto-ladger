import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, UserCheck, X } from 'lucide-react';
import type { AppAccount, Language, StaffMember } from '../types/garage';

const MAX_MECHANIC_NAME_LEN = 100;

export interface StaffOption {
  key: string;
  name: string;
  roleLabel: string;
  source: 'directory' | 'team';
}

function splitNames(raw: string): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const cleaned = part.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

function roleLabelText(role: string | undefined, lang: Language): string {
  const r = (role || '').toLowerCase();
  if (r === 'manager') return lang === 'hi' ? 'मैनेजर' : 'Manager';
  if (r === 'admin') return lang === 'hi' ? 'एडमिन' : 'Admin';
  if (r === 'employee' || r === 'staff') return lang === 'hi' ? 'स्टाफ' : 'Staff';
  return lang === 'hi' ? 'मैकेनिक / स्टाफ' : 'Mechanic / Staff';
}

interface MechanicStaffPickerProps {
  lang: Language;
  value: string;
  onChange: (nextValue: string) => void;
  staffMembers?: StaffMember[];
  garageMembers?: AppAccount[];
  garageAdminUid?: string;
  disabled?: boolean;
}

export const MechanicStaffPicker: React.FC<MechanicStaffPickerProps> = ({
  lang,
  value,
  onChange,
  staffMembers = [],
  garageMembers = [],
  garageAdminUid,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [limitError, setLimitError] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedNames = useMemo(() => splitNames(value), [value]);
  const selectedKeys = useMemo(
    () => new Set(selectedNames.map((n) => n.toLowerCase())),
    [selectedNames]
  );

  // Build unique list strictly from staff configured in Settings (Directory + active Team staff)
  const options = useMemo<StaffOption[]>(() => {
    const seen = new Set<string>();
    const list: StaffOption[] = [];

    for (const s of staffMembers) {
      if (!s || s.isActive === false) continue;
      const name = (s.name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        name,
        roleLabel: roleLabelText(s.role, lang),
        source: 'directory',
      });
    }

    for (const m of garageMembers) {
      if (!m) continue;
      if (garageAdminUid && m.uid === garageAdminUid) continue;
      if (m.role === 'admin') continue;
      if (m.status !== 'active' || m.garageApproved === false) continue;
      const name = (m.displayName || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        name,
        roleLabel: lang === 'hi' ? 'स्टाफ (लॉगिन)' : 'Staff (App)',
        source: 'team',
      });
    }

    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [staffMembers, garageMembers, garageAdminUid, lang]);

  const filteredOptions = useMemo(() => {
    const q = draft.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.name.toLowerCase().includes(q) || opt.roleLabel.toLowerCase().includes(q)
    );
  }, [options, draft]);

  const commitNames = (nextList: string[]): boolean => {
    const joined = nextList.join(', ');
    if (joined.length > MAX_MECHANIC_NAME_LEN) {
      setLimitError(
        lang === 'hi'
          ? `अधिकतम ${MAX_MECHANIC_NAME_LEN} अक्षर तक ही नाम जोड़ सकते हैं।`
          : `Maximum ${MAX_MECHANIC_NAME_LEN} characters allowed.`
      );
      return false;
    }
    setLimitError('');
    onChange(joined);
    return true;
  };

  const addName = (rawName: string): boolean => {
    const parts = splitNames(rawName);
    if (parts.length === 0) return false;
    const next = [...selectedNames];
    const keys = new Set(selectedKeys);
    let addedAny = false;
    for (const p of parts) {
      const k = p.toLowerCase();
      if (!keys.has(k)) {
        keys.add(k);
        next.push(p);
        addedAny = true;
      }
    }
    if (!addedAny) {
      setDraft('');
      setLimitError('');
      return true;
    }
    const ok = commitNames(next);
    if (ok) {
      setDraft('');
    }
    return ok;
  };

  const removeName = (nameToRemove: string) => {
    const target = nameToRemove.toLowerCase();
    const next = selectedNames.filter((n) => n.toLowerCase() !== target);
    commitNames(next);
  };

  const toggleOption = (optName: string) => {
    const key = optName.toLowerCase();
    if (selectedKeys.has(key)) {
      removeName(optName);
    } else {
      addName(optName);
    }
    setDraft('');
  };

  const commitDraftIfAny = () => {
    if (draft.trim()) {
      addName(draft);
    }
  };

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        commitDraftIfAny();
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, draft, selectedNames]);

  const draftTrimmed = draft.trim();
  const canAddManual =
    draftTrimmed.length > 0 && !selectedKeys.has(draftTrimmed.toLowerCase());
  const exactOptionMatch =
    draftTrimmed.length > 0 &&
    options.some((o) => o.key === draftTrimmed.toLowerCase());

  return (
    <div ref={wrapperRef} className="relative">
      <div
        onClick={() => {
          if (!disabled) {
            setOpen(true);
            inputRef.current?.focus();
          }
        }}
        className={`flex flex-wrap items-center gap-1.5 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-2.5 py-1.5 transition-colors cursor-text focus-within:ring-2 focus-within:ring-blue-600 ${
          disabled ? 'opacity-60 cursor-not-allowed' : ''
        }`}
      >
        {selectedNames.map((name) => (
          <span
            key={name.toLowerCase()}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-xs font-medium text-blue-800 dark:text-blue-200 max-w-full"
          >
            <span className="truncate max-w-[160px]">{name}</span>
            {!disabled && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeName(name);
                }}
                aria-label={lang === 'hi' ? `${name} हटाएं` : `Remove ${name}`}
                className="text-blue-600 dark:text-blue-300 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </span>
        ))}

        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          value={draft}
          onFocus={() => setOpen(true)}
          onBlur={(e) => {
            const nextFocused = e.relatedTarget as Node | null;
            if (wrapperRef.current && nextFocused && wrapperRef.current.contains(nextFocused)) {
              return;
            }
            if (draft.trim()) {
              addName(draft);
            }
          }}
          onChange={(e) => {
            const next = e.target.value;
            setLimitError('');
            // Allow quick comma-separated manual entry
            if (next.includes(',')) {
              const segments = next.split(',');
              const remainder = segments.pop() ?? '';
              const toAdd = segments.join(',');
              if (toAdd.trim()) addName(toAdd);
              setDraft(remainder);
            } else {
              setDraft(next);
            }
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (draft.trim()) {
                e.preventDefault();
                addName(draft);
              }
            } else if (e.key === 'Backspace' && !draft && selectedNames.length > 0) {
              removeName(selectedNames[selectedNames.length - 1]);
            }
          }}
          placeholder={
            selectedNames.length === 0
              ? lang === 'hi'
                ? 'स्टाफ चुनें या नाम टाइप करें...'
                : 'Select staff or type name...'
              : lang === 'hi'
              ? 'और जोड़ें...'
              : 'Add more...'
          }
          className="flex-1 min-w-[140px] bg-transparent py-0.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
        />

        {canAddManual && !disabled && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              addName(draft);
              inputRef.current?.focus();
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold cursor-pointer shrink-0"
          >
            <Plus className="w-3 h-3" />
            {lang === 'hi' ? 'जोड़ें' : 'Add'}
          </button>
        )}

        <button
          type="button"
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            if (!open) {
              setOpen(true);
              inputRef.current?.focus();
            } else {
              commitDraftIfAny();
              setOpen(false);
            }
          }}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={lang === 'hi' ? 'स्टाफ सूची खोलें' : 'Toggle staff list'}
          className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer shrink-0"
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {limitError && (
        <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
          {limitError}
        </p>
      )}

      {open && !disabled && (
        <div
          role="listbox"
          aria-multiselectable="true"
          className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] shadow-xl overflow-hidden"
        >
          {canAddManual && !exactOptionMatch && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                addName(draft);
                inputRef.current?.focus();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-950/60 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {lang === 'hi'
                  ? `"${draftTrimmed}" मैन्युअल रूप से जोड़ें`
                  : `Add "${draftTrimmed}" manually`}
              </span>
            </button>
          )}

          <div className="max-h-56 overflow-y-auto py-1">
            {options.length === 0 ? (
              <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400 flex items-start gap-2">
                <UserCheck className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                <span>
                  {lang === 'hi'
                    ? 'Settings → Staff & Permissions में अभी कोई स्टाफ नहीं जोड़ा गया है। आप ऊपर नाम टाइप करके जोड़ सकते हैं।'
                    : 'No staff added in Settings → Staff & Permissions yet. You can type a name above to add manually.'}
                </span>
              </div>
            ) : filteredOptions.length === 0 ? (
              <div className="px-3 py-3 text-center text-xs text-slate-400">
                {lang === 'hi'
                  ? 'सूची में कोई मिलता-जुलता नाम नहीं मिला।'
                  : 'No matching staff found in list.'}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = selectedKeys.has(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      toggleOption(opt.name);
                      inputRef.current?.focus();
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200 font-semibold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0B0F19]'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                      <span className="truncate">{opt.name}</span>
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                      {opt.roleLabel}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="px-3 py-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F19]/60 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
            <span>
              {lang === 'hi'
                ? 'कई नाम चुन सकते हैं या Enter से मैन्युअल जोड़ें'
                : 'Select multiple or press Enter to add manually'}
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                commitDraftIfAny();
                setOpen(false);
              }}
              className="font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {lang === 'hi' ? 'हो गया' : 'Done'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
