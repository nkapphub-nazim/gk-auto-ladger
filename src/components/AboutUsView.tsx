import React from 'react';
import { BarChart3, CarFront, FileText, ShieldCheck, WalletCards, Wrench, X } from 'lucide-react';
import type { Language } from '../types/garage';

const EMBLEM_IMG = '/pwa-192x192.png';

interface AboutUsViewProps {
  lang: Language;
  onClose?: () => void;
}

export const AboutUsView: React.FC<AboutUsViewProps> = ({ lang, onClose }) => {
  const features = [
    { icon: CarFront, hi: 'Vehicle Entry & Records', en: 'Vehicle Entry & Records' },
    { icon: Wrench, hi: 'Parts & Labour Management', en: 'Parts & Labour Management' },
    { icon: FileText, hi: 'Billing (Normal & GST)', en: 'Billing (Normal & GST)' },
    { icon: WalletCards, hi: 'पेमेंट कलेक्शन और बकाया भुगतान', en: 'Payment Collection & Dues Payment' },
    { icon: BarChart3, hi: 'Reports & Export', en: 'Reports & Export' },
    { icon: ShieldCheck, hi: 'Secure Cloud Backup', en: 'Secure Cloud Backup' },
  ];

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="bg-blue-700 px-5 sm:px-6 py-6 sm:py-7 flex items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left min-w-0 flex-1">
            <img
              src={EMBLEM_IMG}
              alt="GK Auto Ledger logo"
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl object-cover border-2 border-white/30 shadow-md shrink-0"
            />
            <div className="min-w-0 text-white">
              <h2 className="text-2xl font-extrabold tracking-tight">About GK Auto Ledger</h2>
              <p className="text-xs sm:text-sm text-blue-100 mt-1">
                {lang === 'hi'
                  ? 'आधुनिक ऑटोमोबाइल सर्विस और रिपेयर मैनेजमेंट सिस्टम'
                  : 'Modern Automobile Service & Repair Management System'}
              </p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'hi' ? 'बंद करें' : 'Close'}
              title={lang === 'hi' ? 'बंद करें' : 'Close'}
              className="self-start inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 cursor-pointer shrink-0 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-5 sm:p-6 space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          {lang === 'hi' ? (
            <>
              <p>
                GK Auto Ledger एक आधुनिक ऑटोमोबाइल सर्विस और रिपेयर मैनेजमेंट सिस्टम है, जिसे Garage के दैनिक कार्यों को आसान और व्यवस्थित बनाने के लिए तैयार किया गया है।
              </p>
              <p>
                यहां Vehicle Entry, Customer Records, Parts &amp; Labour Management, Billing, Payment Collection, बकाया भुगतान और Reports जैसी सुविधाएं एक ही जगह उपलब्ध हैं।
              </p>
              <p>
                हमारा उद्देश्य Garage के काम को आसान, पारदर्शी और व्यवस्थित बनाना है, ताकि हर Vehicle और Customer का रिकॉर्ड सुरक्षित रहे और Garage Management में समय की बचत हो।
              </p>
            </>
          ) : (
            <>
              <p>
                GK Auto Ledger is a modern automobile service and repair management system designed to make daily garage operations simple and well-organized.
              </p>
              <p>
                Vehicle Entry, Customer Records, Parts &amp; Labour Management, Billing, Payment Collection, Dues Payment, and Reports are all available in one unified place.
              </p>
              <p>
                Our goal is to keep garage operations effortless, transparent, and structured so every vehicle and customer record stays safe while saving valuable management time.
              </p>
            </>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3.5">
          {lang === 'hi' ? 'मुख्य सुविधाएं' : 'Key Capabilities'}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {features.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.en}
                className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F19] p-3"
              >
                <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {lang === 'hi' ? item.hi : item.en}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
