import React from 'react';
import { ExternalLink, Mail, MessageCircle, Phone, User, X } from 'lucide-react';
import { DEFAULT_PLATFORM_CONFIG } from '../lib/billingStore';
import type { Language, PlatformConfig } from '../types/garage';

const EMBLEM_IMG = '/pwa-192x192.png';

interface ContactUsViewProps {
  lang: Language;
  platformConfig?: PlatformConfig;
  onClose?: () => void;
}

function toWaDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function formatDisplayPhone(raw: string): string {
  const clean = raw.trim();
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 10 && !clean.startsWith('+')) return `+91 ${digits}`;
  return clean;
}

export const ContactUsView: React.FC<ContactUsViewProps> = ({ lang, platformConfig, onClose }) => {
  const cfg = platformConfig || DEFAULT_PLATFORM_CONFIG;
  const supportName = (cfg.supportName || 'GK Auto Ledger Support').trim();
  const supportEmail = (cfg.supportEmail || '').trim();
  const supportPhone = (cfg.supportPhone || '').trim();
  const supportWhatsapp = (cfg.supportWhatsapp || supportPhone || '').trim();
  const waDigits = toWaDigits(supportWhatsapp);

  const waText = encodeURIComponent(
    lang === 'hi'
      ? `नमस्ते ${supportName}, मुझे GK Auto Ledger ऐप के बारे में सहायता चाहिए।`
      : `Hello ${supportName}, I need help with the GK Auto Ledger app.`
  );

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-[#0B1221] to-slate-900 px-5 sm:px-6 py-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <img
              src={EMBLEM_IMG}
              alt="GK Auto Ledger logo"
              className="w-14 h-14 rounded-2xl object-contain shrink-0 bg-white/5"
            />
            <div className="min-w-0 text-white">
              <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight leading-snug">
                {lang === 'hi' ? 'संपर्क और सहायता' : 'Contact & Support'}
              </h2>
              <p className="text-xs text-blue-100/90 mt-0.5 leading-relaxed">
                {lang === 'hi'
                  ? 'GK Auto Ledger से जुड़ी किसी भी सहायता के लिए नीचे दिए माध्यमों से जुड़ें।'
                  : 'Reach our support team via email, phone call, or WhatsApp.'}
              </p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'hi' ? 'बंद करें' : 'Close'}
              title={lang === 'hi' ? 'बंद करें' : 'Close'}
              className="self-start inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 cursor-pointer shrink-0 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {/* Support Contact Header */}
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 px-4 py-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {lang === 'hi' ? 'सहायता प्रतिनिधि' : 'Support Desk'}
              </div>
              <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {supportName}
              </div>
            </div>
          </div>

          {/* Email Address Card */}
          {supportEmail && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {lang === 'hi' ? 'ईमेल पता' : 'Email Address'}
              </div>
              <a
                href={`mailto:${supportEmail}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100/80 dark:hover:bg-blue-950/70 p-4 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-bold font-mono text-blue-800 dark:text-blue-300 break-all">
                      {supportEmail}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      {lang === 'hi' ? 'ईमेल भेजने के लिए टैप करें' : 'Tap to open email app'}
                    </div>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              </a>
            </div>
          )}

          {/* Call & WhatsApp Cards */}
          {(supportPhone || waDigits) && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {lang === 'hi' ? 'फ़ोन एवं WhatsApp सहायता' : 'Phone & WhatsApp Support'}
              </div>
              <div className={`grid gap-3 ${supportPhone && waDigits ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                {supportPhone && (
                  <a
                    href={`tel:${supportPhone.replace(/\s+/g, '')}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] hover:border-blue-400 dark:hover:border-blue-600 p-4 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <Phone className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {lang === 'hi' ? 'कॉल करें' : 'Call Support'}
                        </div>
                        <div className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-400 tabular-nums mt-0.5 truncate">
                          {formatDisplayPhone(supportPhone)}
                        </div>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                  </a>
                )}

                {waDigits && (
                  <a
                    href={`https://wa.me/${waDigits}?text=${waText}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 hover:border-emerald-400 dark:hover:border-emerald-600 p-4 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <MessageCircle className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-emerald-950 dark:text-emerald-200">
                          WhatsApp
                        </div>
                        <div className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5 truncate">
                          {formatDisplayPhone(supportWhatsapp)}
                        </div>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
