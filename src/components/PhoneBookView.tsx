import React, { useMemo, useState } from 'react';
import {
  Building2,
  Contact,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  User,
  X,
} from 'lucide-react';
import type { CarBazarAccount, CustomerType, Language, VehicleEntry } from '../types/garage';
import { formatDateDisplay, getStrings } from '../lib/i18n';
import { normalizeIndianPhone } from '../lib/exportService';
import { normalizeRegNo } from '../lib/serviceReminder';

interface PhoneBookViewProps {
  lang: Language;
  entries: VehicleEntry[];
  carBazars: CarBazarAccount[];
  onClose?: () => void;
}

type ContactTab = 'ALL' | 'General' | 'CarBazar';
type SortMode = 'az' | 'recent';

interface AggregatedContact {
  key: string;
  ownerName: string;
  contactNumber: string;
  alternateContactNumber: string;
  address: string;
  customerType: CustomerType;
  carBazarName: string;
  vehicles: string[];
  lastVisitDate: string;
}

function getPhoneDedupeKey(phone: string, fallbackName: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length >= 10) return `ph:${digits.slice(-10)}`;
  if (digits.length > 0) return `ph:${digits}`;
  return `nm:${(fallbackName || '').trim().toLowerCase()}`;
}

export const PhoneBookView: React.FC<PhoneBookViewProps> = ({
  lang,
  entries,
  carBazars,
  onClose,
}) => {
  const t = getStrings(lang);
  const pb = t.phoneBook;

  const [tab, setTab] = useState<ContactTab>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('az');
  const [searchQuery, setSearchQuery] = useState('');

  const allContacts = useMemo<AggregatedContact[]>(() => {
    const map = new Map<string, AggregatedContact>();
    const vehicleSets = new Map<string, Set<string>>();

    // First compile all non-deleted entries (newest first so freshest details win)
    const activeEntries = entries
      .filter((e) => !e.isDeleted)
      .sort((a, b) => (b.entryDate || '').localeCompare(a.entryDate || '') || b.billNumber - a.billNumber);

    for (const e of activeEntries) {
      const name = (e.ownerName || e.carBazarName || '').trim();
      if (!name && !e.contactNumber) continue;
      const key = getPhoneDedupeKey(e.contactNumber, name);
      const normReg = normalizeRegNo(e.registrationNumber);

      const existing = map.get(key);
      if (existing) {
        if (!existing.ownerName && name) existing.ownerName = name;
        if (!existing.alternateContactNumber && e.alternateContactNumber) {
          existing.alternateContactNumber = e.alternateContactNumber;
        }
        if (!existing.address && e.address) existing.address = e.address;
        if (!existing.carBazarName && e.carBazarName) existing.carBazarName = e.carBazarName;
        if (e.customerType === 'CarBazar') existing.customerType = 'CarBazar';
        if ((e.entryDate || '') > existing.lastVisitDate) existing.lastVisitDate = e.entryDate;

        const vSet = vehicleSets.get(key)!;
        if (normReg && !vSet.has(normReg)) {
          vSet.add(normReg);
          existing.vehicles.push(e.registrationNumber.toUpperCase());
        }
      } else {
        const vSet = new Set<string>();
        const vehicles: string[] = [];
        if (normReg) {
          vSet.add(normReg);
          vehicles.push(e.registrationNumber.toUpperCase());
        }
        vehicleSets.set(key, vSet);
        map.set(key, {
          key,
          ownerName: name || 'Customer',
          contactNumber: (e.contactNumber || '').trim(),
          alternateContactNumber: (e.alternateContactNumber || '').trim(),
          address: (e.address || '').trim(),
          customerType: e.customerType === 'CarBazar' ? 'CarBazar' : 'General',
          carBazarName: (e.carBazarName || '').trim(),
          vehicles,
          lastVisitDate: e.entryDate || '',
        });
      }
    }

    // Also include active Car Bazar accounts that may not have entries yet
    for (const cb of carBazars) {
      if (cb.isDeleted) continue;
      const name = (cb.ownerName || cb.name || '').trim();
      if (!name && !cb.contactNumber) continue;
      const key = getPhoneDedupeKey(cb.contactNumber, name);
      if (!map.has(key)) {
        map.set(key, {
          key,
          ownerName: name || cb.name,
          contactNumber: (cb.contactNumber || '').trim(),
          alternateContactNumber: '',
          address: (cb.address || '').trim(),
          customerType: 'CarBazar',
          carBazarName: cb.name,
          vehicles: [],
          lastVisitDate: cb.openingBalanceDate || '',
        });
      } else {
        const existing = map.get(key)!;
        existing.customerType = 'CarBazar';
        if (!existing.carBazarName) existing.carBazarName = cb.name;
        if (!existing.address && cb.address) existing.address = cb.address;
      }
    }

    return Array.from(map.values());
  }, [entries, carBazars]);

  const counts = useMemo(() => {
    let general = 0;
    let bazar = 0;
    for (const c of allContacts) {
      if (c.customerType === 'CarBazar') bazar++;
      else general++;
    }
    return { all: allContacts.length, general, bazar };
  }, [allContacts]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allContacts
      .filter((c) => {
        if (tab !== 'ALL' && c.customerType !== tab) return false;
        if (!q) return true;
        return (
          c.ownerName.toLowerCase().includes(q) ||
          c.contactNumber.toLowerCase().includes(q) ||
          c.alternateContactNumber.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q) ||
          c.carBazarName.toLowerCase().includes(q) ||
          c.vehicles.some((v) => v.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortMode === 'recent') {
          return (b.lastVisitDate || '').localeCompare(a.lastVisitDate || '') || a.ownerName.localeCompare(b.ownerName);
        }
        return a.ownerName.localeCompare(b.ownerName);
      });
  }, [allContacts, tab, searchQuery, sortMode]);

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Contact className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>{pb.title}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {pb.subtitle} ({filtered.length} {pb.contactsCount})
          </p>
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

      {/* Filters & Search */}
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL', label: `${pb.tabAll} (${counts.all})` },
                { id: 'General', label: `${pb.tabGeneral} (${counts.general})` },
                { id: 'CarBazar', label: `${pb.tabCarBazar} (${counts.bazar})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  tab === item.id
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSortMode('az')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                sortMode === 'az'
                  ? 'bg-purple-100 dark:bg-purple-950/60 border-purple-400 text-purple-900 dark:text-purple-200'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {pb.sortAZ}
            </button>
            <button
              type="button"
              onClick={() => setSortMode('recent')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                sortMode === 'recent'
                  ? 'bg-purple-100 dark:bg-purple-950/60 border-purple-400 text-purple-900 dark:text-purple-200'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {pb.sortRecent}
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={pb.searchPlaceholder}
            className="w-full h-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </div>

      {/* Contact List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-14 px-6 text-center">
          <Contact className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">{pb.noContacts}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((c) => {
            const waPhone = normalizeIndianPhone(c.contactNumber);
            const cleanTel = c.contactNumber.replace(/[^+\d]/g, '');
            const cleanAltTel = c.alternateContactNumber.replace(/[^+\d]/g, '');

            return (
              <div
                key={c.key}
                className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      c.customerType === 'CarBazar'
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'
                        : 'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300'
                    }`}
                  >
                    {c.customerType === 'CarBazar' ? <Building2 className="w-5 h-5" /> : <User className="w-5 h-5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {c.ownerName}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        {c.customerType === 'CarBazar'
                          ? c.carBazarName || (lang === 'hi' ? 'डीलर खाता' : 'Dealer Account')
                          : 'General'}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                      {c.contactNumber || '—'}
                      {c.alternateContactNumber ? ` · ${c.alternateContactNumber}` : ''}
                    </div>
                    {c.address && (
                      <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{c.address}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Vehicle chips + Last Visit */}
                {(c.vehicles.length > 0 || c.lastVisitDate) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap gap-1.5">
                      {c.vehicles.slice(0, 5).map((v) => (
                        <span
                          key={v}
                          className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-200"
                        >
                          {v}
                        </span>
                      ))}
                      {c.vehicles.length > 5 && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-500">
                          +{c.vehicles.length - 5}
                        </span>
                      )}
                    </div>
                    {c.lastVisitDate && (
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {pb.lastVisit}: {formatDateDisplay(c.lastVisitDate)}
                      </span>
                    )}
                  </div>
                )}

                {/* Touch-friendly 48px action buttons */}
                <div className="flex flex-wrap gap-2">
                  {cleanTel ? (
                    <a
                      href={`tel:${cleanTel}`}
                      className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 px-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                    >
                      <Phone className="w-4 h-4 shrink-0" />
                      {pb.callBtn}
                    </a>
                  ) : (
                    <span className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 text-xs font-semibold">
                      <Phone className="w-4 h-4 shrink-0" />
                      —
                    </span>
                  )}

                  {cleanAltTel && (
                    <a
                      href={`tel:${cleanAltTel}`}
                      className="min-h-[48px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold transition-colors"
                    >
                      <Phone className="w-4 h-4 shrink-0" />
                      {pb.altCallBtn}
                    </a>
                  )}

                  {waPhone ? (
                    <a
                      href={`https://wa.me/${waPhone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      {pb.whatsappBtn}
                    </a>
                  ) : (
                    <span className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 text-xs font-semibold">
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      —
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
