import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { Language } from '../types/garage';

declare global {
  interface Window {
    AndroidBridge?: {
      setSecureFlag?: (enabled: boolean) => void;
    };
    GKApp?: {
      setSecureFlag?: (enabled: boolean) => void;
    };
  }
}

interface ScreenGuardProps {
  lang: Language;
  watermarkLabel: string;
  onWarn: (msg: string) => void;
}

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
};

const notifyNativeSecureFlag = (enabled: boolean) => {
  try {
    window.AndroidBridge?.setSecureFlag?.(enabled);
  } catch {
    // Ignore bridge errors on standard browsers
  }
  try {
    window.GKApp?.setSecureFlag?.(enabled);
  } catch {
    // Ignore bridge errors on standard browsers
  }
};

/**
 * Screenshot & screen-capture protection mounted ONLY for Staff (User) accounts.
 * Admin and Super Admin accounts never mount this component.
 */
export const ScreenGuard: React.FC<ScreenGuardProps> = ({
  lang,
  watermarkLabel,
  onWarn,
}) => {
  const [shielded, setShielded] = useState(false);
  const flashTimerRef = useRef<number | null>(null);
  const lastWarnAtRef = useRef<number>(0);

  const warn = (msgHi: string, msgEn: string) => {
    const now = Date.now();
    if (now - lastWarnAtRef.current < 1500) return;
    lastWarnAtRef.current = now;
    onWarn(lang === 'hi' ? msgHi : msgEn);
  };

  const triggerBriefShield = () => {
    setShielded(true);
    if (flashTimerRef.current) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      if (!document.hidden && document.hasFocus()) {
        setShielded(false);
      }
      flashTimerRef.current = null;
    }, 1400);
  };

  useEffect(() => {
    document.body.classList.add('gk-user-protected');
    notifyNativeSecureFlag(true);

    const handleVisibility = () => {
      if (document.hidden) {
        setShielded(true);
      } else if (document.hasFocus()) {
        setShielded(false);
      }
    };

    const handleBlur = () => {
      setShielded(true);
    };

    const handleFocus = () => {
      if (!document.hidden && !flashTimerRef.current) {
        setShielded(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = (e.key || '').toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      if (key === 'printscreen') {
        e.preventDefault();
        try {
          navigator.clipboard?.writeText('').catch(() => undefined);
        } catch {
          // Ignore clipboard errors
        }
        triggerBriefShield();
        warn(
          'Staff (User) अकाउंट के लिए स्क्रीनशॉट की अनुमति नहीं है।',
          'Screenshots are not allowed for Staff (User) accounts.'
        );
        return;
      }

      if (key === 'f12') {
        e.preventDefault();
        return;
      }

      if (mod && (key === 'p' || key === 's' || key === 'u')) {
        e.preventDefault();
        warn(
          'Staff (User) अकाउंट के लिए प्रिंट या सेव करने की अनुमति नहीं है।',
          'Printing and saving screens are restricted for Staff (User) accounts.'
        );
        return;
      }

      if (mod && e.shiftKey && (key === 's' || key === 'i' || key === 'j' || key === 'c')) {
        e.preventDefault();
        triggerBriefShield();
        warn(
          'Staff (User) अकाउंट के लिए स्क्रीन कैप्चर की अनुमति नहीं है।',
          'Screen capture is restricted for Staff (User) accounts.'
        );
        return;
      }

      if (mod && (key === 'c' || key === 'x') && !isEditableTarget(e.target)) {
        e.preventDefault();
        warn(
          'Staff (User) अकाउंट के लिए डेटा कॉपी करने की अनुमति नहीं है।',
          'Copying data is restricted for Staff (User) accounts.'
        );
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (!isEditableTarget(e.target)) {
        e.preventDefault();
      }
    };

    const handleDragStart = (e: DragEvent) => {
      if (!isEditableTarget(e.target)) {
        e.preventDefault();
      }
    };

    const handleCopy = (e: ClipboardEvent) => {
      if (!isEditableTarget(e.target)) {
        e.preventDefault();
        warn(
          'Staff (User) अकाउंट के लिए डेटा कॉपी करने की अनुमति नहीं है।',
          'Copying data is restricted for Staff (User) accounts.'
        );
      }
    };

    const handleBeforePrint = () => {
      setShielded(true);
      warn(
        'Staff (User) अकाउंट के लिए स्क्रीन प्रिंट करने की अनुमति नहीं है।',
        'Printing is not allowed for Staff (User) accounts.'
      );
    };

    const handleAfterPrint = () => {
      if (!document.hidden && document.hasFocus()) {
        setShielded(false);
      }
    };

    // Block in-page screen recording API (leaves camera getUserMedia untouched for barcode scanner)
    const mediaDevices = navigator.mediaDevices as MediaDevices | undefined;
    const originalGetDisplayMedia = mediaDevices?.getDisplayMedia?.bind(mediaDevices);
    if (mediaDevices && originalGetDisplayMedia) {
      try {
        mediaDevices.getDisplayMedia = async () => {
          warn(
            'Staff (User) अकाउंट के लिए स्क्रीन रिकॉर्डिंग की अनुमति नहीं है।',
            'Screen recording is not allowed for Staff (User) accounts.'
          );
          throw new DOMException('Screen capture is disabled for Staff accounts.', 'NotAllowedError');
        };
      } catch {
        // Ignore read-only mediaDevices edge cases
      }
    }

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('dragstart', handleDragStart);
    document.addEventListener('copy', handleCopy);
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);

    return () => {
      document.body.classList.remove('gk-user-protected');
      notifyNativeSecureFlag(false);
      if (flashTimerRef.current) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
      if (mediaDevices && originalGetDisplayMedia) {
        try {
          mediaDevices.getDisplayMedia = originalGetDisplayMedia;
        } catch {
          // Ignore restore errors
        }
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('dragstart', handleDragStart);
      document.removeEventListener('copy', handleCopy);
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, [lang]);

  const watermarkCells = useMemo(() => {
    const clean = (watermarkLabel || 'GK Staff').trim().slice(0, 48);
    const today = new Date().toLocaleDateString('en-IN');
    const text = `${clean} • ${today}`;
    return Array.from({ length: 18 }, (_, i) => ({ id: i, text }));
  }, [watermarkLabel]);

  return (
    <>
      {/* Subtle repeating accountability watermark for Staff (User) accounts */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[55] pointer-events-none overflow-hidden select-none grid grid-cols-2 sm:grid-cols-3 gap-6 p-6 no-print"
      >
        {watermarkCells.map((cell) => (
          <div key={cell.id} className="flex items-center justify-center overflow-hidden">
            <span className="text-[11px] font-mono font-semibold tracking-wider text-slate-900 dark:text-slate-100 opacity-[0.065] dark:opacity-[0.08] -rotate-24 whitespace-nowrap">
              {cell.text}
            </span>
          </div>
        ))}
      </div>

      {/* Opaque privacy shield shown when app loses focus, enters background, or PrintScreen is triggered */}
      {shielded && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950 text-white flex items-center justify-center p-6 text-center select-none"
          role="alert"
        >
          <div className="max-w-xs space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-red-600/20 border border-red-500/40 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7 text-red-400" />
            </div>
            <h2 className="text-lg font-extrabold tracking-tight">
              {lang === 'hi' ? 'स्क्रीन सुरक्षित है' : 'Protected Screen'}
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              {lang === 'hi'
                ? 'सुरक्षा नीति के तहत Staff (User) अकाउंट के लिए स्क्रीनशॉट और बैकग्राउंड प्रीव्यू बंद हैं।'
                : 'Screenshots and background previews are restricted for Staff (User) accounts.'}
            </p>
          </div>
        </div>
      )}
    </>
  );
};
