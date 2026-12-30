import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Keyboard, X } from 'lucide-react';
import { useBackHandler } from '../lib/backStack';
import type { Language } from '../types/garage';

interface BarcodeScannerModalProps {
  open: boolean;
  lang: Language;
  onScan: (code: string) => void;
  onClose: () => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({ open, lang, onScan, onClose }) => {
  const reactId = useId().replace(/:/g, '');
  const containerId = `gk-scanner-${reactId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [started, setStarted] = useState(false);

  useBackHandler(open, onClose);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setErrorMsg('');
    setStarted(false);

    const startScanner = async () => {
      try {
        const scanner = new Html5Qrcode(containerId);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 140 } },
          (decodedText) => {
            if (!active) return;
            const clean = decodedText.trim();
            if (clean) {
              active = false;
              scanner
                .stop()
                .catch(() => undefined)
                .finally(() => {
                  onScan(clean);
                  onClose();
                });
            }
          },
          () => {
            // ignore continuous frame decode misses
          }
        );
        if (active) setStarted(true);
      } catch (err) {
        if (!active) return;
        setErrorMsg(
          lang === 'hi'
            ? 'कैमरा चालू नहीं हो सका। कृपया अनुमति दें या नीचे बारकोड नंबर टाइप करें।'
            : 'Unable to access camera. Allow camera permission or enter barcode manually below.'
        );
      }
    };

    const timer = setTimeout(startScanner, 120);
    return () => {
      active = false;
      clearTimeout(timer);
      const sc = scannerRef.current;
      scannerRef.current = null;
      if (sc && sc.isScanning) {
        sc.stop().catch(() => undefined);
      }
    };
  }, [open, containerId, lang, onScan, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 no-print">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Camera className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'hi' ? 'बारकोड / QR स्कैनर' : 'Barcode / QR Scanner'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl overflow-hidden bg-slate-950 min-h-[220px] flex items-center justify-center relative">
            <div id={containerId} className="w-full" />
            {!started && !errorMsg && (
              <p className="absolute text-xs text-slate-300">
                {lang === 'hi' ? 'कैमरा शुरू हो रहा है...' : 'Starting camera...'}
              </p>
            )}
          </div>

          {errorMsg && (
            <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!manualCode.trim()) return;
              onScan(manualCode.trim());
              setManualCode('');
              onClose();
            }}
            className="space-y-2"
          >
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
              <Keyboard className="w-3.5 h-3.5" />
              {lang === 'hi' ? 'या बारकोड नंबर हाथ से लिखें / USB स्कैनर से स्कैन करें:' : 'Or type / scan with USB barcode reader:'}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="e.g. 8901234567890"
                autoFocus
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                className="px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                {lang === 'hi' ? 'जोड़ें' : 'Use'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
