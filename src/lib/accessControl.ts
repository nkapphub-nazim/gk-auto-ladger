import { doc, onSnapshot, setDoc, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { genId } from './garageStore';
import type {
  GarageAccessSchedule,
  MemberScheduleOverride,
} from '../types/garage';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export const DEFAULT_ACCESS_SCHEDULE: GarageAccessSchedule = {
  masterEnabled: true,
  scheduleEnabled: false,
  startTime: '10:00',
  endTime: '20:00',
  weeklyOffDays: [0], // Sunday off by default once schedule is turned on
  holidays: [],
  offMessage: '',
  timezone: DEFAULT_TIMEZONE,
  updatedByUid: '',
  updatedByEmail: '',
  updatedAt: '',
};

export const WEEKDAY_LABELS: { day: number; shortEn: string; shortHi: string; fullEn: string; fullHi: string }[] = [
  { day: 0, shortEn: 'Sun', shortHi: 'रवि', fullEn: 'Sunday', fullHi: 'रविवार' },
  { day: 1, shortEn: 'Mon', shortHi: 'सोम', fullEn: 'Monday', fullHi: 'सोमवार' },
  { day: 2, shortEn: 'Tue', shortHi: 'मंगल', fullEn: 'Tuesday', fullHi: 'मंगलवार' },
  { day: 3, shortEn: 'Wed', shortHi: 'बुध', fullEn: 'Wednesday', fullHi: 'बुधवार' },
  { day: 4, shortEn: 'Thu', shortHi: 'गुरु', fullEn: 'Thursday', fullHi: 'गुरुवार' },
  { day: 5, shortEn: 'Fri', shortHi: 'शुक्र', fullEn: 'Friday', fullHi: 'शुक्रवार' },
  { day: 6, shortEn: 'Sat', shortHi: 'शनि', fullEn: 'Saturday', fullHi: 'शनिवार' },
];

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const TIME_RE = /^[0-2][0-9]:[0-5][0-9]$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidTime(t: unknown): t is string {
  if (typeof t !== 'string' || !TIME_RE.test(t)) return false;
  const [h, m] = t.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function normalizeAccessSchedule(raw?: Partial<GarageAccessSchedule> | null): GarageAccessSchedule {
  if (!raw) return { ...DEFAULT_ACCESS_SCHEDULE, weeklyOffDays: [...DEFAULT_ACCESS_SCHEDULE.weeklyOffDays], holidays: [] };
  const weeklyOffDays = Array.isArray(raw.weeklyOffDays)
    ? Array.from(
        new Set(
          raw.weeklyOffDays
            .map((d) => Number(d))
            .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        )
      )
        .sort((a, b) => a - b)
        .slice(0, 7)
    : [...DEFAULT_ACCESS_SCHEDULE.weeklyOffDays];

  const holidays = Array.isArray(raw.holidays)
    ? Array.from(
        new Set(
          raw.holidays
            .map((d) => String(d || '').trim())
            .filter((d) => DATE_RE.test(d))
        )
      )
        .sort()
        .slice(0, 60)
    : [];

  return {
    masterEnabled: typeof raw.masterEnabled === 'boolean' ? raw.masterEnabled : true,
    scheduleEnabled: typeof raw.scheduleEnabled === 'boolean' ? raw.scheduleEnabled : false,
    startTime: isValidTime(raw.startTime) ? raw.startTime : '10:00',
    endTime: isValidTime(raw.endTime) ? raw.endTime : '20:00',
    weeklyOffDays,
    holidays,
    offMessage: typeof raw.offMessage === 'string' ? raw.offMessage.trim().slice(0, 300) : '',
    timezone:
      typeof raw.timezone === 'string' && raw.timezone.trim().length > 0 && raw.timezone.trim().length <= 64
        ? raw.timezone.trim()
        : DEFAULT_TIMEZONE,
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid.slice(0, 128) : '',
    updatedByEmail: typeof raw.updatedByEmail === 'string' ? raw.updatedByEmail.slice(0, 180) : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 64) : '',
  };
}

/**
 * Subscribe to the garage's working-hours & master Access On/Off schedule.
 */
export function subscribeAccessSchedule(
  garageId: string,
  onUpdate: (schedule: GarageAccessSchedule, loaded: boolean) => void
): Unsubscribe {
  const ref = doc(db, 'users', garageId, 'accessControl', 'schedule');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(normalizeAccessSchedule(null), true);
        return;
      }
      onUpdate(normalizeAccessSchedule(snap.data() as Partial<GarageAccessSchedule>), true);
    },
    () => {
      // Fail open to default schedule so users are not permanently stuck if offline/uninitialized
      onUpdate(normalizeAccessSchedule(null), true);
    }
  );
}

/**
 * Save garage-wide Access On/Off & Working-Hours schedule (Garage Admin only — enforced in firestore.rules).
 */
export async function saveAccessSchedule(params: {
  garageId: string;
  schedule: Pick<
    GarageAccessSchedule,
    'masterEnabled' | 'scheduleEnabled' | 'startTime' | 'endTime' | 'weeklyOffDays' | 'holidays' | 'offMessage' | 'timezone'
  >;
  updatedByUid: string;
  updatedByEmail: string;
}): Promise<GarageAccessSchedule> {
  const now = new Date().toISOString();
  const normalized = normalizeAccessSchedule({
    ...params.schedule,
    updatedByUid: params.updatedByUid,
    updatedByEmail: params.updatedByEmail,
    updatedAt: now,
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', params.garageId, 'accessControl', 'schedule'), normalized);
    const histRef = doc(db, 'users', params.garageId, 'editHistory', genId('hist'));
    batch.set(histRef, {
      ownerUid: params.garageId,
      entityType: 'staff',
      entityId: 'access_schedule',
      billNumber: 0,
      registrationNumber: '',
      action: 'update',
      summary: normalized.masterEnabled
        ? normalized.scheduleEnabled
          ? `Access schedule saved (${normalized.startTime}–${normalized.endTime}, off days: ${normalized.weeklyOffDays.join(',') || 'none'})`
          : 'Staff & Manager access set to ON (no schedule limit)'
        : 'Master Access switched OFF for all Staff & Managers',
      editedByEmail: normalized.updatedByEmail,
      changes: [
        { field: 'masterEnabled', from: '', to: String(normalized.masterEnabled) },
        { field: 'scheduleEnabled', from: '', to: String(normalized.scheduleEnabled) },
      ],
      createdAt: now,
    });
    await batch.commit();
    return normalized;
  } catch (err) {
    // Fallback single write if editHistory write ever fails for any reason
    try {
      await setDoc(doc(db, 'users', params.garageId, 'accessControl', 'schedule'), normalized);
      return normalized;
    } catch {
      handleFirestoreError(err, OperationType.WRITE, `users/${params.garageId}/accessControl/schedule`);
    }
  }
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function formatTime12h(hhmm: string): string {
  if (!isValidTime(hhmm)) return hhmm;
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h12}:${String(mRaw).padStart(2, '0')} ${period}`;
}

export function getZonedClockParts(
  nowMs: number,
  timeZone = DEFAULT_TIMEZONE
): {
  dateIso: string; // YYYY-MM-DD
  weekday: number; // 0=Sun..6=Sat
  hour: number;
  minute: number;
  second: number;
  minutesOfDay: number;
  time12h: string;
  weekdayLabelEn: string;
  weekdayLabelHi: string;
} {
  let safeTz = timeZone || DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: safeTz }).format(new Date(nowMs));
  } catch {
    safeTz = DEFAULT_TIMEZONE;
  }

  const d = new Date(nowMs);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const weekdayStr = get('weekday');
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  const second = Number(get('second'));
  const weekday = WEEKDAY_MAP[weekdayStr] ?? 0;
  const period = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const dayMeta = WEEKDAY_LABELS[weekday] || WEEKDAY_LABELS[0];

  return {
    dateIso: `${year}-${month}-${day}`,
    weekday,
    hour,
    minute,
    second,
    minutesOfDay: hour * 60 + minute,
    time12h: `${h12}:${String(minute).padStart(2, '0')} ${period}`,
    weekdayLabelEn: dayMeta.fullEn,
    weekdayLabelHi: dayMeta.fullHi,
  };
}

/**
 * Computes epoch ms for 23:59:59 today in the garage's timezone.
 */
export function getEndOfTodayMs(nowMs: number, timeZone = DEFAULT_TIMEZONE): number {
  const parts = getZonedClockParts(nowMs, timeZone);
  const secsLeft = (23 - parts.hour) * 3600 + (59 - parts.minute) * 60 + (59 - parts.second);
  return nowMs + Math.max(60, secsLeft) * 1000;
}

export function formatShortOvertimeUntil(untilMs: number | null | undefined, lang: 'hi' | 'en', timeZone = DEFAULT_TIMEZONE): string {
  if (!untilMs || !Number.isFinite(untilMs)) {
    return lang === 'hi' ? 'मैन्युअल बंद होने तक' : 'Until turned OFF';
  }
  const parts = getZonedClockParts(untilMs, timeZone);
  const [, mm, dd] = parts.dateIso.split('-');
  return `${dd}/${mm} · ${parts.time12h}`;
}

export function formatDisplayDate(dateIso: string): string {
  if (!DATE_RE.test(dateIso)) return dateIso;
  const [y, m, d] = dateIso.split('-');
  return `${d}/${m}/${y}`;
}

export type AccessDenyReason =
  | 'ok'
  | 'master_off'
  | 'force_off'
  | 'weekly_off'
  | 'holiday'
  | 'outside_hours';

export interface StaffAccessEvaluation {
  allowed: boolean;
  reason: AccessDenyReason;
  reasonTitleEn: string;
  reasonTitleHi: string;
  reasonDescEn: string;
  reasonDescHi: string;
  hoursLabel: string;
  currentTimeStr: string;
  currentDateIso: string;
  currentWeekdayEn: string;
  currentWeekdayHi: string;
  adminNote: string;
  isOvertimeOverride: boolean;
  overtimeUntilMs: number | null;
  overtimeExpired: boolean;
}

/**
 * Authoritative evaluator for Staff & Manager app access.
 * Garage Admin and Super Admin are NEVER locked out.
 */
export function evaluateStaffAccess(params: {
  isRealGarageAdmin: boolean;
  isSuperAdmin: boolean;
  schedule: GarageAccessSchedule;
  override?: MemberScheduleOverride | null;
  nowMs: number;
}): StaffAccessEvaluation {
  const { isRealGarageAdmin, isSuperAdmin, schedule, override, nowMs } = params;
  const tz = schedule.timezone || DEFAULT_TIMEZONE;
  const clock = getZonedClockParts(nowMs, tz);
  const hoursLabel = `${formatTime12h(schedule.startTime)} – ${formatTime12h(schedule.endTime)}`;
  const adminNote = (override?.note || '').trim() || schedule.offMessage || '';

  const base: StaffAccessEvaluation = {
    allowed: true,
    reason: 'ok',
    reasonTitleEn: 'Access Active',
    reasonTitleHi: 'एक्सेस चालू है',
    reasonDescEn: '',
    reasonDescHi: '',
    hoursLabel,
    currentTimeStr: clock.time12h,
    currentDateIso: clock.dateIso,
    currentWeekdayEn: clock.weekdayLabelEn,
    currentWeekdayHi: clock.weekdayLabelHi,
    adminNote,
    isOvertimeOverride: false,
    overtimeUntilMs: null,
    overtimeExpired: false,
  };

  // Never lock out Garage Admin or Super Admin
  if (isRealGarageAdmin || isSuperAdmin) {
    return base;
  }

  // Individual Force OFF blocks even during open garage hours
  if (override?.mode === 'force_off') {
    return {
      ...base,
      allowed: false,
      reason: 'force_off',
      reasonTitleEn: 'Your Access Is Turned OFF',
      reasonTitleHi: 'आपका एक्सेस बंद कर दिया गया है',
      reasonDescEn: 'The Garage Admin has temporarily paused access for your account.',
      reasonDescHi: 'गैराज एडमिन ने आपके खाते का एक्सेस अस्थायी रूप से बंद कर दिया है।',
    };
  }

  // Individual Overtime / Force ON overrides global schedule and master OFF
  let overtimeExpired = false;
  if (override?.mode === 'force_on') {
    const until =
      typeof override.overtimeUntilMs === 'number' && Number.isFinite(override.overtimeUntilMs)
        ? override.overtimeUntilMs
        : null;
    if (!until || nowMs < until) {
      return {
        ...base,
        allowed: true,
        isOvertimeOverride: true,
        overtimeUntilMs: until,
      };
    }
    overtimeExpired = true;
  }

  // Global master switch OFF blocks all staff & managers without active overtime
  if (!schedule.masterEnabled) {
    return {
      ...base,
      allowed: false,
      reason: 'master_off',
      overtimeExpired,
      reasonTitleEn: 'Garage Access Is Closed',
      reasonTitleHi: 'गैराज एक्सेस अभी बंद है',
      reasonDescEn: 'The Garage Admin has currently turned OFF app access for all staff and managers.',
      reasonDescHi: 'गैराज एडमिन ने अभी सभी स्टाफ और मैनेजर के लिए ऐप एक्सेस बंद रखा है।',
    };
  }

  // Working-hours schedule checks
  if (schedule.scheduleEnabled) {
    if (schedule.holidays.includes(clock.dateIso)) {
      return {
        ...base,
        allowed: false,
        reason: 'holiday',
        overtimeExpired,
        reasonTitleEn: 'Holiday — Access Closed',
        reasonTitleHi: 'आज अवकाश है — एक्सेस बंद है',
        reasonDescEn: `Today (${formatDisplayDate(clock.dateIso)}) is marked as a garage holiday. Staff and manager access is closed.`,
        reasonDescHi: `आज (${formatDisplayDate(clock.dateIso)}) गैराज का अवकाश है। आज स्टाफ व मैनेजर के लिए ऐप बंद रहेगा।`,
      };
    }

    if (schedule.weeklyOffDays.includes(clock.weekday)) {
      return {
        ...base,
        allowed: false,
        reason: 'weekly_off',
        overtimeExpired,
        reasonTitleEn: `${clock.weekdayLabelEn} Weekly Off`,
        reasonTitleHi: `${clock.weekdayLabelHi} — साप्ताहिक अवकाश`,
        reasonDescEn: `Today is a weekly off day. App access is closed for all staff and managers.`,
        reasonDescHi: `आज साप्ताहिक छुट्टी है। सभी स्टाफ और मैनेजर के लिए ऐप एक्सेस बंद है।`,
      };
    }

    const startMins = timeToMinutes(schedule.startTime);
    const endMins = timeToMinutes(schedule.endTime);
    const isOpen =
      startMins === endMins
        ? false
        : startMins < endMins
        ? clock.minutesOfDay >= startMins && clock.minutesOfDay < endMins
        : clock.minutesOfDay >= startMins || clock.minutesOfDay < endMins;

    if (!isOpen) {
      return {
        ...base,
        allowed: false,
        reason: 'outside_hours',
        overtimeExpired,
        reasonTitleEn: 'Outside Working Hours',
        reasonTitleHi: 'काम के समय से बाहर — एक्सेस बंद',
        reasonDescEn: `App access is allowed only during garage hours (${hoursLabel}).`,
        reasonDescHi: `स्टाफ और मैनेजर केवल गैराज के समय (${hoursLabel}) के दौरान ही ऐप इस्तेमाल कर सकते हैं।`,
      };
    }
  }

  return {
    ...base,
    overtimeExpired,
  };
}
