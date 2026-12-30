import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  Globe,
  ImagePlus,
  Loader2,
  Moon,
  Palette,
  Sun,
  Trash2,
} from 'lucide-react';
import type { Language, ThemeMode } from '../../types/garage';
import { getStrings } from '../../lib/i18n';
import {
  compressGalleryWallpaper,
  getDataUrlSizeKB,
  getOverlayClass,
  type ThemeOverlayLevel,
} from '../../lib/themeWallpaper';
import { PWAInstallButton, usePWAInstall } from '../PWAInstallButton';
import { SettingsCard, SettingsSubHeader, StatusBadge } from './SettingsPrimitives';

const OVERLAY_LEVELS: ThemeOverlayLevel[] = [40, 55, 70, 80, 90];

interface GeneralSettingsPageProps {
  lang: Language;
  theme: ThemeMode;
  themeWallpaper: string;
  themeOverlay: ThemeOverlayLevel;
  onSaveAppSettings: (settings: {
    lang: Language;
    theme: ThemeMode;
    wallpaper: string;
    overlay: ThemeOverlayLevel;
  }) => Promise<{ ok: boolean; error?: string }>;
  onToast: (msg: string) => void;
  onBack: () => void;
}

export const GeneralSettingsPage: React.FC<GeneralSettingsPageProps> = ({
  lang,
  theme,
  themeWallpaper,
  themeOverlay,
  onSaveAppSettings,
  onToast,
  onBack,
}) => {
  const t = getStrings(lang);
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();

  const [draftLang, setDraftLang] = useState<Language>(lang);
  const [draftTheme, setDraftTheme] = useState<ThemeMode>(theme);
  const [draftWallpaper, setDraftWallpaper] = useState<string>(themeWallpaper);
  const [draftOverlay, setDraftOverlay] = useState<ThemeOverlayLevel>(themeOverlay);
  const [wallpaperSizeKB, setWallpaperSizeKB] = useState<number>(() =>
    themeWallpaper ? getDataUrlSizeKB(themeWallpaper) : 0
  );
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftLang(lang);
  }, [lang]);

  useEffect(() => {
    setDraftTheme(theme);
  }, [theme]);

  useEffect(() => {
    setDraftWallpaper(themeWallpaper);
    setWallpaperSizeKB(themeWallpaper ? getDataUrlSizeKB(themeWallpaper) : 0);
  }, [themeWallpaper]);

  useEffect(() => {
    setDraftOverlay(themeOverlay);
  }, [themeOverlay]);

  const hasChanges =
    draftLang !== lang ||
    draftTheme !== theme ||
    draftWallpaper !== themeWallpaper ||
    draftOverlay !== themeOverlay;

  const handlePickWallpaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessingPhoto(true);
    setStatus(null);
    try {
      const { dataUrl, sizeKB } = await compressGalleryWallpaper(file);
      setDraftWallpaper(dataUrl);
      setWallpaperSizeKB(sizeKB);
      onToast(
        lang === 'hi'
          ? `फोटो तैयार (${sizeKB} KB)। लागू करने के लिए "ऐप सेटिंग्स सेव करें" दबाएं।`
          : `Photo ready (${sizeKB} KB). Tap "Save App Settings" to apply.`
      );
    } catch (err) {
      const msg = (err as Error).message;
      setStatus({ type: 'error', msg });
      onToast(msg);
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSave = async () => {
    setStatus(null);
    setSaving(true);
    try {
      const res = await onSaveAppSettings({
        lang: draftLang,
        theme: draftTheme,
        wallpaper: draftWallpaper,
        overlay: draftOverlay,
      });
      if (!res.ok) {
        const msg = res.error || (lang === 'hi' ? 'सेटिंग्स सेव नहीं हो सकीं।' : 'Could not save app settings.');
        setStatus({ type: 'error', msg });
        onToast(msg);
        return;
      }
      const okMsg = getStrings(draftLang).settings.appSettingsSaved;
      setStatus({ type: 'success', msg: okMsg });
      onToast(okMsg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      <SettingsSubHeader
        title={t.settingsHub.categories.general.title}
        subtitle={t.settingsHub.categories.general.desc}
        backLabel={t.settingsHub.backToSettings}
        onBack={onBack}
        hideBackOnDesktop
      />

      <SettingsCard
        icon={Palette}
        title={t.settings.appSettingsTitle}
        description={t.settingsHub.categories.general.desc}
        badge={
          hasChanges ? (
            <StatusBadge tone="amber">{t.settingsHub.badges.unsaved}</StatusBadge>
          ) : (
            <StatusBadge tone="green">{t.settingsHub.badges.saved}</StatusBadge>
          )
        }
      >
        {/* Language Selector */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.settings.language}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {t.settingsHub.general.languageDesc}
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setDraftLang('hi')}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  draftLang === 'hi'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" /> हिंदी
              </button>
              <button
                type="button"
                onClick={() => setDraftLang('en')}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  draftLang === 'en'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" /> English
              </button>
            </div>
          </div>
        </div>

        {/* Light / Dark Theme Mode */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.settings.theme}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {t.settingsHub.general.themeDesc}
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setDraftTheme('light')}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  draftTheme === 'light'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-3.5 h-3.5" /> {t.settings.light}
              </button>
              <button
                type="button"
                onClick={() => setDraftTheme('dark')}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  draftTheme === 'dark'
                    ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-3.5 h-3.5" /> {t.settings.dark}
              </button>
            </div>
          </div>
        </div>

        {/* Custom Gallery Wallpaper */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <ImagePlus className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              {t.settings.customThemeTitle}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {t.settingsHub.general.wallpaperDesc}
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handlePickWallpaper}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={processingPhoto}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold cursor-pointer"
            >
              <ImagePlus className="w-4 h-4" />
              {processingPhoto
                ? t.common.loading
                : draftWallpaper
                ? t.settings.changeGalleryPhoto
                : t.settings.chooseGalleryPhoto}
            </button>
            {draftWallpaper && (
              <button
                type="button"
                onClick={() => {
                  setDraftWallpaper('');
                  setWallpaperSizeKB(0);
                }}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t.settings.removeGalleryPhoto}
              </button>
            )}
          </div>

          {draftWallpaper && (
            <div className="space-y-3">
              <div
                className={`relative h-36 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 ${
                  draftTheme === 'dark' ? 'dark' : ''
                }`}
              >
                <img
                  src={draftWallpaper}
                  alt="Custom wallpaper preview"
                  className="w-full h-full object-cover"
                />
                <div
                  className={`absolute inset-0 ${getOverlayClass(
                    draftOverlay
                  )} flex items-center justify-center p-3`}
                >
                  <div className="rounded-lg bg-white/85 dark:bg-[#131A26]/85 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    GK Auto Ledger · {wallpaperSizeKB} KB
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.settings.overlayStrength}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.settingsHub.general.overlayDesc}
                </p>
                <div className="grid grid-cols-5 gap-1.5 pt-1">
                  {OVERLAY_LEVELS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDraftOverlay(lvl)}
                      className={`min-h-[42px] rounded-xl border text-xs font-mono font-semibold cursor-pointer transition-colors ${
                        draftOverlay === lvl
                          ? 'border-blue-700 bg-blue-700 text-white'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {lvl}%
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </SettingsCard>

      {/* Explicit Save Card */}
      <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-900/60 p-4 sm:p-5 space-y-3">
        {status && (
          <div
            className={`rounded-xl border px-3 py-2.5 text-xs font-medium flex items-center gap-2 ${
              status.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.settings.saveAppSettings}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {hasChanges ? t.settings.unsavedChanges : t.settingsHub.general.saveCardDesc}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 min-h-[46px] rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-bold cursor-pointer shadow-sm whitespace-nowrap shrink-0"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {saving ? t.common.loading : t.settings.saveAppSettings}
          </button>
        </div>
      </div>

      {/* PWA Install Card (hidden automatically if already installed) */}
      {!isInstalled && (isInstallable || isIOS) && (
        <SettingsCard
          icon={Download}
          iconTone="emerald"
          title={t.settings.installApp}
          description={t.settingsHub.general.installDesc}
        >
          <PWAInstallButton lang={lang} fullWidth />
        </SettingsCard>
      )}
    </div>
  );
};
