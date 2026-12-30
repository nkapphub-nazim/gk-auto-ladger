import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Undo2,
  Lock,
  Mail,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  auth,
  deleteCurrentAuthUser,
  hasPasswordProvider,
  reauthenticateWithEmailPassword,
  reauthenticateWithGoogleAccount,
  signOutUser,
} from '../lib/firebase';
import {
  formatDeletionCountdown,
  markSelfDeletionCompleted,
  purgeGarageFirestoreData,
  requestStopDeletion,
} from '../lib/deletionRequests';
import type { AccountDeletionRequest, Language } from '../types/garage';

interface DeletionPendingGateProps {
  lang: Language;
  user: User;
  request: AccountDeletionRequest;
  garageName: string;
  serverNowMs: number;
  isHardBlocked?: boolean;
  onToast: (msg: string) => void;
  onCancelled: () => void;
}

export const DeletionPendingGate: React.FC<DeletionPendingGateProps> = ({
  lang,
  user,
  request,
  garageName,
  serverNowMs,
  isHardBlocked = false,
  onToast,
  onCancelled,
}) => {
  const hi = lang === 'hi';
  const [nowTick, setNowTick] = useState<number>(() => Math.max(Date.now(), serverNowMs || 0));
  const [mode, setMode] = useState<'overview' | 'cancel' | 'self_delete'>('overview');
  const [password, setPassword] = useState('');
  const [cancelNote, setCancelNote] = useState('');
  const [confirmCheck, setConfirmCheck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [authDeleteFailed, setAuthDeleteFailed] = useState(false);
  const [purgeSummary, setPurgeSummary] = useState<{
    deletedDocs: number;
    failedCollections: string[];
  } | null>(null);

  useEffect(() => {
    setNowTick((prev) => Math.max(prev, serverNowMs || 0, Date.now()));
    const timer = window.setInterval(() => {
      setNowTick((prev) => Math.max(prev + 30000, Date.now()));
    }, 30000);
    return () => window.clearInterval(timer);
  }, [serverNowMs]);

  const effectiveNow = Math.max(nowTick, serverNowMs || 0);
  const countdown = formatDeletionCountdown(request.scheduledDeleteAtMs, effectiveNow, lang);
  const isAdminGarageScope =
    request.role === 'admin' && request.scope === 'garage_and_account';
  const authDeletePendingRetry =
    authDeleteFailed ||
    (request.status === 'completed' && request.authDeletedBySelf === true);
  const canSelfDelete =
    request.status === 'scheduled' &&
    request.scheduledDeleteAtMs > 0 &&
    effectiveNow >= request.scheduledDeleteAtMs;
  const usesPassword = hasPasswordProvider(user);

  const scheduledDateText = request.scheduledDeleteAtMs
    ? new Date(request.scheduledDeleteAtMs).toLocaleString(hi ? 'hi-IN' : 'en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '—';

  const doReauth = async () => {
    if (usesPassword) {
      if (!password.trim()) {
        throw new Error(
          hi ? 'कृपया सुरक्षा पुष्टि के लिए अपना पासवर्ड डालें।' : 'Please enter your password to confirm your identity.'
        );
      }
      await reauthenticateWithEmailPassword(password);
    } else {
      await reauthenticateWithGoogleAccount();
    }
    await auth.currentUser?.getIdToken(true);
  };

  const handleStopDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      await doReauth();
      const note =
        cancelNote.trim() ||
        (hi
          ? 'अकाउंट मालिक ने डिलीशन रोकने का अनुरोध किया'
          : 'Account owner requested to stop deletion');
      await requestStopDeletion({
        requestId: request.id,
        note,
        cancelImmediately: !isHardBlocked && !request.dataPurged,
      });
      const okText =
        !isHardBlocked && !request.dataPurged
          ? hi
            ? 'डिलीशन अनुरोध रद्द कर दिया गया! आपका अकाउंट फिर से सक्रिय है।'
            : 'Deletion request cancelled! Your account is active again.'
          : hi
          ? 'रोकने का अनुरोध Super Admin को भेज दिया गया है।'
          : 'Your request to stop deletion has been sent to Super Admin.';
      setMsg({ type: 'ok', text: okText });
      onToast(okText);
      setPassword('');
      setMode('overview');
      if (!isHardBlocked && !request.dataPurged) {
        onCancelled();
      }
    } catch (err) {
      const raw = (err as { code?: string; message?: string })?.code || '';
      const message =
        raw === 'auth/wrong-password' || raw === 'auth/invalid-credential'
          ? hi
            ? 'पासवर्ड गलत है। कृपया सही पासवर्ड डालें।'
            : 'Incorrect password. Please try again.'
          : raw === 'auth/popup-closed-by-user'
          ? hi
            ? 'Google सत्यापन रद्द हो गया।'
            : 'Google verification was cancelled.'
          : (err as Error)?.message ||
            (hi ? 'सत्यापन सफल नहीं हुआ। पुनः प्रयास करें।' : 'Verification failed. Please try again.');
      setMsg({ type: 'err', text: message });
    } finally {
      setBusy(false);
    }
  };

  const formatAuthDeleteError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      return hi
        ? 'पासवर्ड गलत है। कृपया सही पासवर्ड डालें।'
        : 'Incorrect password. Please try again.';
    }
    if (code === 'auth/requires-recent-login') {
      return hi
        ? 'सुरक्षा के लिए कृपया दोबारा लॉगिन करके फिर प्रयास करें।'
        : 'For security, please sign in again and retry.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return hi
        ? 'Google सत्यापन रद्द हो गया।'
        : 'Google verification was cancelled.';
    }
    if (code === 'auth/network-request-failed') {
      return hi
        ? 'इंटरनेट कनेक्शन टूट गया। नेटवर्क आने पर दोबारा प्रयास करें।'
        : 'Network error. Please reconnect and retry.';
    }
    return (
      (err as Error)?.message ||
      (hi ? 'डिलीशन पूरा नहीं हो सका।' : 'Could not complete permanent deletion.')
    );
  };

  const handleRetryAuthDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setMsg({
        type: 'err',
        text: hi
          ? 'इंटरनेट बंद है। लॉगिन डिलीट करने के लिए पहले ऑनलाइन आएँ।'
          : 'You are offline. Please go online before deleting your login.',
      });
      return;
    }
    setBusy(true);
    try {
      await doReauth();
      await deleteCurrentAuthUser();
      setAuthDeleteFailed(false);
      onToast(
        hi
          ? 'आपका लॉगिन स्थायी रूप से हटा दिया गया है।'
          : 'Your login has been permanently deleted.'
      );
    } catch (err) {
      setAuthDeleteFailed(true);
      setMsg({ type: 'err', text: formatAuthDeleteError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteSelfDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setMsg({
        type: 'err',
        text: hi
          ? 'इंटरनेट बंद है। डिलीशन पूरा करने के लिए पहले ऑनलाइन आएँ।'
          : 'You are offline. Please reconnect before completing permanent deletion.',
      });
      return;
    }
    if (!canSelfDelete) {
      setMsg({
        type: 'err',
        text: hi
          ? '7 दिन की सुरक्षा अवधि अभी पूरी नहीं हुई है।'
          : 'The 7-day cooling-off period has not completed yet.',
      });
      return;
    }
    if (!confirmCheck) {
      setMsg({
        type: 'err',
        text: hi
          ? 'कृपया स्थायी डिलीशन की पुष्टि बॉक्स पर टिक करें।'
          : 'Please tick the permanent deletion confirmation checkbox.',
      });
      return;
    }

    setBusy(true);
    let requestMarkedCompleted = false;
    try {
      await doReauth();
      if (isAdminGarageScope) {
        const purgeRes = await purgeGarageFirestoreData(user.uid, 'self');
        setPurgeSummary({
          deletedDocs: purgeRes.deletedDocs,
          failedCollections: purgeRes.failedCollections,
        });
      }
      // Firestore rules require an authenticated caller to transition scheduled -> completed,
      // so status update MUST happen before deleteCurrentAuthUser(). Keep dataPurged: false
      // so Super Admin still sees this request for final wipe of protected collections.
      await markSelfDeletionCompleted({
        requestId: request.id,
        dataPurged: false,
      });
      requestMarkedCompleted = true;

      try {
        await deleteCurrentAuthUser();
        setAuthDeleteFailed(false);
        onToast(
          hi
            ? 'आपका अकाउंट स्थायी रूप से डिलीट कर दिया गया है।'
            : 'Your account has been permanently deleted.'
        );
      } catch (authErr) {
        setAuthDeleteFailed(true);
        setMsg({
          type: 'err',
          text: hi
            ? `अनुरोध पूरा दर्ज हो गया, लेकिन Firebase लॉगिन अभी डिलीट नहीं हुआ (${formatAuthDeleteError(authErr)})। नीचे "Retry Login Delete" दबाकर दोबारा प्रयास करें।`
            : `Your deletion request was marked complete, but your Firebase login could not be removed yet (${formatAuthDeleteError(authErr)}). Tap "Retry Login Delete" below to finish.`,
        });
      }
    } catch (err) {
      if (requestMarkedCompleted) {
        setAuthDeleteFailed(true);
      }
      setMsg({ type: 'err', text: formatAuthDeleteError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#131A26] border border-red-200 dark:border-red-900/60 shadow-xl overflow-hidden">
        {/* Top Warning Banner */}
        <div className="bg-gradient-to-r from-red-600 to-rose-700 px-6 py-5 text-white space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider bg-white/15 px-2.5 py-1 rounded-full">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{hi ? 'अकाउंट निष्क्रिय (7-दिन प्रतीक्षा)' : 'Account Suspended (7-Day Hold)'}</span>
            </div>
            <Lock className="w-5 h-5 opacity-90 shrink-0" />
          </div>
          <h1 className="text-lg sm:text-xl font-extrabold leading-snug">
            {hi
              ? 'आपने अकाउंट डिलीट करने की request भेज रखी है।'
              : 'Account Deletion Request Active'}
          </h1>
          <p className="text-xs sm:text-sm text-red-50 leading-relaxed">
            {hi
              ? 'आपका सभी डेटा 7 दिन में delete हो जाएगा। सुरक्षा के लिए इस दौरान आपका वर्कस्पेस निष्क्रिय (suspended) रखा गया है।'
              : 'All your data will be deleted after the 7-day cooling-off period. Your workspace is suspended during this window for account safety.'}
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {/* Status / Countdown Card */}
          <div className="rounded-2xl bg-red-50/80 dark:bg-red-950/25 border border-red-200 dark:border-red-900/50 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-sm font-bold text-red-800 dark:text-red-200">
                <Clock className="w-4 h-4 shrink-0" />
                <span>{countdown.label}</span>
              </div>
              <span className="font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/90 dark:bg-[#0B0F19] border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
                {request.status.toUpperCase()}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300">
              <div>
                <span className="text-slate-500 dark:text-slate-400">{hi ? 'खाता:' : 'Account:'}</span>{' '}
                <strong className="font-mono break-all">{request.email || user.email}</strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">{hi ? 'गैराज:' : 'Garage:'}</span>{' '}
                <strong>{request.garageName || garageName || '—'}</strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">{hi ? 'निर्धारित डिलीशन:' : 'Scheduled For:'}</span>{' '}
                <strong>{scheduledDateText}</strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">{hi ? 'दायरा:' : 'Scope:'}</span>{' '}
                <strong>
                  {request.scope === 'garage_and_account'
                    ? hi
                      ? 'अकाउंट + पूरा डेटा'
                      : 'Account + All Data'
                    : hi
                    ? 'केवल स्टाफ खाता'
                    : 'Staff Account Only'}
                </strong>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Mail className="w-3 h-3" />
                {request.emailVerified ? 'Email ✓' : 'Email —'}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                <ShieldCheck className="w-3 h-3" />
                {request.reauthVerified ? 'Re-Auth ✓' : 'Re-Auth —'}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                  request.phoneOtpVerified
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <Smartphone className="w-3 h-3" />
                {request.phoneOtpVerified ? 'Mobile OTP ✓' : hi ? 'OTP नहीं' : 'No OTP'}
              </span>
            </div>
          </div>

          {/* Cancel Requested Flag Banner */}
          {request.cancelRequested && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong>{hi ? 'रोकने का अनुरोध दर्ज है:' : 'Stop Request Logged:'}</strong>{' '}
                {request.cancelRequestNote ||
                  (hi
                    ? 'आपने डिलीशन रोकने का अनुरोध किया है।'
                    : 'You requested to stop this deletion.')}
              </div>
            </div>
          )}

          {msg && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                msg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              }`}
            >
              {msg.text}
            </div>
          )}

          {/* Auth Login Deletion Retry Mode (shown when completed in Firestore but Auth UID still exists) */}
          {authDeletePendingRetry && (
            <form
              onSubmit={handleRetryAuthDelete}
              className="space-y-3 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4"
            >
              <div className="text-sm font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {hi
                    ? 'अंतिम चरण बाकी: लॉगिन हटाना'
                    : 'Final Step Pending: Delete Login'}
                </span>
              </div>
              <p className="text-xs text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                {hi
                  ? 'आपका डिलीशन अनुरोध पूर्ण दर्ज हो चुका है, लेकिन आपका Firebase लॉगिन (Email/Password) अभी सक्रिय है। नीचे दोबारा पुष्टि करके लॉगिन हटाएं।'
                  : 'Your deletion request is already marked completed, but your Firebase login is still active. Re-verify below to remove your login now.'}
              </p>
              {purgeSummary && (
                <p className="text-[11px] text-amber-900 dark:text-amber-200 bg-white/70 dark:bg-[#0B0F19]/60 border border-amber-200 dark:border-amber-900 rounded-lg px-2.5 py-1.5">
                  {hi
                    ? `वर्कशॉप रिकॉर्ड डिलीट किए गए: ${purgeSummary.deletedDocs}।${
                        purgeSummary.failedCollections.length > 0
                          ? ` कुछ संग्रह (${purgeSummary.failedCollections.join(', ')}) Super Admin की अंतिम सफाई में हटेंगे।`
                          : ' सुरक्षित ऑडिट रिकॉर्ड (payments/editHistory/प्रोफ़ाइल) Super Admin की अंतिम सफाई तक बने रहेंगे।'
                      }`
                    : `Workshop records deleted: ${purgeSummary.deletedDocs}.${
                        purgeSummary.failedCollections.length > 0
                          ? ` Some collections (${purgeSummary.failedCollections.join(', ')}) remain for Super Admin's final wipe.`
                          : ' Protected records (payments/editHistory/profile) remain until Super Admin’s final wipe.'
                      }`}
                </p>
              )}
              {usesPassword && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {hi ? 'पुष्टि के लिए पासवर्ड' : 'Password to confirm'}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={hi ? 'पासवर्ड डालें...' : 'Enter password...'}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
                    required
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {busy
                    ? hi
                      ? 'लॉगिन डिलीट हो रहा है...'
                      : 'Deleting login...'
                    : hi
                    ? 'Retry Login Delete (लॉगिन डिलीट करें)'
                    : 'Retry Login Delete'}
                </span>
              </button>
            </form>
          )}

          {/* Mode: Overview */}
          {!authDeletePendingRetry && mode === 'overview' && (
            <div className="space-y-3">
              <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed space-y-1.5">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {hi ? 'अब क्या करना है?' : 'What should you do?'}
                </div>
                <p>
                  •{' '}
                  {hi
                    ? 'अगर यह request आपने ही भेजी है, तो कोई action न लें — 7 दिन पूरे होने पर डेटा स्थायी रूप से डिलीट कर दिया जाएगा।'
                    : 'If you genuinely requested deletion, take no action — your data will be permanently deleted after 7 days.'}
                </p>
                <p>
                  •{' '}
                  {hi
                    ? 'अगर यह request किसी और ने या गलती से भेज दी है, तो नीचे "डिलीशन रोकें / Cancel" बटन से तुरंत रोक सकते हैं।'
                    : 'If someone else or you sent this by mistake, tap "Stop / Cancel Deletion" below to protect your account.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setMsg(null);
                  setMode('cancel');
                }}
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <Undo2 className="w-4 h-4" />
                <span>
                  {hi ? 'डिलीशन रोकें और अकाउंट बचाएं' : 'Stop / Cancel Deletion Request'}
                </span>
              </button>

              {canSelfDelete && (
                <button
                  type="button"
                  onClick={() => {
                    setMsg(null);
                    setMode('self_delete');
                  }}
                  className="w-full h-11 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>
                    {hi
                      ? '7 दिन पूर्ण — अब स्थायी रूप से डिलीट करें'
                      : '7 Days Complete — Delete Account Permanently'}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Mode: Stop / Cancel Deletion (Protected by Re-Auth) */}
          {!authDeletePendingRetry && mode === 'cancel' && (
            <form onSubmit={handleStopDeletion} className="space-y-3 rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 p-4">
              <div className="text-sm font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {hi ? 'पहचान पुष्टि करके डिलीशन रोकें' : 'Verify Identity to Stop Deletion'}
                </span>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {hi ? 'कारण / नोट (वैकल्पिक)' : 'Reason / Note (optional)'}
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={cancelNote}
                  onChange={(e) => setCancelNote(e.target.value)}
                  placeholder={
                    hi
                      ? 'जैसे: यह request मैंने नहीं भेजी / गलती से हो गई'
                      : 'e.g., I did not request this / sent by mistake'
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
                />
              </div>
              {usesPassword ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {hi ? 'आपका अकाउंट पासवर्ड' : 'Your Account Password'}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={hi ? 'पासवर्ड डालें...' : 'Enter password...'}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
                    required
                  />
                </div>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {hi
                    ? 'बटन दबाने पर Google अकाउंट पुष्टि पॉपअप खुलेगा।'
                    : 'Tapping confirm will open Google account verification.'}
                </p>
              )}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMode('overview');
                    setPassword('');
                    setMsg(null);
                  }}
                  className="flex-1 h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs font-semibold cursor-pointer"
                >
                  {hi ? 'वापस' : 'Back'}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  {busy
                    ? hi
                      ? 'प्रोसेस हो रहा है...'
                      : 'Processing...'
                    : usesPassword
                    ? hi
                      ? 'पुष्टि करें व रोकें'
                      : 'Confirm & Stop'
                    : hi
                    ? 'Google से पुष्टि करें'
                    : 'Verify with Google'}
                </button>
              </div>
            </form>
          )}

          {/* Mode: Permanent Self-Deletion after 7 days */}
          {!authDeletePendingRetry && mode === 'self_delete' && (
            <form onSubmit={handleExecuteSelfDelete} className="space-y-3 rounded-2xl border border-red-300 dark:border-red-900 bg-red-50/50 dark:bg-red-950/25 p-4">
              <div className="text-sm font-bold text-red-800 dark:text-red-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {hi ? 'अंतिम चेतावनी: स्थायी डिलीशन' : 'Final Warning: Permanent Deletion'}
                </span>
              </div>
              <p className="text-xs text-red-900/90 dark:text-red-200/90 leading-relaxed">
                {isAdminGarageScope
                  ? hi
                    ? 'आपका Firebase लॉगिन और वर्कशॉप डेटा (एंट्री, गाड़ियाँ, रिमाइंडर, पार्ट्स, कार बाज़ार, स्टाफ, बैकअप) तुरंत डिलीट हो जाएगा। सुरक्षित ऑडिट रिकॉर्ड (पेमेंट, एडिट हिस्ट्री, एक्सेस कंट्रोल, रूट प्रोफ़ाइल) Super Admin की अंतिम सफाई तक बने रहेंगे।'
                    : 'Your Firebase login and workshop data (entries, vehicles, reminders, parts, car bazar, staff, backups) will be deleted immediately. Protected audit records (payments, edit history, access control, root profile) remain until Super Admin performs the final wipe.'
                  : hi
                  ? 'आपका Firebase लॉगिन स्थायी रूप से हटा दिया जाएगा। इसे वापस नहीं लाया जा सकता।'
                  : 'Your Firebase login will be permanently deleted. This action cannot be undone.'}
              </p>
              {usesPassword && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {hi ? 'पुष्टि के लिए पासवर्ड' : 'Password to confirm'}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={hi ? 'पासवर्ड डालें...' : 'Enter password...'}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs"
                    required
                  />
                </div>
              )}
              <label className="flex items-start gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmCheck}
                  onChange={(e) => setConfirmCheck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-red-600 cursor-pointer"
                />
                <span>
                  {hi
                    ? 'मैं समझता/समझती हूँ कि मेरा खाता और डेटा हमेशा के लिए डिलीट हो जाएगा।'
                    : 'I understand my account and data will be permanently deleted forever.'}
                </span>
              </label>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMode('overview');
                    setPassword('');
                    setConfirmCheck(false);
                    setMsg(null);
                  }}
                  className="flex-1 h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-xs font-semibold cursor-pointer"
                >
                  {hi ? 'वापस' : 'Back'}
                </button>
                <button
                  type="submit"
                  disabled={busy || !confirmCheck}
                  className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  {busy
                    ? hi
                      ? 'डिलीट हो रहा है...'
                      : 'Deleting...'
                    : hi
                    ? 'स्थायी डिलीट करें'
                    : 'Delete Forever'}
                </button>
              </div>
            </form>
          )}

          {/* Footer Sign Out */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-slate-400 truncate">
              ID: {request.id.slice(0, 22)}
            </span>
            <button
              type="button"
              onClick={() => signOutUser()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{hi ? 'लॉग आउट' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
