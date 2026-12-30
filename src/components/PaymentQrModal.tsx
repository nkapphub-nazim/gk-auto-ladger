import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Lock,
  QrCode,
  ShieldAlert,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BillingAccount,
  Language,
  PaymentReceiptDoc,
  PaymentRequestDoc,
  PlatformConfig,
  SubscriptionPlan,
} from '../types/garage';
import {
  fetchGatedQrVault,
  prepareReceiptFile,
  renderWatermarkedQrCanvas,
  requestQrAccess,
  submitPaymentReceipt,
} from '../lib/billingStore';
import { computeRemainingTime } from '../lib/serverClock';
import { useBackHandler } from '../lib/backStack';

interface PaymentQrModalProps {
  open: boolean;
  lang: Language;
  billing: BillingAccount;
  platformConfig: PlatformConfig;
  myRequests: PaymentRequestDoc[];
  myReceipts: PaymentReceiptDoc[];
  serverNowMs: number;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const PaymentQrModal: React.FC<PaymentQrModalProps> = ({
  open,
  lang,
  billing,
  platformConfig,
  myRequests,
  myReceipts,
  serverNowMs,
  onClose,
  onToast,
}) => {
  const plans = platformConfig.plans;
  const [selectedPlanId, setSelectedPlanId] = useState<string>(plans[0]?.id || 'monthly');
  const [requestBusy, setRequestBusy] = useState(false);

  // Gated QR canvas state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState('');
  const [payeeLabel, setPayeeLabel] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');

  // Receipt upload state
  const [utrRef, setUtrRef] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [preparedFile, setPreparedFile] = useState<{
    fileDataUrl: string;
    fileName: string;
    fileMimeType: string;
    fileSizeBytes: number;
  } | null>(null);
  const [fileError, setFileError] = useState('');
  const [fileBusy, setFileBusy] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [forceReupload, setForceReupload] = useState(false);

  useBackHandler(open && !submitBusy && !requestBusy && !fileBusy, onClose);

  const selectedPlan: SubscriptionPlan | undefined = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || plans[0],
    [plans, selectedPlanId]
  );

  const qrRemaining = useMemo(() => {
    if (!billing.qrAccess.enabled || !billing.qrAccess.expiresAtMs) {
      return { expired: true, labelEn: 'Locked', labelHi: 'बंद', remainingMs: 0 };
    }
    return computeRemainingTime(billing.qrAccess.expiresAtMs, serverNowMs);
  }, [billing.qrAccess.enabled, billing.qrAccess.expiresAtMs, serverNowMs]);

  const qrUnlocked = billing.qrAccess.enabled && !qrRemaining.expired;

  const latestPendingRequest = useMemo(
    () => myRequests.find((r) => r.status === 'pending' || r.status === 'qr_unlocked') || null,
    [myRequests]
  );

  const latestReceipt = myReceipts[0] || null;
  const underVerification =
    billing.latestReceiptStatus === 'under_verification' ||
    latestReceipt?.status === 'under_verification';
  const lastRejected =
    !forceReupload &&
    !qrUnlocked &&
    (billing.latestReceiptStatus === 'rejected' || latestReceipt?.status === 'rejected');

  useEffect(() => {
    if (qrUnlocked && billing.qrAccess.requestedAmount > 0 && !amountPaid) {
      setAmountPaid(String(billing.qrAccess.requestedAmount));
    } else if (!qrUnlocked && selectedPlan && !amountPaid) {
      setAmountPaid(String(selectedPlan.priceInr));
    }
  }, [qrUnlocked, billing.qrAccess.requestedAmount, selectedPlan, amountPaid]);

  // Fetch gated QR from Firestore ONLY when Super Admin explicitly unlocked & unexpired
  useEffect(() => {
    if (!open || !qrUnlocked) {
      setQrDataUrl('');
      setPayeeLabel('');
      setQrError('');
      return;
    }
    let cancelled = false;
    setQrLoading(true);
    setQrError('');
    fetchGatedQrVault()
      .then((vault) => {
        if (cancelled) return;
        if (!vault || !vault.qrImageDataUrl) {
          setQrError(
            lang === 'hi'
              ? 'Super Admin ने अभी भुगतान QR छवि अपलोड नहीं की है। कृपया संपर्क करें।'
              : 'Payment QR image has not been uploaded by Super Admin yet. Please contact support.'
          );
          return;
        }
        setQrDataUrl(vault.qrImageDataUrl);
        setPayeeLabel(vault.payeeLabel || 'GK Auto Ledger');
      })
      .catch(() => {
        if (!cancelled) {
          setQrError(
            lang === 'hi'
              ? 'QR लोड नहीं हो सका। समय सीमा समाप्त या अनुमति बंद हो सकती है।'
              : 'Unable to load QR. Access window may have expired or been revoked.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setQrLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, qrUnlocked, lang]);

  // Render watermarked anti-misuse QR onto <canvas>
  useEffect(() => {
    if (!open || !qrUnlocked || !qrDataUrl || !canvasRef.current) return;
    const serverTimeText = new Date(serverNowMs).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    void renderWatermarkedQrCanvas(canvasRef.current, qrDataUrl, {
      adminId: billing.adminId,
      sessionCode: billing.qrAccess.sessionCode || 'QR-SESSION',
      serverTimeText,
    }).catch(() => {
      setQrError(lang === 'hi' ? 'QR रेंडर नहीं हो सका।' : 'Failed to render watermarked QR.');
    });
  }, [open, qrUnlocked, qrDataUrl, billing.adminId, billing.qrAccess.sessionCode, serverNowMs, lang]);

  if (!open) return null;

  const handleRequestQr = async () => {
    if (!selectedPlan) return;
    setRequestBusy(true);
    try {
      await requestQrAccess({ billing, plan: selectedPlan });
      setForceReupload(false);
      onToast(
        lang === 'hi'
          ? 'QR एक्सेस अनुरोध Super Admin को भेजा गया।'
          : 'QR access request sent to Super Admin.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to request QR access');
    } finally {
      setRequestBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError('');
    setFileBusy(true);
    try {
      const prepared = await prepareReceiptFile(file);
      setPreparedFile(prepared);
    } catch (err) {
      setPreparedFile(null);
      setFileError(err instanceof Error ? err.message : 'Invalid receipt file.');
    } finally {
      setFileBusy(false);
      e.target.value = '';
    }
  };

  const handleSubmitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preparedFile) {
      setFileError(
        lang === 'hi'
          ? 'कृपया भुगतान रसीद (इमेज या PDF) अपलोड करें।'
          : 'Please upload a payment receipt (image or PDF).'
      );
      return;
    }
    const cleanUtr = utrRef.trim();
    if (!cleanUtr) {
      setFileError(
        lang === 'hi'
          ? 'कृपया UTR / ट्रांज़ैक्शन नंबर दर्ज करें।'
          : 'Please enter the UTR / Transaction Reference number.'
      );
      return;
    }
    const amt = Number(amountPaid);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFileError(
        lang === 'hi' ? 'कृपया सही भुगतान राशि दर्ज करें।' : 'Please enter a valid payment amount.'
      );
      return;
    }

    setSubmitBusy(true);
    setFileError('');
    try {
      await submitPaymentReceipt({
        billing,
        requestId: billing.qrAccess.requestId || latestPendingRequest?.id || '',
        planName:
          billing.qrAccess.requestedPlan ||
          latestPendingRequest?.planName ||
          selectedPlan?.name ||
          'Plan Renewal',
        durationDays: latestPendingRequest?.durationDays || selectedPlan?.durationDays || 30,
        amountPaid: amt,
        utrRef: cleanUtr,
        ...preparedFile,
      });
      setPreparedFile(null);
      setUtrRef('');
      setForceReupload(false);
      onToast(
        lang === 'hi'
          ? 'रसीद जमा हो गई! सत्यापन के बाद प्लान सक्रिय होगा।'
          : 'Receipt submitted! Your plan will activate after verification.'
      );
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Receipt submission failed.');
    } finally {
      setSubmitBusy(false);
    }
  };

  const copyAdminId = async () => {
    try {
      await navigator.clipboard.writeText(billing.adminId);
      onToast(lang === 'hi' ? 'Admin ID कॉपी हो गया' : 'Admin ID copied');
    } catch {
      onToast(billing.adminId);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onContextMenu={(e) => {
        if (qrUnlocked) e.preventDefault();
      }}
    >
      <div className="w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 shadow-2xl pb-safe sm:pb-0">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#131A26]/95 backdrop-blur">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {lang === 'hi' ? 'प्लान खरीदें / मैन्युअल QR भुगतान' : 'Upgrade / Manual QR Payment'}
              </h2>
              <button
                type="button"
                onClick={copyAdminId}
                className="inline-flex items-center gap-1 text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {billing.adminId}
                <Copy className="w-3 h-3" />
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Status: Payment Under Verification */}
          {underVerification && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-4 flex items-start gap-3">
              <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                  {lang === 'hi' ? 'भुगतान सत्यापन के अधीन है' : 'Payment Under Verification'}
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-300/90 leading-relaxed">
                  {lang === 'hi'
                    ? 'आपकी रसीद Super Admin को मिल गई है। पुष्टि होते ही आपका प्लान अपने आप सक्रिय हो जाएगा और सुरक्षा के लिए QR लॉक कर दिया गया है।'
                    : 'Your receipt has been received by Super Admin. Your plan will activate once verified, and QR access has been locked for security.'}
                </p>
                {latestReceipt && (
                  <p className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
                    UTR: {latestReceipt.utrRef} · ₹{latestReceipt.amountPaid} · {latestReceipt.planName}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Status: Last Receipt Rejected */}
          {lastRejected && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 p-4 flex items-start gap-3">
              <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-2 flex-1">
                <p className="text-sm font-bold text-rose-900 dark:text-rose-200">
                  {lang === 'hi' ? 'रसीद अस्वीकृत की गई' : 'Receipt Rejected'}
                </p>
                <p className="text-xs text-rose-800 dark:text-rose-300/90">
                  {billing.latestReceiptNote ||
                    latestReceipt?.reviewerNote ||
                    (lang === 'hi' ? 'कृपया सही रसीद दोबारा भेजें।' : 'Please submit a valid receipt again.')}
                </p>
                <button
                  type="button"
                  onClick={() => setForceReupload(true)}
                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  {lang === 'hi' ? 'दोबारा रसीद अपलोड / QR मांगें' : 'Re-upload Receipt / Request QR'}
                </button>
              </div>
            </div>
          )}

          {/* UNLOCKED GATED QR + RECEIPT UPLOAD */}
          {qrUnlocked && !underVerification && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-3.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200 truncate">
                    {lang === 'hi'
                      ? `QR खुला है (${billing.qrAccess.sessionCode || 'सुरक्षित सत्र'})`
                      : `QR Unlocked (${billing.qrAccess.sessionCode || 'Secure Session'})`}
                  </span>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                  {lang === 'hi' ? qrRemaining.labelHi : qrRemaining.labelEn}
                </span>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-4 flex flex-col items-center text-center select-none">
                {qrLoading ? (
                  <div className="w-[260px] h-[260px] flex items-center justify-center text-xs text-slate-500">
                    {lang === 'hi' ? 'सुरक्षित QR लोड हो रहा है...' : 'Loading protected QR...'}
                  </div>
                ) : qrError ? (
                  <div className="p-4 text-xs text-rose-600 dark:text-rose-400 flex flex-col items-center gap-2">
                    <AlertTriangle className="w-6 h-6" />
                    <span>{qrError}</span>
                  </div>
                ) : (
                  <>
                    <canvas
                      ref={canvasRef}
                      onContextMenu={(e) => e.preventDefault()}
                      onDragStart={(e) => e.preventDefault()}
                      className="w-[260px] h-[260px] sm:w-[290px] sm:h-[290px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white shadow-sm select-none pointer-events-none"
                    />
                    {payeeLabel && (
                      <p className="mt-2.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                        {payeeLabel}
                      </p>
                    )}
                    {billing.qrAccess.requestedAmount > 0 && (
                      <p className="text-xs font-semibold text-blue-700 dark:text-blue-300 mt-0.5">
                        {lang === 'hi' ? 'देय राशि' : 'Amount'}: ₹{billing.qrAccess.requestedAmount}
                        {billing.qrAccess.requestedPlan ? ` · ${billing.qrAccess.requestedPlan}` : ''}
                      </p>
                    )}
                    <div className="mt-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-3 py-2 flex items-start gap-2 text-left w-full">
                      <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-snug">
                        {lang === 'hi'
                          ? `यह QR केवल आपकी ID (${billing.adminId}) के लिए अस्थायी रूप से खुला है। स्क्रीनशॉट लेना या साझा करना प्रतिबंधित है और सभी एक्सेस लॉग होते हैं।`
                          : `This QR is watermarked exclusively for ${billing.adminId}. Sharing or redistributing is prohibited and access is audited.`}
                      </p>
                    </div>
                  </>
                )}
              </div>

              {/* Upload Receipt Form */}
              <form
                onSubmit={handleSubmitReceipt}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-4 space-y-3"
              >
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Upload className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  {lang === 'hi' ? 'भुगतान रसीद अपलोड करें' : 'Upload Payment Receipt'}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {lang === 'hi' ? 'UTR / ट्रांज़ैक्शन नंबर' : 'UTR / Transaction Ref'}{' '}
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={utrRef}
                      onChange={(e) => setUtrRef(e.target.value)}
                      placeholder="e.g. 436123456789"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {lang === 'hi' ? 'भुगतान राशि (₹)' : 'Amount Paid (₹)'}{' '}
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={amountPaid}
                      onChange={(e) => setAmountPaid(e.target.value)}
                      placeholder="299"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <label className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 px-4 py-4 text-center cursor-pointer transition-colors">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  {preparedFile ? (
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <FileText className="w-4 h-4" />
                      <span className="truncate max-w-[240px]">{preparedFile.fileName}</span>
                      <span className="text-slate-400">
                        ({Math.max(1, Math.round(preparedFile.fileSizeBytes / 1024))} KB)
                      </span>
                    </div>
                  ) : (
                    <>
                      <Upload className="w-5 h-5 text-slate-400" />
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {fileBusy
                          ? lang === 'hi'
                            ? 'फ़ाइल तैयार हो रही है...'
                            : 'Preparing file...'
                          : lang === 'hi'
                          ? 'रसीद स्क्रीनशॉट (JPG/PNG/WebP) या PDF चुनें'
                          : 'Choose receipt screenshot (JPG/PNG/WebP) or small PDF'}
                      </span>
                    </>
                  )}
                </label>

                {fileError && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{fileError}</p>
                )}

                <button
                  type="submit"
                  disabled={submitBusy || fileBusy}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold cursor-pointer transition-colors"
                >
                  {submitBusy
                    ? lang === 'hi'
                      ? 'जमा हो रहा है...'
                      : 'Submitting...'
                    : lang === 'hi'
                    ? 'OK / रसीद जमा करें'
                    : 'OK / Submit Receipt'}
                </button>
              </form>
            </div>
          )}

          {/* LOCKED STATE — Select plan & Request QR Access */}
          {!qrUnlocked && !underVerification && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-4 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {lang === 'hi' ? 'भुगतान QR सुरक्षा हेतु लॉक है' : 'Payment QR Is Locked'}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {lang === 'hi'
                      ? 'नीचे अपना प्लान चुनकर "QR एक्सेस मांगें" पर क्लिक करें। Super Admin की अनुमति मिलते ही QR केवल आपके लिए सीमित समय के लिए खुल जाएगा।'
                      : 'Select a plan below and click "Request QR Access". Super Admin will unlock a time-limited watermarked QR exclusively for your Admin ID.'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {lang === 'hi' ? 'प्लान चुनें' : 'Choose a Plan'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {plans.map((plan) => {
                    const active = plan.id === selectedPlan?.id;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => {
                          setSelectedPlanId(plan.id);
                          setAmountPaid(String(plan.priceInr));
                        }}
                        className={`rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                          active
                            ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-blue-500'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:border-blue-300'
                        }`}
                      >
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {lang === 'hi' ? plan.nameHi : plan.name}
                        </p>
                        <p className="text-xl font-extrabold text-blue-700 dark:text-blue-400 mt-1">
                          ₹{plan.priceInr}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {plan.durationDays} {lang === 'hi' ? 'दिन' : 'days'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {latestPendingRequest && latestPendingRequest.status === 'pending' && (
                <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 px-3.5 py-2.5 text-xs text-blue-800 dark:text-blue-200 flex items-center gap-2">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'hi'
                      ? `अनुरोध भेजा जा चुका है (${latestPendingRequest.planName} · ₹${latestPendingRequest.amount}) — Super Admin की अनुमति की प्रतीक्षा है।`
                      : `Request pending (${latestPendingRequest.planName} · ₹${latestPendingRequest.amount}) — waiting for Super Admin to unlock QR.`}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={handleRequestQr}
                disabled={requestBusy || !selectedPlan}
                className="w-full py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <QrCode className="w-4 h-4" />
                {requestBusy
                  ? lang === 'hi'
                    ? 'भेजा जा रहा है...'
                    : 'Sending request...'
                  : latestPendingRequest?.status === 'pending'
                  ? lang === 'hi'
                    ? 'QR एक्सेस दोबारा मांगें'
                    : 'Request QR Access Again'
                  : lang === 'hi'
                  ? 'QR एक्सेस मांगें'
                  : 'Request QR Access'}
              </button>
            </div>
          )}

          {/* Support footer */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span>{lang === 'hi' ? 'सहायता:' : 'Support:'}</span>
              {platformConfig.supportName && (
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {platformConfig.supportName} ·
                </span>
              )}
              <a
                href={`mailto:${platformConfig.supportEmail}`}
                className="text-blue-600 dark:text-blue-400 hover:underline font-mono truncate"
              >
                {platformConfig.supportEmail}
              </a>
            </div>
            {platformConfig.supportPhone && (
              <a
                href={`tel:${platformConfig.supportPhone.replace(/\s+/g, '')}`}
                className="font-mono text-slate-700 dark:text-slate-300 hover:underline shrink-0"
              >
                {platformConfig.supportPhone}
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
