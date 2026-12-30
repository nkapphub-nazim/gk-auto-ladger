import type {
  AvgInputUnit,
  AvgSource,
  GarageProfile,
  Language,
  ReminderDueReason,
  ReminderLiveState,
  ReminderStatus,
  ServiceReminder,
} from '../types/garage';
import { formatDateDisplay, todayISO } from './i18n';
import { normalizeIndianPhone } from './exportService';

export const ISO_DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const MAX_KM_PER_DAY = 2000;
export const DEFAULT_INTERVAL_KM = 10000;
export const DEFAULT_INTERVAL_MONTHS = 12;
export const DEFAULT_ALERT_DAYS_BEFORE = 15;

export function normalizeRegNo(reg: string): string {
  return String(reg || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 32);
}

export function isValidISODate(dateStr: string | undefined | null): boolean {
  if (!dateStr || !ISO_DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (y < 1970 || y > 2150 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseISODate(dateStr: string): Date {
  const safe = isValidISODate(dateStr) ? dateStr : todayISO();
  const [y, m, d] = safe.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatISODate(utcDate: Date): string {
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDaysISO(later: string, earlier: string): number {
  const a = parseISODate(later).getTime();
  const b = parseISODate(earlier).getTime();
  return Math.round((a - b) / 86400000);
}

export function addDaysISO(dateStr: string, days: number): string {
  const dt = parseISODate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + Math.trunc(days));
  return formatISODate(dt);
}

/**
 * Pure UTC calendar month addition clamped to valid last day of target month.
 * Handles Jan 31 + 1 month -> Feb 28 (or Feb 29 on leap years).
 */
export function addMonthsSafeISO(dateStr: string, months: number): string {
  const dt = parseISODate(dateStr);
  const startYear = dt.getUTCFullYear();
  const startMonth = dt.getUTCMonth();
  const startDay = dt.getUTCDate();

  const totalMonths = startYear * 12 + startMonth + Math.trunc(months);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;

  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(startDay, daysInTargetMonth);
  return formatISODate(new Date(Date.UTC(targetYear, targetMonth, clampedDay)));
}

export function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function clampKmPerDay(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.min(MAX_KM_PER_DAY, round2(val));
}

export function convertManualAvgToPerDay(avgInputValue: number, avgInputUnit: AvgInputUnit): number {
  const raw = Math.max(0, Number(avgInputValue) || 0);
  if (raw <= 0) return 0;
  const perDay = avgInputUnit === 'month' ? raw / 30 : raw;
  return clampKmPerDay(perDay);
}

export function calculateEffectiveAvgKmPerDay(params: {
  avgInputValue: number;
  avgInputUnit: AvgInputUnit;
  lastServiceDate: string;
  lastServiceKm: number;
  latestOdometerDate?: string;
  latestOdometerKm?: number;
  isNonServiceVisit?: boolean;
}): {
  avgKmPerDayManual: number;
  avgKmPerDayEffective: number;
  avgSource: AvgSource;
  observedKmPerDay: number | null;
  daysElapsed: number;
} {
  const avgKmPerDayManual = convertManualAvgToPerDay(params.avgInputValue, params.avgInputUnit);
  const lastKm = Math.max(0, Number(params.lastServiceKm) || 0);
  const latestKm = Math.max(0, Number(params.latestOdometerKm ?? lastKm) || 0);
  const lastDate = isValidISODate(params.lastServiceDate) ? params.lastServiceDate : todayISO();
  const visitDate =
    params.latestOdometerDate && isValidISODate(params.latestOdometerDate)
      ? params.latestOdometerDate
      : lastDate;

  const daysElapsed = Math.max(0, diffDaysISO(visitDate, lastDate));

  if (params.isNonServiceVisit && latestKm > lastKm && daysElapsed >= 1) {
    const rawObserved = (latestKm - lastKm) / daysElapsed;
    const observed = clampKmPerDay(rawObserved);
    if (observed > 0) {
      // If actual pace is HIGHER than the previously assumed manual average,
      // adopt the faster observed pace immediately (clamped to MAX_KM_PER_DAY)
      // so the next reminder shows sooner instead of being ignored or delayed.
      if (avgKmPerDayManual <= 0 || observed > avgKmPerDayManual) {
        return {
          avgKmPerDayManual,
          avgKmPerDayEffective: observed,
          avgSource: 'observed',
          observedKmPerDay: observed,
          daysElapsed,
        };
      }
      // If actual pace is slower than manual, only gently blend once >= 15 days have elapsed
      if (daysElapsed >= 15) {
        const weight = Math.min(0.85, daysElapsed / 90);
        const blended = round2(observed * weight + avgKmPerDayManual * (1 - weight));
        return {
          avgKmPerDayManual,
          avgKmPerDayEffective: clampKmPerDay(blended),
          avgSource: 'blended',
          observedKmPerDay: observed,
          daysElapsed,
        };
      }
    }
  }

  return {
    avgKmPerDayManual,
    avgKmPerDayEffective: avgKmPerDayManual,
    avgSource: 'manual',
    observedKmPerDay: null,
    daysElapsed,
  };
}

export interface ScheduleInput {
  lastServiceDate: string;
  lastServiceKm: number;
  latestOdometerKm: number;
  latestOdometerDate: string;
  intervalKm: number;
  intervalMonths: number;
  alertDaysBefore: number;
  avgKmPerDayEffective: number;
  status: ReminderStatus;
  snoozedUntilDate?: string;
}

export interface ComputedSchedule {
  nextDueKm: number;
  remainingKm: number;
  nextDueByKmDate: string;
  nextDueByTimeDate: string;
  nextDueDate: string;
  effectiveDueDate: string;
  dueReason: ReminderDueReason;
  alertStartDate: string;
  progressPct: number;
}

export function computeReminderSchedule(input: ScheduleInput): ComputedSchedule {
  const safeLastDate = isValidISODate(input.lastServiceDate) ? input.lastServiceDate : todayISO();
  const safeLatestDate = isValidISODate(input.latestOdometerDate) ? input.latestOdometerDate : safeLastDate;
  const lastKm = Math.max(0, Math.round(Number(input.lastServiceKm) || 0));
  const latestKm = Math.max(0, Math.round(Number(input.latestOdometerKm) || 0));
  const intervalKm = Math.max(100, Math.min(500000, Math.round(Number(input.intervalKm) || DEFAULT_INTERVAL_KM)));
  const intervalMonths = Math.max(1, Math.min(120, Math.round(Number(input.intervalMonths) || DEFAULT_INTERVAL_MONTHS)));
  const alertDaysBefore = Math.max(1, Math.min(90, Math.round(Number(input.alertDaysBefore) || DEFAULT_ALERT_DAYS_BEFORE)));
  const avgKm = clampKmPerDay(input.avgKmPerDayEffective);

  const nextDueKm = lastKm + intervalKm;
  const remainingKm = Math.max(0, nextDueKm - latestKm);
  const drivenSinceService = Math.max(0, latestKm - lastKm);
  const progressPct = intervalKm > 0 ? Math.min(100, Math.round((drivenSinceService / intervalKm) * 100)) : 0;

  const nextDueByTimeDate = addMonthsSafeISO(safeLastDate, intervalMonths);

  let nextDueByKmDate = '';
  if (remainingKm === 0) {
    nextDueByKmDate = safeLatestDate || todayISO();
  } else if (avgKm > 0) {
    const daysToGo = Math.ceil(remainingKm / avgKm);
    nextDueByKmDate = addDaysISO(safeLatestDate, Math.min(3650, Math.max(0, daysToGo)));
  }

  let nextDueDate = nextDueByTimeDate;
  let dueReason: ReminderDueReason = 'time';

  if (nextDueByKmDate) {
    const diff = diffDaysISO(nextDueByKmDate, nextDueByTimeDate);
    if (Math.abs(diff) <= 3) {
      nextDueDate = diff <= 0 ? nextDueByKmDate : nextDueByTimeDate;
      dueReason = 'both';
    } else if (diff < 0) {
      nextDueDate = nextDueByKmDate;
      dueReason = 'km';
    } else {
      nextDueDate = nextDueByTimeDate;
      dueReason = 'time';
    }
  }

  const hasValidSnooze =
    input.status === 'snoozed' && !!input.snoozedUntilDate && isValidISODate(input.snoozedUntilDate);

  const effectiveDueDate = hasValidSnooze ? input.snoozedUntilDate! : nextDueDate;
  if (hasValidSnooze) {
    dueReason = 'snoozed';
  }

  const alertStartDate = addDaysISO(effectiveDueDate, -alertDaysBefore);

  return {
    nextDueKm,
    remainingKm,
    nextDueByKmDate,
    nextDueByTimeDate,
    nextDueDate,
    effectiveDueDate,
    dueReason,
    alertStartDate,
    progressPct,
  };
}

export function getEffectiveDueDate(r: Pick<ServiceReminder, 'status' | 'snoozedUntilDate' | 'nextDueDate'>): string {
  if (r.status === 'snoozed' && r.snoozedUntilDate && isValidISODate(r.snoozedUntilDate)) {
    return r.snoozedUntilDate;
  }
  return r.nextDueDate;
}

function isNearlyDueByKm(
  r: Partial<Pick<ServiceReminder, 'nextDueKm' | 'latestOdometerKm' | 'lastServiceKm' | 'intervalKm'>>
): boolean {
  const nextDueKm = Number(r.nextDueKm) || 0;
  const latestKm = Number(r.latestOdometerKm) || 0;
  const lastKm = Number(r.lastServiceKm) || 0;
  const intervalKm = Number(r.intervalKm) || DEFAULT_INTERVAL_KM;
  if (nextDueKm <= 0 || latestKm <= lastKm) return false;
  const remainingKm = nextDueKm - latestKm;
  return remainingKm <= Math.max(500, Math.round(intervalKm * 0.1));
}

export function getReminderLiveState(
  r: Pick<ServiceReminder, 'status' | 'snoozedUntilDate' | 'nextDueDate' | 'alertStartDate'> &
    Partial<Pick<ServiceReminder, 'nextDueKm' | 'latestOdometerKm' | 'lastServiceKm' | 'intervalKm'>>,
  today = todayISO()
): ReminderLiveState {
  if (r.status === 'paused') return 'paused';
  if (r.status === 'off') return 'off';

  if (
    r.status === 'active' &&
    typeof r.nextDueKm === 'number' &&
    r.nextDueKm > 0 &&
    typeof r.latestOdometerKm === 'number' &&
    typeof r.lastServiceKm === 'number' &&
    r.latestOdometerKm > r.lastServiceKm &&
    r.latestOdometerKm >= r.nextDueKm
  ) {
    return 'overdue';
  }

  const effectiveDue = getEffectiveDueDate(r);
  if (!isValidISODate(effectiveDue)) return isNearlyDueByKm(r) ? 'due_soon' : 'upcoming';

  if (today > effectiveDue) return 'overdue';
  if (isValidISODate(r.alertStartDate) && today >= r.alertStartDate && today <= effectiveDue) {
    return 'due_soon';
  }
  if (r.status === 'active' && isNearlyDueByKm(r)) {
    return 'due_soon';
  }
  return 'upcoming';
}

export function getDaysDeltaFromDue(
  r: Pick<ServiceReminder, 'status' | 'snoozedUntilDate' | 'nextDueDate'>,
  today = todayISO()
): number {
  const effectiveDue = getEffectiveDueDate(r);
  if (!isValidISODate(effectiveDue)) return 0;
  return diffDaysISO(effectiveDue, today); // negative => overdue, 0 => today, positive => days left
}

/**
 * Returns true for active/snoozed reminders that should surface on the Dashboard
 * "Current Month / Alerting" counter & drill-down so nothing is missed across month-ends.
 */
export function isCurrentMonthAlert(
  r: Pick<ServiceReminder, 'status' | 'snoozedUntilDate' | 'nextDueDate' | 'alertStartDate'> &
    Partial<Pick<ServiceReminder, 'nextDueKm' | 'latestOdometerKm' | 'lastServiceKm' | 'intervalKm'>>,
  today = todayISO()
): boolean {
  if (r.status === 'paused' || r.status === 'off') return false;
  if (r.status === 'active' && isNearlyDueByKm(r)) return true;
  const effectiveDue = getEffectiveDueDate(r);
  if (!isValidISODate(effectiveDue)) return false;

  const currentMonth = today.slice(0, 7);
  if (effectiveDue.slice(0, 7) === currentMonth) return true;
  if (today > effectiveDue) return true; // overdue
  if (isValidISODate(r.alertStartDate) && today >= r.alertStartDate) return true; // inside early alert window
  return false;
}

export function buildServiceReminderWhatsAppUrl(
  r: ServiceReminder,
  profile: GarageProfile,
  lang: Language,
  today = todayISO()
): string {
  const phone = normalizeIndianPhone(r.contactNumber);
  const garageName = profile.garageName || 'GK Auto Ledger';
  const effectiveDue = getEffectiveDueDate(r);
  const delta = getDaysDeltaFromDue(r, today);
  const statusLineHi =
    delta < 0
      ? `सर्विस ड्यू तारीख निकल चुकी है (${Math.abs(delta)} दिन पहले: ${formatDateDisplay(effectiveDue)})`
      : delta === 0
      ? `आज (${formatDateDisplay(effectiveDue)}) सर्विस ड्यू है`
      : `आगामी सर्विस ड्यू तारीख: *${formatDateDisplay(effectiveDue)}* (${delta} दिन शेष)`;
  const statusLineEn =
    delta < 0
      ? `Your service is overdue by ${Math.abs(delta)} days (due ${formatDateDisplay(effectiveDue)}).`
      : delta === 0
      ? `Your vehicle service is due today (${formatDateDisplay(effectiveDue)}).`
      : `Upcoming service due date: *${formatDateDisplay(effectiveDue)}* (${delta} days left).`;

  const contactLine = profile.phone ? `\n📞 ${profile.phone}` : '';

  const text =
    lang === 'hi'
      ? `नमस्ते *${r.ownerName}* जी,\n\n*${garageName}* की तरफ से आपकी गाड़ी की सर्विस का विनम्र रिमाइंडर:\n🚗 गाड़ी: *${r.vehicleCompany ? r.vehicleCompany + ' ' : ''}${r.vehicleName}* (${r.registrationNumber})\n📍 पिछली सर्विस: ${formatDateDisplay(r.lastServiceDate)} (${r.lastServiceKm.toLocaleString('en-IN')} KM)\n📏 अगली सर्विस KM: *${r.nextDueKm.toLocaleString('en-IN')} KM*${r.latestOdometerKm > 0 ? ` (अंतिम मीटर: ${r.latestOdometerKm.toLocaleString('en-IN')} KM)` : ''}\n📅 ${statusLineHi}\n\nसमय पर सर्विस से गाड़ी का माइलेज और इंजन सुरक्षित रहता है। बुकिंग या किसी जानकारी के लिए संपर्क करें।${contactLine}\nधन्यवाद! 🙏`
      : `Hello *${r.ownerName}*,\n\nFriendly service reminder from *${garageName}*:\n🚗 Vehicle: *${r.vehicleCompany ? r.vehicleCompany + ' ' : ''}${r.vehicleName}* (${r.registrationNumber})\n📍 Last Service: ${formatDateDisplay(r.lastServiceDate)} (${r.lastServiceKm.toLocaleString('en-IN')} KM)\n📏 Next Service Due KM: *${r.nextDueKm.toLocaleString('en-IN')} KM*${r.latestOdometerKm > 0 ? ` (Last meter: ${r.latestOdometerKm.toLocaleString('en-IN')} KM)` : ''}\n📅 ${statusLineEn}\n\nTimely servicing keeps your engine healthy and improves mileage. Please contact us to schedule your visit.${contactLine}\nThank you! 🙏`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
