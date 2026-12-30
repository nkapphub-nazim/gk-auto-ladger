import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CarFront,
  ChevronRight,
  FilePlus2,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  Users,
  X,
} from 'lucide-react';
import type {
  EntryVehiclePrefill,
  GarageProfile,
  Language,
  UserPermissions,
  VehicleEntry,
  VehicleStatus,
} from '../types/garage';
import { formatDateDisplay, formatINR, statusLabels } from '../lib/i18n';
import { buildGeneralCustomerAccounts, type GeneralCustomerAccount } from '../lib/generalCustomers';
import { normalizeIndianPhone } from '../lib/exportService';
import { getAccessFlags } from '../lib/permissions';
import { useBackHandler } from '../lib/backStack';

interface GeneralCustomersViewProps {
  lang: Language;
  profile: GarageProfile;
  entries: VehicleEntry[];
  perms?: UserPermissions;
  isAdmin?: boolean;
  onSelectEntry: (entry: VehicleEntry) => void;
  onOpenNewEntryWithCustomer: (prefill: EntryVehiclePrefill) => void;
  onClose?: () => void;
}

function getStatusPillClass(status: VehicleStatus): string {
  if (status === 'Delivered') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
  }
  if (status === 'Ready') {
    return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800';
  }
  if (status === 'In Repair') {
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
}

function buildWhatsAppGeneralCustomerUrl(account: GeneralCustomerAccount, garageName: string, showDue: boolean, lang: Language): string {
  const digits = normalizeIndianPhone(account.contactNumber);
  if (!digits) return '';
  const carsText = account.vehicles.map((v) => v.registrationNumber).join(', ');
  const msg =
    lang === 'hi'
      ? `नमस्ते ${account.ownerName} जी,\n${garageName} से संदेश।\nआपकी गाड़ियां: ${carsText}${
          showDue && account.totalDue > 0 ? `\nकुल बकाया राशि: ${formatINR(account.totalDue)}` : ''
        }\nधन्यवाद!`
      : `Hello ${account.ownerName},\nMessage from ${garageName}.\nYour vehicles: ${carsText}${
          showDue && account.totalDue > 0 ? `\nTotal Due Amount: ${formatINR(account.totalDue)}` : ''
        }\nThank you!`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}

export const GeneralCustomersView: React.FC<GeneralCustomersViewProps> = ({
  lang,
  profile,
  entries,
  perms,
  isAdmin = true,
  onSelectEntry,
  onOpenNewEntryWithCustomer,
  onClose,
}) => {
  const accessFlags = perms && !isAdmin ? getAccessFlags(perms) : null;
  const allowBill = isAdmin || !accessFlags || accessFlags.canViewBillAmount;
  const allowPaid = isAdmin || !accessFlags || accessFlags.canViewPaidAmount;
  const allowDue = isAdmin || !accessFlags || accessFlags.canViewDueAmount;
  const todayScopeOnly = !isAdmin && accessFlags?.financialDateScope === 'today';
  const showTotalBill = allowBill && !todayScopeOnly;
  const showTotalPaid = allowPaid && !todayScopeOnly;
  const showTotalDue = allowDue && !todayScopeOnly;
  const canCreateEntry = isAdmin || !perms || (perms.pages.entry && perms.actions.entries.create);

  const [selectedId, setSelectedId] = useState<string>('');
  const [selectedRegFilter, setSelectedRegFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const accounts = useMemo(() => buildGeneralCustomerAccounts(entries), [entries]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return accounts;
    const qDigits = q.replace(/\D/g, '');
    return accounts.filter((a) => {
      if (a.ownerName.toLowerCase().includes(q)) return true;
      if (a.contactNumber.toLowerCase().includes(q)) return true;
      if (qDigits && a.phone10.includes(qDigits)) return true;
      if (a.address.toLowerCase().includes(q)) return true;
      return a.vehicles.some(
        (v) =>
          v.registrationNumber.toLowerCase().includes(q) ||
          v.vehicleName.toLowerCase().includes(q) ||
          v.vehicleCompany.toLowerCase().includes(q)
      );
    });
  }, [accounts, searchQuery]);

  const selectedAccount = useMemo(
    () => (selectedId ? accounts.find((a) => a.id === selectedId) || null : null),
    [accounts, selectedId]
  );

  useBackHandler(Boolean(selectedAccount), () => {
    setSelectedId('');
    setSelectedRegFilter('ALL');
  });

  const totals = useMemo(() => {
    let totalVehicles = 0;
    let totalBill = 0;
    let totalPaid = 0;
    let totalDue = 0;
    for (const a of accounts) {
      totalVehicles += a.vehicleCount;
      totalBill += a.totalBill;
      totalPaid += a.totalPaid;
      totalDue += a.totalDue;
    }
    return { totalCustomers: accounts.length, totalVehicles, totalBill, totalPaid, totalDue };
  }, [accounts]);

  const openAccount = (account: GeneralCustomerAccount) => {
    setSelectedId(account.id);
    setSelectedRegFilter('ALL');
  };

  if (selectedAccount) {
    const waUrl = buildWhatsAppGeneralCustomerUrl(
      selectedAccount,
      profile.garageName || 'GK Auto Ledger',
      showTotalDue,
      lang
    );
    const filteredEntries =
      selectedRegFilter === 'ALL'
        ? selectedAccount.entries
        : selectedAccount.entries.filter(
            (e) =>
              (e.registrationNumber || '').toUpperCase().replace(/[^A-Z0-9]/g, '') ===
              selectedRegFilter
          );

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setSelectedId('');
              setSelectedRegFilter('ALL');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{lang === 'hi' ? 'सभी जनरल ग्राहक' : 'All General Customers'}</span>
          </button>

          {canCreateEntry && (
            <button
              type="button"
              onClick={() =>
                onOpenNewEntryWithCustomer({
                  customerType: 'General',
                  ownerName: selectedAccount.ownerName,
                  contactNumber: selectedAccount.contactNumber,
                  alternateContactNumber: selectedAccount.alternateContactNumber,
                  address: selectedAccount.address,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold cursor-pointer shadow-sm"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>{lang === 'hi' ? 'नई गाड़ी एंट्री' : 'New Vehicle Entry'}</span>
            </button>
          )}
        </div>

        {/* Account Header Card */}
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                  {selectedAccount.ownerName}
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                  <CarFront className="w-3.5 h-3.5" />
                  {selectedAccount.vehicleCount}{' '}
                  {lang === 'hi' ? 'गाड़ियां' : 'Vehicles'}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1 font-mono">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  {selectedAccount.contactNumber}
                </span>
                {selectedAccount.address && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {selectedAccount.address}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`tel:${selectedAccount.contactNumber}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-950/80"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'कॉल' : 'Call'}</span>
              </a>
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-950/80"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {lang === 'hi' ? 'कुल एंट्री' : 'Total Visits'}
              </div>
              <div className="mt-0.5 text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {selectedAccount.totalEntries}
              </div>
            </div>
            {showTotalBill && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {lang === 'hi' ? 'कुल बिल' : 'Total Bill'}
                </div>
                <div className="mt-0.5 text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatINR(selectedAccount.totalBill)}
                </div>
              </div>
            )}
            {showTotalPaid && (
              <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60 p-3">
                <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  {lang === 'hi' ? 'कुल जमा' : 'Total Paid'}
                </div>
                <div className="mt-0.5 text-base sm:text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {formatINR(selectedAccount.totalPaid)}
                </div>
              </div>
            )}
            {showTotalDue && (
              <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 p-3">
                <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  {lang === 'hi' ? 'कुल बकाया' : 'Total Due'}
                </div>
                <div className="mt-0.5 text-base sm:text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                  {formatINR(selectedAccount.totalDue)}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Vehicles owned by this customer */}
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {lang === 'hi' ? 'ग्राहक की गाड़ियां' : 'Customer Vehicles'} ({selectedAccount.vehicleCount})
            </h3>
            {selectedRegFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedRegFilter('ALL')}
                className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {lang === 'hi' ? 'सभी दिखाएं' : 'Show All'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {selectedAccount.vehicles.map((v) => {
              const isSelected = selectedRegFilter === v.normalizedRegNo;
              return (
                <button
                  key={v.normalizedRegNo}
                  type="button"
                  onClick={() =>
                    setSelectedRegFilter((prev) =>
                      prev === v.normalizedRegNo ? 'ALL' : v.normalizedRegNo
                    )
                  }
                  className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-400 dark:border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                      {v.registrationNumber}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {v.visitCount} {lang === 'hi' ? 'बार' : v.visitCount === 1 ? 'visit' : 'visits'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 truncate">
                    {[v.vehicleCompany, v.vehicleName].filter(Boolean).join(' ') || '—'}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {lang === 'hi' ? 'अंतिम:' : 'Last:'} {formatDateDisplay(v.lastVisitDate)}
                    </span>
                    {showTotalDue && v.totalDue > 0 && (
                      <span className="font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                        {lang === 'hi' ? 'बकाया' : 'Due'} {formatINR(v.totalDue)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Service / Entry History */}
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {lang === 'hi' ? 'एंट्री इतिहास' : 'Entry History'} ({filteredEntries.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredEntries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => onSelectEntry(entry)}
                className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                      {entry.registrationNumber}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      #{entry.billNumber}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${getStatusPillClass(
                        entry.status
                      )}`}
                    >
                      {statusLabels[entry.status]?.[lang] || entry.status}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 truncate">
                    {entry.vehicleName || '—'} · {formatDateDisplay(entry.entryDate)}
                    {entry.meterReading > 0 ? ` · ${entry.meterReading.toLocaleString('en-IN')} km` : ''}
                  </div>
                  {entry.workDetails && (
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {entry.workDetails}
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  {allowBill && (
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatINR(entry.billAmount)}
                    </div>
                  )}
                  {allowDue && entry.dueAmount > 0 && (
                    <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                      {lang === 'hi' ? 'बकाया' : 'Due'} {formatINR(entry.dueAmount)}
                    </div>
                  )}
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-6 h-6 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>{lang === 'hi' ? 'जनरल ग्राहक खाता' : 'General Customer Account'}</span>
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {lang === 'hi'
              ? 'जिन जनरल ग्राहकों के नाम और मोबाइल नंबर एक समान हैं और जिनकी 2 या अधिक गाड़ियां हैं, उनका खाता यहां अपने आप बनता है।'
              : 'Automatically groups General customers who share the same name and mobile number with 2 or more distinct vehicles.'}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'hi' ? 'बंद करें' : 'Close'}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A26] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {lang === 'hi' ? 'कुल ग्राहक खाते' : 'Total Accounts'}
          </div>
          <div className="mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {totals.totalCustomers}
          </div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {lang === 'hi' ? 'कुल गाड़ियां' : 'Total Vehicles'}
          </div>
          <div className="mt-0.5 text-lg font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
            {totals.totalVehicles}
          </div>
        </div>
        {showTotalBill && (
          <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {lang === 'hi' ? 'कुल बिलिंग' : 'Total Billed'}
            </div>
            <div className="mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatINR(totals.totalBill)}
            </div>
          </div>
        )}
        {showTotalDue && (
          <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 p-3">
            <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
              {lang === 'hi' ? 'कुल बकाया' : 'Total Due'}
            </div>
            <div className="mt-0.5 text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums">
              {formatINR(totals.totalDue)}
            </div>
          </div>
        )}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            lang === 'hi'
              ? 'ग्राहक का नाम, मोबाइल नंबर या गाड़ी नंबर से खोजें...'
              : 'Search by customer name, mobile number, or vehicle number...'
          }
          className="w-full h-11 pl-10 pr-10 rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={lang === 'hi' ? 'खोज साफ़ करें' : 'Clear search'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Account List */}
      {filteredAccounts.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
          <Users className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-300">
            {searchQuery
              ? lang === 'hi'
                ? 'खोज के अनुसार कोई जनरल ग्राहक खाता नहीं मिला।'
                : 'No General customer account matches your search.'
              : lang === 'hi'
              ? 'अभी कोई मल्टी-कार जनरल ग्राहक खाता नहीं है।'
              : 'No multi-car General customer accounts yet.'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {lang === 'hi'
              ? 'जब एक ही नाम और 10-अंक मोबाइल नंबर वाले General ग्राहक की 2 या उससे अधिक अलग-अलग गाड़ियों की एंट्री होंगी, तो उसका खाता यहां अपने आप दिखाई देगा।'
              : 'When a General customer with the same name and 10-digit mobile number has entries for 2 or more different vehicles, their account will appear here automatically.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredAccounts.map((account) => {
            const waUrl = buildWhatsAppGeneralCustomerUrl(
              account,
              profile.garageName || 'GK Auto Ledger',
              showTotalDue,
              lang
            );
            return (
              <div
                key={account.id}
                className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 transition-colors p-3.5 sm:p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => openAccount(account)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                        {account.ownerName}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                        <CarFront className="w-3 h-3" />
                        {account.vehicleCount} {lang === 'hi' ? 'गाड़ियां' : 'Cars'}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        {account.contactNumber}
                      </span>
                      <span>
                        {account.totalEntries}{' '}
                        {lang === 'hi' ? 'एंट्री' : account.totalEntries === 1 ? 'visit' : 'visits'}
                      </span>
                      <span>
                        {lang === 'hi' ? 'अंतिम:' : 'Last:'} {formatDateDisplay(account.lastVisitDate)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {account.vehicles.map((v) => (
                        <span
                          key={v.normalizedRegNo}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200"
                        >
                          {v.registrationNumber}
                          {v.vehicleName ? (
                            <span className="font-sans font-normal text-slate-500 dark:text-slate-400">
                              ({v.vehicleName})
                            </span>
                          ) : null}
                        </span>
                      ))}
                    </div>
                  </button>

                  <div className="flex flex-col items-end justify-between gap-2 shrink-0">
                    {showTotalDue && (
                      <div className="text-right">
                        <div className="text-[10px] font-medium text-slate-400">
                          {lang === 'hi' ? 'बकाया' : 'Due'}
                        </div>
                        <div
                          className={`text-sm font-bold tabular-nums ${
                            account.totalDue > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {formatINR(account.totalDue)}
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => openAccount(account)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer"
                    >
                      <span>{lang === 'hi' ? 'देखें' : 'Open'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 flex-wrap">
                  <a
                    href={`tel:${account.contactNumber}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-[11px] font-semibold hover:bg-blue-100 dark:hover:bg-blue-950/80"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{lang === 'hi' ? 'कॉल' : 'Call'}</span>
                  </a>
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-950/80"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                  {canCreateEntry && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenNewEntryWithCustomer({
                          customerType: 'General',
                          ownerName: account.ownerName,
                          contactNumber: account.contactNumber,
                          alternateContactNumber: account.alternateContactNumber,
                          address: account.address,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-950/80 cursor-pointer ml-auto"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      <span>{lang === 'hi' ? 'नई एंट्री' : 'New Entry'}</span>
                    </button>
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
