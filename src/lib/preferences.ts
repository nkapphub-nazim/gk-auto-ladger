import type { BillType, Language, PaymentMode } from '../types/garage';

export interface LocalAppPreferences {
  defaultBillType: BillType;
  defaultPaymentMode: PaymentMode;
  billFooterNote: string;
  whatsappMessageLang: Language;
  duplicateVehicleWarning: boolean;
  confirmBeforeRecycleBin: boolean;
}

const PREFS_STORAGE_KEY = 'gk_local_app_prefs_v1';

export const DEFAULT_LOCAL_PREFERENCES: LocalAppPreferences = {
  defaultBillType: 'Normal',
  defaultPaymentMode: 'Cash',
  billFooterNote: '',
  whatsappMessageLang: 'hi',
  duplicateVehicleWarning: true,
  confirmBeforeRecycleBin: true,
};

export function loadLocalPreferences(fallbackLang: Language = 'hi'): LocalAppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_LOCAL_PREFERENCES, whatsappMessageLang: fallbackLang };
    }
    const parsed = JSON.parse(raw) as Partial<LocalAppPreferences>;
    return {
      defaultBillType: parsed.defaultBillType === 'GST' ? 'GST' : 'Normal',
      defaultPaymentMode:
        parsed.defaultPaymentMode === 'UPI' ||
        parsed.defaultPaymentMode === 'Bank' ||
        parsed.defaultPaymentMode === 'Other'
          ? parsed.defaultPaymentMode
          : 'Cash',
      billFooterNote: typeof parsed.billFooterNote === 'string' ? parsed.billFooterNote.slice(0, 240) : '',
      whatsappMessageLang: parsed.whatsappMessageLang === 'en' ? 'en' : parsed.whatsappMessageLang === 'hi' ? 'hi' : fallbackLang,
      duplicateVehicleWarning: typeof parsed.duplicateVehicleWarning === 'boolean' ? parsed.duplicateVehicleWarning : true,
      confirmBeforeRecycleBin: typeof parsed.confirmBeforeRecycleBin === 'boolean' ? parsed.confirmBeforeRecycleBin : true,
    };
  } catch {
    return { ...DEFAULT_LOCAL_PREFERENCES, whatsappMessageLang: fallbackLang };
  }
}

export function saveLocalPreferences(patch: Partial<LocalAppPreferences>, fallbackLang: Language = 'hi'): LocalAppPreferences {
  const current = loadLocalPreferences(fallbackLang);
  const next: LocalAppPreferences = {
    ...current,
    ...patch,
    billFooterNote: String(patch.billFooterNote ?? current.billFooterNote).trim().slice(0, 240),
  };
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return next;
}
