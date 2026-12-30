import React, { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet } from 'lucide-react';
import type { CarBazarAccount, GarageProfile, Language, PaymentTransaction, VehicleEntry } from '../types/garage';
import { formatDateDisplay, formatINR, getStrings, todayISO } from '../lib/i18n';
import { aggregateGeneralCustomers, computeCarBazarLedger } from '../lib/garageStore';
import { exportGenericReportPDF, exportWorkbookExcel } from '../lib/exportService';

interface ReportsViewProps {
  lang: Language;
  profile: GarageProfile;
  entries: VehicleEntry[];
  payments: PaymentTransaction[];
  carBazars: CarBazarAccount[];
  canExport?: boolean;
  hasMoreEntries?: boolean;
  hasMorePayments?: boolean;
  loadingMore?: boolean;
  onLoadMoreData?: () => void;
}

type ReportType =
  | 'daily'
  | 'monthly'
  | 'yearly'
  | 'dateToDate'
  | 'billing'
  | 'payment'
  | 'due'
  | 'generalDue'
  | 'bazarDue'
  | 'vehicleWise'
  | 'customerWise';

export const ReportsView: React.FC<ReportsViewProps> = ({
  lang,
  profile,
  entries,
  payments,
  carBazars,
  canExport = true,
  hasMoreEntries = false,
  hasMorePayments = false,
  loadingMore = false,
  onLoadMoreData,
}) => {
  const t = getStrings(lang);
  const today = todayISO();
  const [reportType, setReportType] = useState<ReportType>('monthly');
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
  const [fromDate, setFromDate] = useState(`${new Date().getFullYear()}-01-01`);
  const [toDate, setToDate] = useState(today);

  const reportOptions: { id: ReportType; label: string; idleCls: string; activeCls: string }[] = [
    {
      id: 'daily',
      label: t.reports.daily,
      idleCls: 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-800/70 hover:bg-blue-100 dark:hover:bg-blue-900/50',
      activeCls: 'bg-blue-700 text-white border-blue-700 shadow-sm ring-2 ring-blue-300 dark:ring-blue-500/60',
    },
    {
      id: 'monthly',
      label: t.reports.monthly,
      idleCls: 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/50',
      activeCls: 'bg-indigo-600 text-white border-indigo-600 shadow-sm ring-2 ring-indigo-300 dark:ring-indigo-500/60',
    },
    {
      id: 'yearly',
      label: t.reports.yearly,
      idleCls: 'bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border-purple-200 dark:border-purple-800/70 hover:bg-purple-100 dark:hover:bg-purple-900/50',
      activeCls: 'bg-purple-700 text-white border-purple-700 shadow-sm ring-2 ring-purple-300 dark:ring-purple-500/60',
    },
    {
      id: 'dateToDate',
      label: t.reports.dateToDate,
      idleCls: 'bg-cyan-50 dark:bg-cyan-950/40 text-cyan-800 dark:text-cyan-200 border-cyan-200 dark:border-cyan-800/70 hover:bg-cyan-100 dark:hover:bg-cyan-900/50',
      activeCls: 'bg-cyan-700 text-white border-cyan-700 shadow-sm ring-2 ring-cyan-300 dark:ring-cyan-500/60',
    },
    {
      id: 'billing',
      label: t.reports.billing,
      idleCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/50',
      activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-300 dark:ring-emerald-500/60',
    },
    {
      id: 'payment',
      label: t.reports.payment,
      idleCls: 'bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 border-teal-200 dark:border-teal-800/70 hover:bg-teal-100 dark:hover:bg-teal-900/50',
      activeCls: 'bg-teal-700 text-white border-teal-700 shadow-sm ring-2 ring-teal-300 dark:ring-teal-500/60',
    },
    {
      id: 'due',
      label: t.reports.due,
      idleCls: 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800/70 hover:bg-red-100 dark:hover:bg-red-900/50',
      activeCls: 'bg-red-600 text-white border-red-600 shadow-sm ring-2 ring-red-300 dark:ring-red-500/60',
    },
    {
      id: 'generalDue',
      label: t.reports.generalDue,
      idleCls: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-900/50',
      activeCls: 'bg-amber-600 text-white border-amber-600 shadow-sm ring-2 ring-amber-300 dark:ring-amber-500/60',
    },
    {
      id: 'bazarDue',
      label: t.reports.bazarDue,
      idleCls: 'bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-200 border-orange-200 dark:border-orange-800/70 hover:bg-orange-100 dark:hover:bg-orange-900/50',
      activeCls: 'bg-orange-600 text-white border-orange-600 shadow-sm ring-2 ring-orange-300 dark:ring-orange-500/60',
    },
    {
      id: 'vehicleWise',
      label: t.reports.vehicleWise,
      idleCls: 'bg-slate-100 dark:bg-slate-800/70 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700',
      activeCls: 'bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-800 dark:border-slate-100 shadow-sm ring-2 ring-slate-400 dark:ring-slate-500/60',
    },
    {
      id: 'customerWise',
      label: t.reports.customerWise,
      idleCls: 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800/70 hover:bg-rose-100 dark:hover:bg-rose-900/50',
      activeCls: 'bg-rose-600 text-white border-rose-600 shadow-sm ring-2 ring-rose-300 dark:ring-rose-500/60',
    },
  ];

  const reportData = useMemo(() => {
    const activeEntries = entries.filter((e) => !e.isDeleted);
    const activePayments = payments.filter((p) => !p.isReversed);

    const byDateRange = (list: VehicleEntry[]) => {
      if (reportType === 'daily') return list.filter((e) => e.entryDate === selectedDate);
      if (reportType === 'monthly') return list.filter((e) => e.entryDate.startsWith(selectedMonth));
      if (reportType === 'yearly') return list.filter((e) => String(e.year) === selectedYear);
      if (reportType === 'dateToDate') return list.filter((e) => e.entryDate >= fromDate && e.entryDate <= toDate);
      return list;
    };

    if (reportType === 'payment') {
      const rows = activePayments
        .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
        .map((p) => [
          formatDateDisplay(p.paymentDate),
          p.transactionId,
          p.ownerName,
          p.registrationNumber || p.carBazarName || '-',
          p.paymentMode,
          p.referenceNumber || '-',
          p.amount,
        ]);
      const sum = activePayments.reduce((s, p) => s + p.amount, 0);
      const modes = {
        Cash: activePayments.filter((p) => p.paymentMode === 'Cash').reduce((s, p) => s + p.amount, 0),
        UPI: activePayments.filter((p) => p.paymentMode === 'UPI').reduce((s, p) => s + p.amount, 0),
        Bank: activePayments.filter((p) => p.paymentMode === 'Bank').reduce((s, p) => s + p.amount, 0),
        Card: activePayments.filter((p) => p.paymentMode === 'Card').reduce((s, p) => s + p.amount, 0),
        Other: activePayments.filter((p) => p.paymentMode === 'Other').reduce((s, p) => s + p.amount, 0),
      };
      return {
        title: t.reports.payment,
        subtitle: `${activePayments.length} transactions`,
        headers: ['Date', 'Txn ID', 'Customer', 'Vehicle / Bazar', 'Mode', 'Ref / UTR', 'Amount (Rs)'],
        rows,
        summary: `Total Collection: ${formatINR(sum)}  |  Cash: ${formatINR(modes.Cash)}  |  UPI: ${formatINR(modes.UPI)}  |  Bank: ${formatINR(modes.Bank)}  |  Card: ${formatINR(modes.Card)}`,
        modes,
      };
    }

    if (reportType === 'bazarDue') {
      const ledgers = carBazars.filter((c) => !c.isDeleted).map((c) => ({ acc: c, ...computeCarBazarLedger(c, activeEntries, activePayments) }));
      const rows = ledgers.map((l) => [l.acc.name, l.acc.ownerName || '-', l.acc.contactNumber || '-', l.entries.length, l.openingBalance, l.totalBills, l.totalPayments, l.closingBalance]);
      const total = ledgers.reduce((s, l) => s + l.closingBalance, 0);
      return {
        title: t.reports.bazarDue,
        subtitle: `${ledgers.length} accounts`,
        headers: ['Dealer Account', 'Owner', 'Phone', 'Cars', 'Opening', 'Bills', 'Paid', 'Closing Due'],
        rows,
        summary: `Total Dealer Account Closing Balance: ${formatINR(total)}`,
      };
    }

    if (reportType === 'customerWise') {
      const custs = aggregateGeneralCustomers(activeEntries);
      const rows = custs.map((c) => [c.ownerName, c.contactNumber || '-', c.entries.length, c.totalBilled, c.totalPaid, c.totalDue]);
      return {
        title: t.reports.customerWise,
        subtitle: `${custs.length} customers`,
        headers: ['Customer', 'Phone', 'Vehicles', 'Total Billed', 'Total Paid', 'Total Due'],
        rows,
        summary: `Total General Billing: ${formatINR(custs.reduce((s, c) => s + c.totalBilled, 0))} | Total Due: ${formatINR(custs.reduce((s, c) => s + c.totalDue, 0))}`,
      };
    }

    if (reportType === 'vehicleWise') {
      const map = new Map<string, { reg: string; model: string; owner: string; visits: number; bill: number; paid: number; due: number }>();
      activeEntries.forEach((e) => {
        const key = e.registrationNumber.toUpperCase();
        const ex = map.get(key);
        if (ex) {
          ex.visits++;
          ex.bill += e.billAmount;
          ex.paid += e.totalPaid;
          ex.due += e.dueAmount;
        } else {
          map.set(key, { reg: key, model: e.vehicleName, owner: e.ownerName, visits: 1, bill: e.billAmount, paid: e.totalPaid, due: e.dueAmount });
        }
      });
      const rows = Array.from(map.values()).map((v) => [v.reg, v.model, v.owner, v.visits, v.bill, v.paid, v.due]);
      return {
        title: t.reports.vehicleWise,
        subtitle: `${rows.length} vehicles`,
        headers: ['Reg No', 'Model', 'Owner', 'Visits', 'Total Bill', 'Paid', 'Due'],
        rows,
        summary: `Unique Vehicles Serviced: ${rows.length}`,
      };
    }

    let list = byDateRange(activeEntries);
    if (reportType === 'due') list = list.filter((e) => e.dueAmount > 0);
    if (reportType === 'generalDue') list = list.filter((e) => e.customerType === 'General' && e.dueAmount > 0);

    const totalBill = list.reduce((s, e) => s + e.billAmount, 0);
    const totalGst = list.reduce((s, e) => s + (e.totalGst || 0), 0);
    const totalPaid = list.reduce((s, e) => s + e.totalPaid, 0);
    const totalDue = list.reduce((s, e) => s + e.dueAmount, 0);

    const rows = list
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate))
      .map((e) => [
        formatDateDisplay(e.entryDate),
        `#${e.billNumber}${e.billType === 'GST' ? ' (GST)' : ''}`,
        e.registrationNumber,
        e.vehicleName,
        e.ownerName,
        e.customerType === 'CarBazar' ? e.carBazarName : 'General',
        e.billAmount,
        e.totalPaid,
        e.dueAmount,
      ]);

    return {
      title: reportOptions.find((o) => o.id === reportType)?.label || 'Report',
      subtitle:
        reportType === 'daily'
          ? formatDateDisplay(selectedDate)
          : reportType === 'monthly'
          ? selectedMonth
          : reportType === 'yearly'
          ? selectedYear
          : reportType === 'dateToDate'
          ? `${formatDateDisplay(fromDate)} - ${formatDateDisplay(toDate)}`
          : `${list.length} records`,
      headers: ['Date', 'Bill', 'Reg No', 'Vehicle', 'Customer', 'Type', 'Bill Amt', 'Paid', 'Due'],
      rows,
      summary: `Total Bill: ${formatINR(totalBill)}${totalGst > 0 ? `  |  GST: ${formatINR(totalGst)}` : ''}  |  Paid: ${formatINR(totalPaid)}  |  Due: ${formatINR(totalDue)}`,
    };
  }, [reportType, entries, payments, carBazars, selectedDate, selectedMonth, selectedYear, fromDate, toDate, t]);

  const handleExportExcel = () => {
    const objRows = reportData.rows.map((r) => {
      const obj: Record<string, unknown> = {};
      reportData.headers.forEach((h, i) => {
        obj[h] = r[i];
      });
      return obj;
    });
    exportWorkbookExcel([{ name: reportData.title, rows: objRows }], `GK_Garage_${reportType}_${today}.xlsx`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.reports.title}</h2>
        {canExport && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportGenericReportPDF(reportData.title, reportData.subtitle, reportData.headers, reportData.rows, reportData.summary, profile)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              {t.reports.exportPdf}
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {t.reports.exportExcel}
            </button>
          </div>
        )}
      </div>

      {/* Report Type Selector — Colorful Equal-Size 2-Column Mobile Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
        {reportOptions.map((opt) => {
          const isActive = reportType === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setReportType(opt.id)}
              className={`min-h-[48px] w-full px-2.5 py-2 rounded-xl text-[11px] sm:text-xs font-semibold leading-tight text-center border transition-all cursor-pointer flex items-center justify-center ${
                isActive ? opt.activeCls : opt.idleCls
              }`}
            >
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Date Filters */}
      <div className="flex flex-wrap items-center gap-3">
        {reportType === 'daily' && (
          <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className={inpCls} />
        )}
        {reportType === 'monthly' && (
          <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className={inpCls} />
        )}
        {reportType === 'yearly' && (
          <select value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)} className={inpCls}>
            {[2024, 2025, 2026, 2027, 2028].map((y) => (
              <option key={y} value={String(y)}>{y}</option>
            ))}
          </select>
        )}
        {reportType === 'dateToDate' && (
          <>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className={inpCls} />
            <span className="text-xs text-slate-500">→</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className={inpCls} />
          </>
        )}
      </div>

      {(hasMoreEntries || hasMorePayments) && onLoadMoreData && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-4 py-2.5 text-xs">
          <span className="text-amber-900 dark:text-amber-200 font-medium">
            {lang === 'hi'
              ? 'संपूर्ण रिपोर्ट और एक्सपोर्ट के लिए शेष पुराने रिकॉर्ड लोड करें।'
              : 'Older records remain on the server. Load more for complete reports & exports.'}
          </span>
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMoreData}
            className="h-8 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-semibold cursor-pointer"
          >
            {loadingMore
              ? lang === 'hi'
                ? 'लोड हो रहा है...'
                : 'Loading...'
              : lang === 'hi'
              ? 'और रिकॉर्ड लोड करें'
              : 'Load More Records'}
          </button>
        </div>
      )}

      {/* Summary Banner */}
      <div className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 px-5 py-3.5 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
        {reportData.summary}
      </div>

      {/* Payment Mode Breakdown Cards */}
      {'modes' in reportData && reportData.modes && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {(['Cash', 'UPI', 'Bank', 'Card', 'Other'] as const).map((m) => (
            <div key={m} className="rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-xs text-slate-500">{m === 'Bank' ? 'Bank Transfer' : m}</div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatINR(reportData.modes[m])}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Report Table */}
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {reportData.rows.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">{t.common.noData}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-left font-medium text-slate-500">
                  {reportData.headers.map((h) => (
                    <th key={h} className="py-3 px-3.5 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {reportData.rows.map((r, i) => (
                  <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {r.map((cell, ci) => (
                      <td key={ci} className="py-2.5 px-3.5 tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                        {typeof cell === 'number' && !reportData.headers[ci].includes('Cars') && !reportData.headers[ci].includes('Vehicles') && !reportData.headers[ci].includes('Visits')
                          ? formatINR(cell)
                          : cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

const inpCls =
  'rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100';
