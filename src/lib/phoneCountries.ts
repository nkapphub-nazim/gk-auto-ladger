import type { Language } from '../types/garage';

export interface PhoneCountry {
  code: string;
  name: string;
  nameHi: string;
  dialCode: string;
  flag: string;
  minLength: number;
  maxLength: number;
  placeholder: string;
}

export const PHONE_COUNTRIES: PhoneCountry[] = [
  { code: 'IN', name: 'India', nameHi: 'भारत', dialCode: '+91', flag: '🇮🇳', minLength: 10, maxLength: 10, placeholder: '9876543210' },
  { code: 'AE', name: 'UAE', nameHi: 'यूएई', dialCode: '+971', flag: '🇦🇪', minLength: 9, maxLength: 9, placeholder: '501234567' },
  { code: 'SA', name: 'Saudi Arabia', nameHi: 'सऊदी अरब', dialCode: '+966', flag: '🇸🇦', minLength: 9, maxLength: 9, placeholder: '501234567' },
  { code: 'QA', name: 'Qatar', nameHi: 'कतर', dialCode: '+974', flag: '🇶🇦', minLength: 8, maxLength: 8, placeholder: '33123456' },
  { code: 'KW', name: 'Kuwait', nameHi: 'कुवैत', dialCode: '+965', flag: '🇰🇼', minLength: 8, maxLength: 8, placeholder: '50123456' },
  { code: 'OM', name: 'Oman', nameHi: 'ओमान', dialCode: '+968', flag: '🇴🇲', minLength: 8, maxLength: 8, placeholder: '91234567' },
  { code: 'BH', name: 'Bahrain', nameHi: 'बहरीन', dialCode: '+973', flag: '🇧🇭', minLength: 8, maxLength: 8, placeholder: '36123456' },
  { code: 'NP', name: 'Nepal', nameHi: 'नेपाल', dialCode: '+977', flag: '🇳🇵', minLength: 10, maxLength: 10, placeholder: '9812345678' },
  { code: 'BD', name: 'Bangladesh', nameHi: 'बांग्लादेश', dialCode: '+880', flag: '🇧🇩', minLength: 10, maxLength: 10, placeholder: '1712345678' },
  { code: 'LK', name: 'Sri Lanka', nameHi: 'श्रीलंका', dialCode: '+94', flag: '🇱🇰', minLength: 9, maxLength: 9, placeholder: '712345678' },
  { code: 'PK', name: 'Pakistan', nameHi: 'पाकिस्तान', dialCode: '+92', flag: '🇵🇰', minLength: 10, maxLength: 10, placeholder: '3012345678' },
  { code: 'BT', name: 'Bhutan', nameHi: 'भूटान', dialCode: '+975', flag: '🇧🇹', minLength: 8, maxLength: 8, placeholder: '17123456' },
  { code: 'US', name: 'United States', nameHi: 'अमेरिका', dialCode: '+1', flag: '🇺🇸', minLength: 10, maxLength: 10, placeholder: '4155552671' },
  { code: 'CA', name: 'Canada', nameHi: 'कनाडा', dialCode: '+1', flag: '🇨🇦', minLength: 10, maxLength: 10, placeholder: '4165550198' },
  { code: 'GB', name: 'United Kingdom', nameHi: 'यूके', dialCode: '+44', flag: '🇬🇧', minLength: 10, maxLength: 10, placeholder: '7911123456' },
  { code: 'AU', name: 'Australia', nameHi: 'ऑस्ट्रेलिया', dialCode: '+61', flag: '🇦🇺', minLength: 9, maxLength: 9, placeholder: '412345678' },
  { code: 'NZ', name: 'New Zealand', nameHi: 'न्यूज़ीलैंड', dialCode: '+64', flag: '🇳🇿', minLength: 8, maxLength: 10, placeholder: '211234567' },
  { code: 'SG', name: 'Singapore', nameHi: 'सिंगापुर', dialCode: '+65', flag: '🇸🇬', minLength: 8, maxLength: 8, placeholder: '81234567' },
  { code: 'MY', name: 'Malaysia', nameHi: 'मलेशिया', dialCode: '+60', flag: '🇲🇾', minLength: 9, maxLength: 10, placeholder: '123456789' },
  { code: 'DE', name: 'Germany', nameHi: 'जर्मनी', dialCode: '+49', flag: '🇩🇪', minLength: 10, maxLength: 11, placeholder: '15123456789' },
  { code: 'FR', name: 'France', nameHi: 'फ्रांस', dialCode: '+33', flag: '🇫🇷', minLength: 9, maxLength: 9, placeholder: '612345678' },
  { code: 'IT', name: 'Italy', nameHi: 'इटली', dialCode: '+39', flag: '🇮🇹', minLength: 9, maxLength: 10, placeholder: '3123456789' },
  { code: 'ZA', name: 'South Africa', nameHi: 'दक्षिण अफ्रीका', dialCode: '+27', flag: '🇿🇦', minLength: 9, maxLength: 9, placeholder: '711234567' },
  { code: 'JP', name: 'Japan', nameHi: 'जापान', dialCode: '+81', flag: '🇯🇵', minLength: 10, maxLength: 10, placeholder: '9012345678' },
];

export const DEFAULT_PHONE_COUNTRY_CODE = 'IN';

const SORTED_BY_DIAL_LENGTH = [...PHONE_COUNTRIES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length
);

export function getPhoneCountryByCode(code?: string): PhoneCountry {
  if (!code) return PHONE_COUNTRIES[0];
  return PHONE_COUNTRIES.find((c) => c.code === code) || PHONE_COUNTRIES[0];
}

/**
 * Parses a stored or pasted phone number into its country and national digits.
 * Defaults to India (+91) for legacy plain 10-digit numbers.
 */
export function parseStoredPhone(
  raw?: string,
  preferredCountryCode: string = DEFAULT_PHONE_COUNTRY_CODE
): { country: PhoneCountry; digits: string } {
  const preferred = getPhoneCountryByCode(preferredCountryCode);
  const trimmed = (raw || '').trim();
  if (!trimmed) return { country: preferred, digits: '' };

  if (trimmed.startsWith('+')) {
    const compact = '+' + trimmed.slice(1).replace(/\D/g, '');
    // Check preferred country first in case of shared dial codes like +1 (US/CA)
    if (compact.startsWith(preferred.dialCode)) {
      const rest = compact.slice(preferred.dialCode.length);
      return { country: preferred, digits: rest.slice(0, preferred.maxLength) };
    }
    const matched = SORTED_BY_DIAL_LENGTH.find((c) => compact.startsWith(c.dialCode));
    if (matched) {
      const rest = compact.slice(matched.dialCode.length);
      return { country: matched, digits: rest.slice(0, matched.maxLength) };
    }
  }

  let digits = trimmed.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    const india = getPhoneCountryByCode('IN');
    return { country: india, digits: digits.slice(2) };
  }
  if (digits.length === 11 && digits.startsWith('0') && preferred.code === 'IN') {
    digits = digits.slice(1);
  }
  return { country: preferred, digits: digits.slice(0, preferred.maxLength) };
}

/**
 * Formats a phone number for storage:
 * - India (+91): stores plain 10-digit string for full backward compatibility
 *   with existing records, General A/C grouping, and Phone Book.
 * - Other countries: stores E.164 format (+<dialCode><digits>) within 24 chars.
 */
export function formatPhoneForStorage(country: PhoneCountry, nationalDigits: string): string {
  const digits = (nationalDigits || '').replace(/\D/g, '').slice(0, country.maxLength);
  if (!digits) return '';
  if (country.code === 'IN') return digits;
  return `${country.dialCode}${digits}`;
}

/**
 * Validates national digits against the selected country's min/max digit length.
 * Returns null if empty (optional) or valid, otherwise a localized error message.
 */
export function validatePhoneNumber(
  country: PhoneCountry,
  rawDigits: string,
  lang: Language
): string | null {
  const digits = (rawDigits || '').replace(/\D/g, '');
  if (!digits) return null;

  if (digits.length < country.minLength || digits.length > country.maxLength) {
    const cname = lang === 'hi' ? country.nameHi : country.name;
    if (country.minLength === country.maxLength) {
      return lang === 'hi'
        ? `${cname} (${country.dialCode}) के लिए पूरे ${country.minLength} अंकों का नंबर दर्ज करें (${digits.length}/${country.minLength})।`
        : `Enter a valid ${country.minLength}-digit number for ${cname} (${country.dialCode}) (${digits.length}/${country.minLength}).`;
    }
    return lang === 'hi'
      ? `${cname} (${country.dialCode}) के लिए ${country.minLength}–${country.maxLength} अंकों का नंबर दर्ज करें (${digits.length})।`
      : `Enter a ${country.minLength}–${country.maxLength} digit number for ${cname} (${country.dialCode}) (${digits.length}).`;
  }
  return null;
}

/**
 * Validates a raw stored phone string using auto-detected country code.
 */
export function validateStoredPhone(
  raw: string | undefined,
  preferredCountryCode: string,
  lang: Language
): string | null {
  if (!(raw || '').trim()) return null;
  const { country, digits } = parseStoredPhone(raw, preferredCountryCode);
  return validatePhoneNumber(country, digits, lang);
}
