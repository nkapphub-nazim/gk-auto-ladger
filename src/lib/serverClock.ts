import { doc, getDocFromServer, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { db } from './firebase';

const MAX_SKEW_MS = 5 * 60 * 1000; // 5 minutes tolerance before flagging clock mismatch
const OFFLINE_GRACE_MS = 24 * 60 * 60 * 1000; // 24h max offline elapsed trust window
const SESSION_KEY = 'gk_client_session_id';

export interface TrustedClockSnapshot {
  serverMs: number;
  deviceMs: number;
  skewMs: number; // deviceMs - serverMs
  skewDetected: boolean;
  source: 'firestore' | 'http' | 'offline_monotonic';
  capturedPerfMs: number;
  online: boolean;
}

let lastSnapshot: TrustedClockSnapshot | null = null;

export function getOrCreateSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const rand =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : Math.random().toString(36).slice(2, 18);
    const sid = `sid_${rand}`;
    window.sessionStorage.setItem(SESSION_KEY, sid);
    return sid;
  } catch {
    return 'sid_ephemeral';
  }
}

export function getDeviceMeta(): {
  userAgent: string;
  platform: string;
  ipHashOrSessionId: string;
} {
  return {
    userAgent: typeof navigator !== 'undefined' ? (navigator.userAgent || '').slice(0, 220) : '',
    platform: typeof navigator !== 'undefined' ? (navigator.platform || '').slice(0, 80) : '',
    ipHashOrSessionId: getOrCreateSessionId(),
  };
}

export function tsToMs(val: unknown): number | null {
  if (!val) return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'object' && val !== null) {
    const maybe = val as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof maybe.toMillis === 'function') {
      try {
        return maybe.toMillis();
      } catch {
        return null;
      }
    }
    if (typeof maybe.seconds === 'number') {
      return maybe.seconds * 1000 + Math.round((maybe.nanoseconds || 0) / 1e6);
    }
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Fetches trusted server time via Firestore serverTimestamp() probe document
 * (falls back to HTTP Date header if probe write is unavailable, then monotonic offline fallback).
 */
export async function fetchTrustedServerTime(uid: string, maxSeenServerMs = 0): Promise<TrustedClockSnapshot> {
  const perfNow = typeof performance !== 'undefined' ? performance.now() : 0;
  const deviceNow = Date.now();
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

  if (isOnline && uid) {
    try {
      const probeRef = doc(db, 'clockProbes', uid);
      await setDoc(probeRef, { uid, t: serverTimestamp() });
      const snap = await getDocFromServer(probeRef);
      const serverTs = snap.data()?.t;
      const ms = tsToMs(serverTs);
      if (ms && ms > 0) {
        const effectiveMs = Math.max(ms, maxSeenServerMs || 0);
        const skewMs = deviceNow - ms;
        const result: TrustedClockSnapshot = {
          serverMs: effectiveMs,
          deviceMs: deviceNow,
          skewMs,
          skewDetected: Math.abs(skewMs) > MAX_SKEW_MS,
          source: 'firestore',
          capturedPerfMs: perfNow,
          online: true,
        };
        lastSnapshot = result;
        return result;
      }
    } catch {
      // Fall through to HTTP Date header check
    }
  }

  if (isOnline) {
    try {
      const res = await fetch(window.location.origin + '/', {
        method: 'HEAD',
        cache: 'no-store',
      });
      const dateHeader = res.headers.get('Date');
      if (dateHeader) {
        const ms = Date.parse(dateHeader);
        if (Number.isFinite(ms)) {
          const effectiveMs = Math.max(ms, maxSeenServerMs || 0);
          const skewMs = deviceNow - ms;
          const result: TrustedClockSnapshot = {
            serverMs: effectiveMs,
            deviceMs: deviceNow,
            skewMs,
            skewDetected: Math.abs(skewMs) > MAX_SKEW_MS,
            source: 'http',
            capturedPerfMs: perfNow,
            online: true,
          };
          lastSnapshot = result;
          return result;
        }
      }
    } catch {
      // Fall through to offline monotonic fallback
    }
  }

  // Offline monotonic fallback anchored to last verified server timestamp
  const baseMs = lastSnapshot?.serverMs || maxSeenServerMs || deviceNow;
  const elapsed = lastSnapshot ? Math.max(0, perfNow - lastSnapshot.capturedPerfMs) : 0;
  const clampedElapsed = Math.min(elapsed, OFFLINE_GRACE_MS);
  const approxServerMs = Math.max(baseMs + clampedElapsed, maxSeenServerMs || 0);
  const skewMs = deviceNow - approxServerMs;
  const fallback: TrustedClockSnapshot = {
    serverMs: approxServerMs,
    deviceMs: deviceNow,
    skewMs,
    skewDetected: lastSnapshot ? Math.abs(skewMs) > MAX_SKEW_MS : false,
    source: 'offline_monotonic',
    capturedPerfMs: perfNow,
    online: false,
  };
  return fallback;
}

/**
 * Returns the live monotonic server-anchored timestamp (ms) without hitting the network.
 */
export function getCurrentTrustedMs(fallbackMaxSeenMs = 0): number {
  if (lastSnapshot) {
    const perfNow = typeof performance !== 'undefined' ? performance.now() : 0;
    const elapsed = Math.max(0, perfNow - lastSnapshot.capturedPerfMs);
    return Math.max(lastSnapshot.serverMs + elapsed, fallbackMaxSeenMs || 0);
  }
  return Math.max(Date.now(), fallbackMaxSeenMs || 0);
}

/**
 * Computes whole remaining days (ceil) and formatted countdown parts from trusted server ms.
 */
export function computeRemainingTime(endsMs: number | null | undefined, nowMs: number): {
  expired: boolean;
  remainingMs: number;
  daysLeft: number;
  hoursLeft: number;
  labelEn: string;
  labelHi: string;
} {
  if (!endsMs || !Number.isFinite(endsMs)) {
    return {
      expired: true,
      remainingMs: 0,
      daysLeft: 0,
      hoursLeft: 0,
      labelEn: 'Expired',
      labelHi: 'समाप्त',
    };
  }
  const remainingMs = endsMs - nowMs;
  if (remainingMs <= 0) {
    return {
      expired: true,
      remainingMs: 0,
      daysLeft: 0,
      hoursLeft: 0,
      labelEn: 'Expired',
      labelHi: 'समाप्त',
    };
  }
  const totalHours = Math.ceil(remainingMs / (1000 * 60 * 60));
  const daysLeft = Math.floor(totalHours / 24);
  const hoursLeft = totalHours % 24;
  if (daysLeft >= 1) {
    return {
      expired: false,
      remainingMs,
      daysLeft: Math.ceil(remainingMs / (1000 * 60 * 60 * 24)),
      hoursLeft,
      labelEn: `${daysLeft}d ${hoursLeft}h left`,
      labelHi: `${daysLeft} दिन ${hoursLeft} घंटे शेष`,
    };
  }
  const minsLeft = Math.max(1, Math.ceil(remainingMs / (1000 * 60)));
  if (totalHours >= 1) {
    return {
      expired: false,
      remainingMs,
      daysLeft: 1,
      hoursLeft: totalHours,
      labelEn: `${totalHours}h left`,
      labelHi: `${totalHours} घंटे शेष`,
    };
  }
  return {
    expired: false,
    remainingMs,
    daysLeft: 1,
    hoursLeft: 0,
    labelEn: `${minsLeft}m left`,
    labelHi: `${minsLeft} मिनट शेष`,
  };
}
