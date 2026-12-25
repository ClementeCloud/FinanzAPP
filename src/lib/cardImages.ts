/**
 * Client-side bank card image compressor (aspect ratio 1.586:1, max 640px wide, quality 0.8)
 * and lightweight localStorage persistence keyed by card ID so uploaded official card artwork
 * never bloats storage or Firestore document limits.
 */

const CARD_IMAGES_KEY = 'money_card_images_v1';
const TARGET_WIDTH = 640;
const TARGET_HEIGHT = Math.round(TARGET_WIDTH / 1.586); // 404px (ISO/IEC 7810 ID-1)

export function loadAllCardImages(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CARD_IMAGES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.startsWith('data:image/')) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function loadCardImage(cardId?: string): string | null {
  if (!cardId) return null;
  const all = loadAllCardImages();
  return all[cardId] ?? null;
}

export function saveCardImage(cardId: string, dataUrl: string): boolean {
  if (typeof window === 'undefined' || !cardId) return false;
  try {
    const all = loadAllCardImages();
    all[cardId] = dataUrl;
    localStorage.setItem(CARD_IMAGES_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export function removeCardImage(cardId: string): void {
  if (typeof window === 'undefined' || !cardId) return;
  try {
    const all = loadAllCardImages();
    if (cardId in all) {
      delete all[cardId];
      localStorage.setItem(CARD_IMAGES_KEY, JSON.stringify(all));
    }
  } catch {
    // ignore
  }
}

/**
 * Crops the uploaded image centered to exact bank card ratio (1.586:1) and compresses
 * it to max 640px width at 0.8 quality (WebP with JPEG fallback).
 */
export async function compressCardImageFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo decodificar la imagen seleccionada.'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('La imagen seleccionada está vacía.');
    }

    const targetRatio = TARGET_WIDTH / TARGET_HEIGHT;
    const srcRatio = srcW / srcH;

    let cropW = srcW;
    let cropH = srcH;
    let offsetX = 0;
    let offsetY = 0;

    if (srcRatio > targetRatio) {
      cropW = srcH * targetRatio;
      offsetX = (srcW - cropW) / 2;
    } else {
      cropH = srcW / targetRatio;
      offsetY = (srcH - cropH) / 2;
    }

    const outW = Math.min(TARGET_WIDTH, Math.round(cropW));
    const outH = Math.round(outW / 1.586);

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el compresor de imágenes.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, offsetX, offsetY, cropW, cropH, 0, 0, outW, outH);

    // Prefer WebP for crisp small payloads, fall back to JPEG 0.8 if unsupported
    const webp = canvas.toDataURL('image/webp', 0.8);
    if (webp.startsWith('data:image/webp')) {
      return webp;
    }
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
