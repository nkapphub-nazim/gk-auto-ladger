import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updatePassword,
  reauthenticateWithPopup,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updateProfile,
  onAuthStateChanged,
  signOut,
  deleteUser,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  linkWithPhoneNumber,
  multiFactor,
  getMultiFactorResolver,
  TotpMultiFactorGenerator,
  PhoneMultiFactorGenerator,
  PhoneAuthProvider,
  type ConfirmationResult,
  type MultiFactorError,
  type MultiFactorInfo,
  type MultiFactorResolver,
  type TotpSecret,
  type User,
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Optional env-driven Firebase App Check (no hardcoded keys or debug tokens)
const appCheckSiteKey = (import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY || '').trim();
if (typeof window !== 'undefined' && appCheckSiteKey) {
  try {
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    // Non-fatal: app keeps working if App Check cannot initialize in this context
  }
}

// Use forced long polling on AI Studio / Cloud Run preview proxies or embedded iframes;
// on real standalone mobile/tablet hosts & PWAs use WebSockets with auto-detect fallback
// to save battery and mobile data while avoiding 10s WebChannel stalls behind proxies.
const isEmbeddedIframe = (() => {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

const isPreviewProxyHost =
  typeof window !== 'undefined' &&
  (isEmbeddedIframe ||
    window.location.hostname.includes('.run.app') ||
    window.location.hostname.startsWith('ais-'));

export const db = initializeFirestore(
  app,
  {
    ...(isPreviewProxyHost
      ? {
          experimentalForceLongPolling: true,
          experimentalLongPollingOptions: { timeoutSeconds: 20 },
        }
      : { experimentalAutoDetectLongPolling: true }),
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  },
  firebaseConfig.firestoreDatabaseId
);

export const auth = getAuth(app);

// Google Drive least-privilege scope for backups, reports, and garage photos
export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];

const createGoogleSignInProvider = () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
};

const createGoogleDriveProvider = () => {
  const provider = new GoogleAuthProvider();
  DRIVE_SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
};

// In-memory OAuth access token cache (never persisted in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let driveTokenExpiresAt = 0;

export const getDriveAccessToken = (): string | null => {
  if (!cachedDriveAccessToken) return null;
  if (Date.now() > driveTokenExpiresAt) {
    cachedDriveAccessToken = null;
    driveTokenExpiresAt = 0;
    return null;
  }
  return cachedDriveAccessToken;
};

export const clearDriveAccessToken = () => {
  cachedDriveAccessToken = null;
  driveTokenExpiresAt = 0;
};

const storeDriveToken = (token: string) => {
  cachedDriveAccessToken = token;
  // Standard Google OAuth access tokens live ~3600s; refresh slightly early
  driveTokenExpiresAt = Date.now() + 50 * 60 * 1000;
};

export const subscribeToAuth = (callback: (user: User | null) => void) => {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      clearDriveAccessToken();
    }
    callback(user);
  });
};

export const googleSignIn = async (): Promise<{ user: User; driveToken: string | null }> => {
  const provider = createGoogleSignInProvider();
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  return { user: result.user, driveToken: credential?.accessToken ?? null };
};

export const connectGoogleDrive = async (): Promise<string> => {
  const provider = createGoogleDriveProvider();
  const currentUser = auth.currentUser;
  const result = currentUser
    ? await reauthenticateWithPopup(currentUser, provider).catch(() => signInWithPopup(auth, provider))
    : await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Google Drive permission. Please allow pop-ups and try again.');
  }
  storeDriveToken(credential.accessToken);
  return credential.accessToken;
};

export const emailSignUp = async (email: string, password: string): Promise<User> => {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // Non-fatal; user can resend verification from Settings
  }
  return cred.user;
};

export const emailSignIn = async (email: string, password: string): Promise<User> => {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
};

export const requestPasswordReset = async (email: string): Promise<void> => {
  await sendPasswordResetEmail(auth, email.trim());
};

export const resendVerificationEmail = async (): Promise<void> => {
  if (!auth.currentUser) throw new Error('Not signed in');
  await sendEmailVerification(auth.currentUser);
};

export const updateUserPassword = async (currentPassword: string, newPassword: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Not signed in with email/password');
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
};

export const reauthenticateWithEmailPassword = async (currentPassword: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Not signed in with email/password');
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
};

export const reauthenticateWithGoogleAccount = async (): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in');
  const provider = createGoogleSignInProvider();
  if (user.email) {
    provider.setCustomParameters({ prompt: 'select_account', login_hint: user.email });
  }
  await reauthenticateWithPopup(user, provider);
};

export const updateAuthDisplayName = async (displayName: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user) return;
  const cleanName = displayName.trim().slice(0, 120);
  if (!cleanName) return;
  await updateProfile(user, { displayName: cleanName });
};

export const hasPasswordProvider = (user: User | null = auth.currentUser): boolean => {
  if (!user) return false;
  return user.providerData.some((p) => p.providerId === 'password');
};

export const isGoogleOnlyProvider = (user: User | null = auth.currentUser): boolean => {
  if (!user) return false;
  const ids = user.providerData.map((p) => p.providerId);
  return ids.includes('google.com') && !ids.includes('password');
};

export const updatePasswordAfterOtp = async (newPassword: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('Please verify your mobile OTP first.');
  await updatePassword(user, newPassword);
};

/** Normalize Indian 10-digit phone numbers to E.164 (+91XXXXXXXXXX), preserving explicit +CC numbers. */
export const formatPhoneE164 = (raw: string): string => {
  const trimmed = raw.trim();
  if (trimmed.startsWith('+')) {
    const digits = trimmed.slice(1).replace(/\D/g, '');
    return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : '';
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? `+${digits}` : '';
};

const LAST_EMAIL_HINT_KEY = 'gk_last_email_hint';

/** Mask an email address for safe local device hints (e.g. gk***@gmail.com). */
export const maskEmail = (email: string): string => {
  const clean = email.trim().toLowerCase();
  const at = clean.indexOf('@');
  if (at <= 0) return '';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  if (!domain) return '';
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(3, Math.min(6, local.length - visible.length)))}@${domain}`;
};

export const saveLastEmailHint = (email: string | null | undefined): void => {
  if (!email) return;
  const masked = maskEmail(email);
  if (masked) {
    try {
      localStorage.setItem(LAST_EMAIL_HINT_KEY, masked);
    } catch {
      // Ignore storage errors
    }
  }
};

export const getLastEmailHint = (): string => {
  try {
    return localStorage.getItem(LAST_EMAIL_HINT_KEY) || '';
  } catch {
    return '';
  }
};

const recaptchaRegistry = new Map<string, RecaptchaVerifier>();

export const clearRecaptcha = (containerId: string): void => {
  const existing = recaptchaRegistry.get(containerId);
  if (existing) {
    try {
      existing.clear();
    } catch {
      // Ignore teardown errors
    }
    recaptchaRegistry.delete(containerId);
  }
  const el = document.getElementById(containerId);
  if (el) {
    el.innerHTML = '';
  }
};

export const createRecaptcha = (containerId: string): RecaptchaVerifier => {
  clearRecaptcha(containerId);
  const verifier = new RecaptchaVerifier(auth, containerId, {
    size: 'normal',
  });
  recaptchaRegistry.set(containerId, verifier);
  return verifier;
};

export const sendMobileOtp = async (phoneE164: string, containerId: string): Promise<ConfirmationResult> => {
  const verifier = createRecaptcha(containerId);
  return signInWithPhoneNumber(auth, phoneE164, verifier);
};

export const linkMobileOtp = async (phoneE164: string, containerId: string): Promise<ConfirmationResult> => {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in');
  const verifier = createRecaptcha(containerId);
  return linkWithPhoneNumber(user, phoneE164, verifier);
};

export const confirmMobileOtp = async (confirmation: ConfirmationResult, otpCode: string): Promise<User> => {
  const cleanCode = otpCode.replace(/\D/g, '').slice(0, 6);
  if (cleanCode.length !== 6) {
    throw new Error('Please enter the 6-digit OTP code.');
  }
  const cred = await confirmation.confirm(cleanCode);
  return cred.user;
};

export const reloadCurrentUser = async (): Promise<User | null> => {
  const user = auth.currentUser;
  if (!user) return null;
  await user.reload();
  return auth.currentUser;
};

export const reauthenticateWithCurrentPassword = async (password: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Not signed in with email/password.');
  const credential = EmailAuthProvider.credential(user.email, password);
  await reauthenticateWithCredential(user, credential);
};

export const getEnrolledMfaFactors = (user: User | null = auth.currentUser): MultiFactorInfo[] => {
  if (!user) return [];
  try {
    return multiFactor(user).enrolledFactors || [];
  } catch {
    return [];
  }
};

export const isMfaRequiredError = (err: unknown): MultiFactorResolver | null => {
  const code = (err as { code?: string })?.code || '';
  if (code !== 'auth/multi-factor-auth-required') return null;
  try {
    return getMultiFactorResolver(auth, err as MultiFactorError);
  } catch {
    return null;
  }
};

export const startTotpEnrollment = async (
  issuerName = 'GK Auto Ledger'
): Promise<{ secret: TotpSecret; qrUri: string; secretKey: string; accountLabel: string }> => {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const session = await multiFactor(user).getSession();
  const secret = await TotpMultiFactorGenerator.generateSecret(session);
  const accountLabel = user.email || user.phoneNumber || user.uid;
  const qrUri = secret.generateQrCodeUrl(accountLabel, issuerName);
  return { secret, qrUri, secretKey: secret.secretKey, accountLabel };
};

export const finalizeTotpEnrollment = async (
  secret: TotpSecret,
  verificationCode: string,
  displayName = 'Authenticator App'
): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const cleanCode = verificationCode.replace(/\D/g, '').slice(0, 6);
  if (cleanCode.length !== 6) {
    throw new Error('Please enter the 6-digit code from your Authenticator app.');
  }
  const assertion = TotpMultiFactorGenerator.assertionForEnrollment(secret, cleanCode);
  await multiFactor(user).enroll(assertion, displayName);
};

export const startSmsMfaEnrollment = async (
  phoneE164: string,
  containerId: string
): Promise<string> => {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const session = await multiFactor(user).getSession();
  const verifier = createRecaptcha(containerId);
  const phoneAuthProvider = new PhoneAuthProvider(auth);
  return phoneAuthProvider.verifyPhoneNumber(
    {
      phoneNumber: phoneE164,
      session,
    },
    verifier
  );
};

export const finalizeSmsMfaEnrollment = async (
  verificationId: string,
  otpCode: string,
  displayName = 'SMS Phone'
): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const cleanCode = otpCode.replace(/\D/g, '').slice(0, 6);
  if (cleanCode.length !== 6) {
    throw new Error('Please enter the 6-digit SMS OTP code.');
  }
  const cred = PhoneAuthProvider.credential(verificationId, cleanCode);
  const assertion = PhoneMultiFactorGenerator.assertion(cred);
  await multiFactor(user).enroll(assertion, displayName);
};

export const unenrollMfaFactor = async (factor: MultiFactorInfo): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  await multiFactor(user).unenroll(factor);
};

export const resolveMfaSignInTotp = async (
  resolver: MultiFactorResolver,
  enrollmentId: string,
  code: string
): Promise<User> => {
  const cleanCode = code.replace(/\D/g, '').slice(0, 6);
  if (cleanCode.length !== 6) {
    throw new Error('Please enter the 6-digit Authenticator code.');
  }
  const assertion = TotpMultiFactorGenerator.assertionForSignIn(enrollmentId, cleanCode);
  const cred = await resolver.resolveSignIn(assertion);
  return cred.user;
};

export const startMfaSignInSms = async (
  resolver: MultiFactorResolver,
  hint: MultiFactorInfo,
  containerId: string
): Promise<string> => {
  const verifier = createRecaptcha(containerId);
  const phoneAuthProvider = new PhoneAuthProvider(auth);
  return phoneAuthProvider.verifyPhoneNumber(
    {
      multiFactorHint: hint,
      session: resolver.session,
    },
    verifier
  );
};

export const resolveMfaSignInSms = async (
  resolver: MultiFactorResolver,
  verificationId: string,
  code: string
): Promise<User> => {
  const cleanCode = code.replace(/\D/g, '').slice(0, 6);
  if (cleanCode.length !== 6) {
    throw new Error('Please enter the 6-digit SMS OTP code.');
  }
  const cred = PhoneAuthProvider.credential(verificationId, cleanCode);
  const assertion = PhoneMultiFactorGenerator.assertion(cred);
  const userCred = await resolver.resolveSignIn(assertion);
  return userCred.user;
};

export const signOutUser = async (): Promise<void> => {
  clearDriveAccessToken();
  await signOut(auth);
};

export const deleteCurrentAuthUser = async (): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  clearDriveAccessToken();
  await deleteUser(user);
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirestoreErrorMessage(
  err: unknown,
  lang: 'hi' | 'en',
  fallbackHi: string,
  fallbackEn: string
): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.startsWith('{') && raw.includes('Missing or insufficient permissions')) {
    try {
      const info = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      const diagMatch = typeof info.error === 'string' && info.error.includes(' | ')
        ? info.error.split(' | ').slice(1).join(' | ').slice(0, 700)
        : '';
      const shortPath = (info.path || '').split('/').slice(-2).join('/') || 'db';
      const verifiedFlag = info.authInfo?.emailVerified === true ? 'verified' : 'unverified';
      const hint = [info.operationType || 'write', shortPath, verifiedFlag, diagMatch]
        .filter(Boolean)
        .join(' · ');
      const base = lang === 'hi' ? fallbackHi : fallbackEn;
      return `${base} [${hint}]`;
    } catch {
      return lang === 'hi' ? fallbackHi : fallbackEn;
    }
  }
  return raw;
}

export async function testConnection(retryCount = 0): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const code = String((error as { code?: string })?.code || '');
    const msg = error instanceof Error ? error.message : String(error);
    const isTransientOffline =
      code === 'unavailable' ||
      msg.includes('the client is offline') ||
      msg.includes('Could not reach Cloud Firestore');
    if (isTransientOffline && retryCount < 1 && typeof navigator !== 'undefined' && navigator.onLine) {
      // Transient WebChannel/mobile timeout — wait briefly and retry once before warning
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return testConnection(retryCount + 1);
    }
    if (isTransientOffline) {
      console.warn('Firestore backend is temporarily unreachable; operating in offline cache mode until connection resumes.');
    }
    // Permission denied on /test/connection is expected under default-deny rules
  }
}
