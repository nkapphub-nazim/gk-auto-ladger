import { doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { generatePinSalt } from './garageStore';
import type {
  LockerAutoLockMode,
  LockerLockType,
  PaymentLockerConfig,
} from '../types/garage';

export const DEFAULT_PAYMENT_LOCKER: PaymentLockerConfig = {
  enabled: false,
  lockType: 'pin',
  autoLockMode: 'manual',
  autoLockMinutes: 5,
  pinHash: '',
  pinSalt: '',
  pinLength: 4,
  pinResetAt: '',
  updatedByUid: '',
  updatedByEmail: '',
  updatedAt: '',
};

export function normalizePaymentLocker(
  raw?: Partial<PaymentLockerConfig> | null
): PaymentLockerConfig {
  if (!raw) return { ...DEFAULT_PAYMENT_LOCKER };
  const lockType: LockerLockType =
    raw.lockType === 'pin' ||
    raw.lockType === 'fingerprint' ||
    raw.lockType === 'pin_and_fingerprint'
      ? raw.lockType
      : 'pin';
  const autoLockMode: LockerAutoLockMode =
    raw.autoLockMode === 'manual' ||
    raw.autoLockMode === 'on_leave' ||
    raw.autoLockMode === 'timer'
      ? raw.autoLockMode
      : 'manual';
  const mins = Number(raw.autoLockMinutes);
  const autoLockMinutes =
    Number.isFinite(mins) && mins >= 1 && mins <= 120 ? Math.round(mins) : 5;
  const pLen = Number(raw.pinLength);
  const pinLength =
    Number.isFinite(pLen) && pLen >= 4 && pLen <= 6 ? Math.round(pLen) : 4;

  return {
    enabled: Boolean(raw.enabled),
    lockType,
    autoLockMode,
    autoLockMinutes,
    pinHash: typeof raw.pinHash === 'string' ? raw.pinHash.slice(0, 128) : '',
    pinSalt: typeof raw.pinSalt === 'string' ? raw.pinSalt.slice(0, 64) : '',
    pinLength,
    pinResetAt: typeof raw.pinResetAt === 'string' ? raw.pinResetAt.slice(0, 64) : '',
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid.slice(0, 128) : '',
    updatedByEmail: typeof raw.updatedByEmail === 'string' ? raw.updatedByEmail.slice(0, 180) : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 64) : '',
  };
}

export function subscribePaymentLocker(
  garageId: string,
  onData: (config: PaymentLockerConfig, loaded: boolean) => void
): Unsubscribe {
  const path = `users/${garageId}/accessControl/paymentLocker`;
  const ref = doc(db, 'users', garageId, 'accessControl', 'paymentLocker');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData({ ...DEFAULT_PAYMENT_LOCKER }, true);
        return;
      }
      onData(normalizePaymentLocker(snap.data() as Partial<PaymentLockerConfig>), true);
    },
    (err) => {
      // Fall back gracefully without crashing the dashboard if rules haven't propagated yet
      const code = (err as { code?: string })?.code || '';
      if (code === 'permission-denied') {
        onData({ ...DEFAULT_PAYMENT_LOCKER }, true);
        return;
      }
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

export async function savePaymentLockerConfig(
  garageId: string,
  next: Partial<PaymentLockerConfig>,
  actorUid: string,
  actorEmail: string
): Promise<PaymentLockerConfig> {
  const normalized = normalizePaymentLocker({
    ...next,
    updatedByUid: actorUid,
    updatedByEmail: actorEmail,
    updatedAt: new Date().toISOString(),
  });
  const path = `users/${garageId}/accessControl/paymentLocker`;
  const ref = doc(db, 'users', garageId, 'accessControl', 'paymentLocker');
  try {
    await setDoc(ref, normalized);
    return normalized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

export async function hashLockerPin(pin: string, salt: string): Promise<string> {
  const clean = pin.trim();
  if (!clean) return '';
  const payload = `gk_payment_locker_v1:${salt}:${clean}`;
  const data = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function createLockerPinDigest(pin: string): Promise<{
  pinHash: string;
  pinSalt: string;
  pinLength: number;
}> {
  const clean = pin.replace(/\D/g, '');
  if (clean.length < 4 || clean.length > 6) {
    throw new Error('PIN must be 4 to 6 digits.');
  }
  const pinSalt = generatePinSalt();
  const pinHash = await hashLockerPin(clean, pinSalt);
  return { pinHash, pinSalt, pinLength: clean.length };
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyLockerPin(
  pin: string,
  storedHash?: string,
  storedSalt?: string
): Promise<boolean> {
  const clean = pin.replace(/\D/g, '');
  if (!storedHash || !storedSalt || !clean) return false;
  const computed = await hashLockerPin(clean, storedSalt);
  return constantTimeEqualHex(computed, storedHash);
}

// ---------------------------------------------------------------------------
// Brute-force protection (per garage + actor in localStorage)
// ---------------------------------------------------------------------------

interface LockoutState {
  attempts: number;
  lockedUntilMs: number;
}

function lockoutKey(garageId: string, actorUid: string): string {
  return `gk_locker_attempts_${garageId}_${actorUid}`;
}

function readLockoutState(garageId: string, actorUid: string): LockoutState {
  try {
    const raw = localStorage.getItem(lockoutKey(garageId, actorUid));
    if (!raw) return { attempts: 0, lockedUntilMs: 0 };
    const parsed = JSON.parse(raw) as Partial<LockoutState>;
    return {
      attempts: Number(parsed.attempts) || 0,
      lockedUntilMs: Number(parsed.lockedUntilMs) || 0,
    };
  } catch {
    return { attempts: 0, lockedUntilMs: 0 };
  }
}

export function getLockerLockoutRemainingMs(garageId: string, actorUid: string): number {
  const state = readLockoutState(garageId, actorUid);
  const remaining = state.lockedUntilMs - Date.now();
  return remaining > 0 ? remaining : 0;
}

export function recordLockerFailedAttempt(garageId: string, actorUid: string): {
  attempts: number;
  lockedUntilMs: number;
  cooldownSec: number;
} {
  const prev = readLockoutState(garageId, actorUid);
  const attempts = prev.attempts + 1;
  let cooldownSec = 0;
  if (attempts >= 10) cooldownSec = 300;
  else if (attempts >= 7) cooldownSec = 60;
  else if (attempts >= 5) cooldownSec = 30;
  const lockedUntilMs = cooldownSec > 0 ? Date.now() + cooldownSec * 1000 : prev.lockedUntilMs;
  try {
    localStorage.setItem(
      lockoutKey(garageId, actorUid),
      JSON.stringify({ attempts, lockedUntilMs })
    );
  } catch {
    // Ignore storage quota errors
  }
  return { attempts, lockedUntilMs, cooldownSec };
}

export function clearLockerFailedAttempts(garageId: string, actorUid: string): void {
  try {
    localStorage.removeItem(lockoutKey(garageId, actorUid));
  } catch {
    // Ignore
  }
}

// ---------------------------------------------------------------------------
// Device-local WebAuthn Fingerprint / Biometric Unlock (ADMIN ONLY)
// ---------------------------------------------------------------------------

function bioKey(garageId: string, actorUid: string): string {
  return `gk_locker_bio_${garageId}_${actorUid}`;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const pad = b64url.length % 4 === 0 ? '' : '='.repeat(4 - (b64url.length % 4));
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export type BiometricAvailabilityReason =
  | 'ok'
  | 'iframe_blocked'
  | 'policy_blocked'
  | 'unsupported';

export interface BiometricAvailability {
  supported: boolean;
  canCreate: boolean;
  canGet: boolean;
  inIframe: boolean;
  reason: BiometricAvailabilityReason;
}

type PolicyDocument = Document & {
  featurePolicy?: { allowsFeature?: (feature: string) => boolean };
  permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
};

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function checkPermissionsPolicy(feature: string): boolean | null {
  if (typeof document === 'undefined') return null;
  try {
    const doc = document as PolicyDocument;
    const policy = doc.featurePolicy || doc.permissionsPolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      return Boolean(policy.allowsFeature(feature));
    }
  } catch {
    // Ignore unsupported policy inspection APIs
  }
  return null;
}

export function isWebAuthnPolicyError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || '').toLowerCase();
  return (
    msg.includes('publickey-credentials-create') ||
    msg.includes('publickey-credentials-get') ||
    msg.includes('permissions policy') ||
    msg.includes('feature is not enabled') ||
    msg.includes('cross-origin') ||
    msg.includes('biometric_iframe_blocked') ||
    msg.includes('biometric_policy_blocked')
  );
}

export async function getBiometricAvailability(): Promise<BiometricAvailability> {
  const inIframe = isRunningInIframe();
  try {
    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      !navigator.credentials
    ) {
      return {
        supported: false,
        canCreate: false,
        canGet: false,
        inIframe,
        reason: 'unsupported',
      };
    }

    const createPolicy = checkPermissionsPolicy('publickey-credentials-create');
    const getPolicy = checkPermissionsPolicy('publickey-credentials-get');
    const canCreate = createPolicy !== false;
    const canGet = getPolicy !== false;

    if (!canCreate || !canGet) {
      return {
        supported: false,
        canCreate,
        canGet,
        inIframe,
        reason: inIframe ? 'iframe_blocked' : 'policy_blocked',
      };
    }

    const platformOk = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!platformOk) {
      return {
        supported: false,
        canCreate: false,
        canGet: false,
        inIframe,
        reason: 'unsupported',
      };
    }

    return {
      supported: true,
      canCreate: true,
      canGet: true,
      inIframe,
      reason: 'ok',
    };
  } catch {
    return {
      supported: false,
      canCreate: false,
      canGet: false,
      inIframe,
      reason: inIframe ? 'iframe_blocked' : 'unsupported',
    };
  }
}

export async function isBiometricSupported(): Promise<boolean> {
  const availability = await getBiometricAvailability();
  return availability.supported;
}

export function getBiometricErrorMessage(err: unknown, lang: 'hi' | 'en'): string {
  const code = String((err as { name?: string })?.name || '');
  const msg = String((err as { message?: string })?.message || '');

  if (msg === 'BIOMETRIC_IFRAME_BLOCKED' || (isWebAuthnPolicyError(err) && isRunningInIframe())) {
    return lang === 'hi'
      ? 'प्रीव्यू विंडो में ब्राउज़र सुरक्षा नीति के कारण फिंगरप्रिंट बंद रहता है। इसे चालू करने के लिए ऐप को नए Chrome टैब या इंस्टॉल किए गए ऐप (PWA) में खोलें। अभी PIN लॉक उपयोग करें।'
      : 'Browser security policy blocks Fingerprint inside this preview window. Open the app in a new Chrome tab (or install as PWA) to register and use Fingerprint. PIN lock works everywhere.';
  }

  if (msg === 'BIOMETRIC_POLICY_BLOCKED' || isWebAuthnPolicyError(err)) {
    return lang === 'hi'
      ? 'इस ब्राउज़र में फिंगरप्रिंट की अनुमति बंद है। ऐप को सीधे Chrome टैब या इंस्टॉल किए गए ऐप में खोलें या PIN उपयोग करें।'
      : 'Fingerprint access is blocked by this browser policy. Open the app directly in Chrome or use PIN lock.';
  }

  if (code === 'NotAllowedError' || code === 'AbortError') {
    return lang === 'hi'
      ? 'फिंगरप्रिंट वेरिफिकेशन रद्द हो गया या समय समाप्त हो गया। फिर से प्रयास करें या PIN उपयोग करें।'
      : 'Fingerprint verification was cancelled or timed out. Try again or use PIN.';
  }

  if (code === 'InvalidStateError') {
    return lang === 'hi'
      ? 'यह फिंगरप्रिंट पहले से रजिस्टर है। आप सीधे टेस्ट या अनलॉक कर सकते हैं।'
      : 'This fingerprint is already registered on this device.';
  }

  return lang === 'hi'
    ? 'फिंगरप्रिंट सेट/सत्यापित नहीं हो सका। कृपया PIN लॉक का उपयोग करें।'
    : 'Could not verify or register Fingerprint. Please use PIN lock.';
}

export function isBiometricEnrolled(garageId: string, actorUid: string): boolean {
  try {
    return Boolean(localStorage.getItem(bioKey(garageId, actorUid)));
  } catch {
    return false;
  }
}

export function clearLockerBiometric(garageId: string, actorUid: string): void {
  try {
    localStorage.removeItem(bioKey(garageId, actorUid));
  } catch {
    // Ignore
  }
}

export async function enrollLockerBiometric(
  garageId: string,
  actorUid: string,
  email: string
): Promise<boolean> {
  const availability = await getBiometricAvailability();
  if (!availability.supported || !availability.canCreate) {
    if (availability.reason === 'iframe_blocked') {
      throw new Error('BIOMETRIC_IFRAME_BLOCKED');
    }
    if (availability.reason === 'policy_blocked') {
      throw new Error('BIOMETRIC_POLICY_BLOCKED');
    }
    throw new Error('Fingerprint / Biometric is not supported on this device or browser.');
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userIdBytes = new TextEncoder().encode(`${garageId}:${actorUid}`).slice(0, 64);

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'GK Auto Ledger Payment Locker' },
        user: {
          id: userIdBytes,
          name: email || actorUid,
          displayName: email || 'Garage Admin',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) return false;
    const rawId = bytesToBase64Url(new Uint8Array(credential.rawId));
    localStorage.setItem(bioKey(garageId, actorUid), rawId);
    return true;
  } catch (err) {
    if (isWebAuthnPolicyError(err)) {
      throw new Error(isRunningInIframe() ? 'BIOMETRIC_IFRAME_BLOCKED' : 'BIOMETRIC_POLICY_BLOCKED');
    }
    throw err;
  }
}

export async function verifyLockerBiometric(
  garageId: string,
  actorUid: string
): Promise<boolean> {
  const storedId = localStorage.getItem(bioKey(garageId, actorUid));
  if (!storedId) {
    throw new Error('Fingerprint is not set up on this device yet.');
  }
  const availability = await getBiometricAvailability();
  if (!availability.canGet) {
    throw new Error(
      availability.reason === 'iframe_blocked'
        ? 'BIOMETRIC_IFRAME_BLOCKED'
        : 'BIOMETRIC_POLICY_BLOCKED'
    );
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const credBytes = base64UrlToBytes(storedId);
  const allowIdBuffer = credBytes.buffer.slice(
    credBytes.byteOffset,
    credBytes.byteOffset + credBytes.byteLength
  ) as ArrayBuffer;

  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: allowIdBuffer,
            type: 'public-key',
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    return Boolean(assertion);
  } catch (err) {
    if (isWebAuthnPolicyError(err)) {
      throw new Error(isRunningInIframe() ? 'BIOMETRIC_IFRAME_BLOCKED' : 'BIOMETRIC_POLICY_BLOCKED');
    }
    throw err;
  }
}
