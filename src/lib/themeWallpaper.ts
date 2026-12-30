export type ThemeOverlayLevel = 40 | 55 | 70 | 80 | 90;

export const CUSTOM_BG_STORAGE_KEY = 'gk_custom_theme_bg';
export const CUSTOM_OVERLAY_STORAGE_KEY = 'gk_custom_theme_overlay';

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const VALID_OVERLAYS: ThemeOverlayLevel[] = [40, 55, 70, 80, 90];

export function isValidWallpaperDataUrl(url: string): boolean {
  return typeof url === 'string' && SAFE_IMAGE_DATA_URL_RE.test(url);
}

export function loadSavedThemeWallpaper(): string {
  try {
    const raw = localStorage.getItem(CUSTOM_BG_STORAGE_KEY) || '';
    return isValidWallpaperDataUrl(raw) ? raw : '';
  } catch {
    return '';
  }
}

export function loadSavedThemeOverlay(): ThemeOverlayLevel {
  try {
    const num = Number(localStorage.getItem(CUSTOM_OVERLAY_STORAGE_KEY));
    return VALID_OVERLAYS.includes(num as ThemeOverlayLevel) ? (num as ThemeOverlayLevel) : 70;
  } catch {
    return 70;
  }
}

export function saveThemeWallpaper(dataUrl: string, overlay: ThemeOverlayLevel): { ok: boolean; error?: string } {
  try {
    if (dataUrl && isValidWallpaperDataUrl(dataUrl)) {
      localStorage.setItem(CUSTOM_BG_STORAGE_KEY, dataUrl);
    } else {
      localStorage.removeItem(CUSTOM_BG_STORAGE_KEY);
    }
    localStorage.setItem(CUSTOM_OVERLAY_STORAGE_KEY, String(overlay));
    return { ok: true };
  } catch {
    return { ok: false, error: 'Storage is full. Please choose a smaller photo.' };
  }
}

export function getOverlayClass(level: ThemeOverlayLevel): string {
  switch (level) {
    case 40:
      return 'bg-white/40 dark:bg-[#0B0F19]/40';
    case 55:
      return 'bg-white/55 dark:bg-[#0B0F19]/55';
    case 70:
      return 'bg-white/70 dark:bg-[#0B0F19]/70';
    case 80:
      return 'bg-white/80 dark:bg-[#0B0F19]/80';
    case 90:
      return 'bg-white/90 dark:bg-[#0B0F19]/90';
  }
}

export function getDataUrlSizeKB(dataUrl: string): number {
  const base64Len = dataUrl.includes(',') ? dataUrl.split(',')[1].length : dataUrl.length;
  return Math.max(1, Math.round((base64Len * 3) / 4 / 1024));
}

export async function compressGalleryWallpaper(file: File): Promise<{ dataUrl: string; sizeKB: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file from gallery.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Selected photo is too large (max 15 MB).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    const maxDim = 1280;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w > maxDim || h > maxDim) {
      if (w >= h) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas is unavailable on this browser.');
    }
    ctx.drawImage(img, 0, 0, w, h);

    // Progressive JPEG compression so it fits smoothly inside localStorage (~<= 380 KB)
    let dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    if (getDataUrlSizeKB(dataUrl) > 380) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.56);
    }
    if (getDataUrlSizeKB(dataUrl) > 480) {
      const scale = 0.75;
      const small = document.createElement('canvas');
      small.width = Math.round(w * scale);
      small.height = Math.round(h * scale);
      const sctx = small.getContext('2d');
      if (sctx) {
        sctx.drawImage(canvas, 0, 0, small.width, small.height);
        dataUrl = small.toDataURL('image/jpeg', 0.55);
      }
    }

    return { dataUrl, sizeKB: getDataUrlSizeKB(dataUrl) };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
