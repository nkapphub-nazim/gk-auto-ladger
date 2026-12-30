import React from 'react';
import type { Language } from '../types/garage';

export const RequiredMark: React.FC = () => (
  <span className="text-red-600 dark:text-red-400 font-bold ml-0.5" aria-hidden="true">
    *
  </span>
);

export const OptionalTag: React.FC<{ lang: Language }> = ({ lang }) => (
  <span className="text-[10px] font-normal text-slate-400 dark:text-slate-500 ml-1">
    {lang === 'hi' ? '(वैकल्पिक)' : '(Optional)'}
  </span>
);

export const FormLegend: React.FC<{ lang: Language; className?: string }> = ({ lang, className = '' }) => (
  <p className={`text-[11px] font-medium text-slate-500 dark:text-slate-400 ${className}`}>
    <span className="text-red-600 dark:text-red-400 font-bold">*</span>{' '}
    {lang === 'hi' ? 'अनिवार्य फ़ील्ड (भरना ज़रूरी है)' : 'Mandatory field'}
  </p>
);

export function scrollToFormField(fieldName: string): void {
  if (typeof document === 'undefined') return;
  const wrapper = document.querySelector<HTMLElement>(`[data-field="${fieldName}"]`);
  if (!wrapper) return;
  wrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const focusable = wrapper.querySelector<HTMLElement>('input, select, textarea');
  if (focusable) {
    window.setTimeout(() => {
      try {
        focusable.focus({ preventScroll: true });
      } catch {
        focusable.focus();
      }
    }, 180);
  }
}

export function last10Digits(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function stripOptionalSuffix(label: string): string {
  return label
    .replace(/\s*\(\s*(?:optional|वैकल्पिक)\s*\)\s*/gi, '')
    .trim();
}
