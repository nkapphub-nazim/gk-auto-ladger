import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  ReceiptText,
  Store,
} from 'lucide-react';
import type { BillType, GarageProfile, Language, PaymentMode } from '../../types/garage';
import { getStrings } from '../../lib/i18n';
import { updateGarageProfile } from '../../lib/garageStore';
import { loadLocalPreferences, saveLocalPreferences } from '../../lib/preferences';
import { inpClass, SettingsCard, SettingsSubHeader, StatusBadge } from './SettingsPrimitives';
import { FormLegend, OptionalTag, RequiredMark } from '../FormFieldHelpers';

interface GarageBillingSettingsPageProps {
  lang: Language;
  uid: string;
  profile: GarageProfile;
  isAdmin: boolean;
  needsEmailVerification: boolean;
  onResendVerification?: () => Promise<void>;
  onRequestAdminUnlock?: () => void;
  onToast: (msg: string) => void;
  onBack: () => void;
}

export const GarageBillingSettingsPage: React.FC<GarageBillingSettingsPageProps> = ({
  lang,
  uid,
  profile,
  isAdmin,
  needsEmailVerification,
  onResendVerification,
  onRequestAdminUnlock,
  onToast,
  onBack,
}) => {
  const t = getStrings(lang);

  const [garageName, setGarageName] = useState(profile.garageName || 'GK Auto Ledger');
  const [ownerName, setOwnerName] = useState(profile.ownerName || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [address, setAddress] = useState(profile.address || '');
  const [gstNumber, setGstNumber] = useState(profile.gstNumber || '');
  const [nextBillNumber, setNextBillNumber] = useState(String(profile.nextBillNumber || 1));
  const [defaultGstRate, setDefaultGstRate] = useState(String(profile.defaultGstRate ?? 18));
  const [invoicePrefix, setInvoicePrefix] = useState(profile.invoicePrefix || '');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Safe local billing preferences (zero Firestore schema risk)
  const [localDefaults, setLocalDefaults] = useState(() => loadLocalPreferences(lang));
  const [localStatus, setLocalStatus] = useState('');

  useEffect(() => {
    setGarageName(profile.garageName || 'GK Auto Ledger');
    setOwnerName(profile.ownerName || '');
    setPhone(profile.phone || '');
    setAddress(profile.address || '');
    setGstNumber(profile.gstNumber || '');
    setNextBillNumber(String(profile.nextBillNumber || 1));
    setDefaultGstRate(String(profile.defaultGstRate ?? 18));
    setInvoicePrefix(profile.invoicePrefix || '');
  }, [profile]);

  const handleSaveGarage = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    if (needsEmailVerification) {
      const msg = t.settingsHub.garage.verifyBeforeSave;
      setStatus({ type: 'error', msg });
      onToast(msg);
      return;
    }
    if (!isAdmin) {
      const msg = t.settingsHub.garage.adminOnlyBanner;
      setStatus({ type: 'error', msg });
      onToast(msg);
      onRequestAdminUnlock?.();
      return;
    }
    setSaving(true);
    try {
      await updateGarageProfile(uid, {
        garageName: garageName.trim() || 'GK Auto Ledger',
        ownerName: ownerName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        gstNumber: gstNumber.trim().toUpperCase(),
        invoicePrefix: invoicePrefix.trim().slice(0, 12),
        defaultGstRate: Math.max(0, Math.min(28, Number(defaultGstRate) || 0)),
        nextBillNumber: Math.max(1, Math.floor(Number(nextBillNumber) || 1)),
      });
      setStatus({ type: 'success', msg: t.settings.saved });
      onToast(t.settings.saved);
    } catch (err) {
      const msg = (err as Error).message;
      setStatus({ type: 'error', msg });
      onToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLocalDefaults = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveLocalPreferences(
      {
        defaultBillType: localDefaults.defaultBillType,
        defaultPaymentMode: localDefaults.defaultPaymentMode,
        billFooterNote: localDefaults.billFooterNote,
      },
      lang
    );
    setLocalDefaults(saved);
    setLocalStatus(t.settingsHub.garage.localDefaultsSaved);
    onToast(t.settingsHub.garage.localDefaultsSaved);
  };

  return (
    <div className="space-y-4 pb-6">
      <SettingsSubHeader
        title={t.settingsHub.categories.garage.title}
        subtitle={t.settingsHub.categories.garage.desc}
        backLabel={t.settingsHub.backToSettings}
        onBack={onBack}
        hideBackOnDesktop
      />

      {needsEmailVerification && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <span>{t.settingsHub.garage.verifyBeforeSave}</span>
          {onResendVerification && (
            <button
              type="button"
              onClick={async () => {
                await onResendVerification();
                onToast(t.settingsHub.security.emailSentToast);
              }}
              className="min-h-[38px] px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
            >
              {t.auth.resendVerify}
            </button>
          )}
        </div>
      )}

      {!isAdmin && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/40 px-4 py-3 text-xs text-blue-900 dark:text-blue-200 flex flex-wrap items-center justify-between gap-2">
          <span>{t.settingsHub.garage.adminOnlyBanner}</span>
          {onRequestAdminUnlock && (
            <button
              type="button"
              onClick={onRequestAdminUnlock}
              className="min-h-[38px] px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              {t.settings.unlockAdmin}
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSaveGarage}>
        <SettingsCard
          icon={Store}
          title={t.settings.garageDetails}
          description={t.settingsHub.categories.garage.desc}
          badge={
            <StatusBadge tone={isAdmin ? 'blue' : 'slate'}>
              {isAdmin ? t.settingsHub.badges.admin : lang === 'hi' ? 'केवल देखें' : 'Read Only'}
            </StatusBadge>
          }
        >
          <FormLegend lang={lang} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.auth.garageName}<RequiredMark />
              </label>
              <input
                type="text"
                required
                value={garageName}
                onChange={(e) => setGarageName(e.target.value)}
                className={inpClass}
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.settingsHub.garage.garageNameDesc}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.auth.ownerName}<OptionalTag lang={lang} />
              </label>
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className={inpClass}
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.settingsHub.garage.ownerNameDesc}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.entry.contactNumber}<OptionalTag lang={lang} />
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={`${inpClass} font-mono`}
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.settingsHub.garage.phoneDesc}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {lang === 'hi' ? 'GST नंबर' : 'GST Number'}<OptionalTag lang={lang} />
              </label>
              <input
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                className={`${inpClass} font-mono uppercase`}
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.settingsHub.garage.gstDesc}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t.entry.address}<OptionalTag lang={lang} />
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className={inpClass}
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.settingsHub.garage.addressDesc}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.settings.nextBill}
              </label>
              <input
                type="number"
                min={1}
                value={nextBillNumber}
                onChange={(e) => setNextBillNumber(e.target.value)}
                className={`${inpClass} font-mono`}
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.settingsHub.garage.nextBillDesc}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.settings.invoicePrefix}
              </label>
              <input
                type="text"
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value)}
                placeholder="GK-"
                maxLength={12}
                className={`${inpClass} font-mono`}
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.settingsHub.garage.invoicePrefixDesc}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.settings.defaultGstRate}
              </label>
              <select
                value={defaultGstRate}
                onChange={(e) => setDefaultGstRate(e.target.value)}
                className={`${inpClass} font-mono`}
              >
                <option value="0">0%</option>
                <option value="5">5%</option>
                <option value="12">12%</option>
                <option value="18">18%</option>
                <option value="28">28%</option>
              </select>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.settingsHub.garage.gstRateDesc}
              </p>
            </div>
          </div>

          {status && (
            <div
              className={`rounded-xl border px-3 py-2.5 text-xs font-medium flex items-center gap-2 ${
                status.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
              }`}
            >
              {status.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{status.msg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving || needsEmailVerification}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 min-h-[46px] rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {saving ? t.common.loading : t.settings.saveSettings}
          </button>
        </SettingsCard>
      </form>

      {/* Safe Local Billing Preferences */}
      <form onSubmit={handleSaveLocalDefaults}>
        <SettingsCard
          icon={ReceiptText}
          iconTone="purple"
          title={t.settingsHub.garage.defaultsTitle}
          description={t.settingsHub.garage.defaultsDesc}
          badge={<StatusBadge tone="slate">{t.settingsHub.badges.local}</StatusBadge>}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.settingsHub.garage.defaultBillType}
              </label>
              <select
                value={localDefaults.defaultBillType}
                onChange={(e) => {
                  setLocalStatus('');
                  setLocalDefaults((prev) => ({
                    ...prev,
                    defaultBillType: e.target.value as BillType,
                  }));
                }}
                className={inpClass}
              >
                <option value="Normal">{t.settingsHub.garage.normalBill}</option>
                <option value="GST">{t.settingsHub.garage.gstBill}</option>
              </select>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.settingsHub.garage.defaultBillTypeDesc}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.settingsHub.garage.defaultPaymentMode}
              </label>
              <select
                value={localDefaults.defaultPaymentMode}
                onChange={(e) => {
                  setLocalStatus('');
                  setLocalDefaults((prev) => ({
                    ...prev,
                    defaultPaymentMode: e.target.value as PaymentMode,
                  }));
                }}
                className={inpClass}
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank">Bank</option>
                <option value="Other">Other</option>
              </select>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.settingsHub.garage.defaultPaymentModeDesc}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t.settingsHub.garage.billFooterNote}
            </label>
            <textarea
              rows={2}
              maxLength={240}
              value={localDefaults.billFooterNote}
              onChange={(e) => {
                setLocalStatus('');
                setLocalDefaults((prev) => ({ ...prev, billFooterNote: e.target.value }));
              }}
              placeholder={t.settingsHub.garage.billFooterPlaceholder}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.settingsHub.garage.billFooterNoteDesc}
            </p>
          </div>

          {localStatus && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{localStatus}</span>
            </div>
          )}

          <button
            type="submit"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold cursor-pointer"
          >
            <Check className="w-4 h-4" />
            {t.settingsHub.garage.saveLocalDefaults}
          </button>
        </SettingsCard>
      </form>
    </div>
  );
};
