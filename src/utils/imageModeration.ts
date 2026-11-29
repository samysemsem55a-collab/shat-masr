import { getBannedWords } from '../services/contentFilter';

export interface ImageModerationResult {
  allowed: boolean;
  reason?: string;
}

const BLOCKED_IMAGE_KEYWORDS: string[] = [
  'nsfw', 'nude', 'nudity', 'naked', 'porn', 'xxx', 'sex', 'hentai', 'erotic',
  'boobs', 'tits', 'pussy', 'dick', 'cock', 'penis', 'vagina', 'anal', 'fetish',
  'stripper', 'onlyfans', 'brazzers', 'pornhub', 'xvideos', 'xnxx', 'gore',
  'behead', 'suicide', 'selfharm',
  'اباح', 'إباح', 'سكس', 'عاري', 'عارية', 'عري', 'نيك', 'طيز', 'زب', 'كس',
  'شرموط', 'قحبة', 'جنس', 'بورن', 'مثير', 'خلع'
];

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
]);

function containsExplicitKeyword(text: string): boolean {
  const normalized = (text || '').toLowerCase();
  if (!normalized) return false;
  if (BLOCKED_IMAGE_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return true;
  }
  const dynamicBanned = getBannedWords();
  return dynamicBanned.some((w) => {
    const clean = (w || '').trim().toLowerCase();
    return clean.length >= 3 && normalized.includes(clean);
  });
}

export function isBlockedImageUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  if (!trimmed) return false;
  if (trimmed.startsWith('javascript:') || trimmed.startsWith('vbscript:') || trimmed.startsWith('data:text/html')) {
    return true;
  }
  // Safe inline data URIs for validated images/SVG stickers are permitted
  if (trimmed.startsWith('data:image/')) {
    return false;
  }
  return containsExplicitKeyword(trimmed);
}

/**
 * Deterministic client-side abusive/explicit image guard.
 * Validates MIME type, file integrity, explicit filename/bad-word markers,
 * decodable pixel dimensions, and conservative extreme skin-flood checks
 * (high threshold so normal portraits/selfies/photos are never falsely blocked).
 */
export async function validateChatImageFile(file: File): Promise<ImageModerationResult> {
  if (!file) {
    return { allowed: false, reason: 'يرجى اختيار ملف صورة صالح' };
  }
  if (!file.type || !file.type.startsWith('image/') || !ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
    return { allowed: false, reason: 'يرجى اختيار صورة صالحة (JPG / PNG / WebP / GIF)' };
  }
  if (file.size <= 0) {
    return { allowed: false, reason: 'ملف الصورة تالف أو فارغ' };
  }
  if (file.size > 15 * 1024 * 1024) {
    return { allowed: false, reason: 'حجم الصورة كبير جداً (الحد الأقصى 15 ميجابايت)' };
  }
  if (containsExplicitKeyword(file.name)) {
    return { allowed: false, reason: 'تم حظر هذه الصورة لمخالفتها سياسة المحتوى اللائق 🚫' };
  }

  // Decode and inspect image dimensions + extreme bare-skin flood ratio
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { allowed: true };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('invalid_image'));
      el.src = objectUrl;
    });

    if (img.naturalWidth < 16 || img.naturalHeight < 16) {
      return { allowed: false, reason: 'أبعاد الصورة غير صالحة أو صغيرة جداً' };
    }

    // Downscale onto tiny 64x64 canvas to check only extreme explicit exposure
    // Skipping SVG/GIF stickers
    if (file.type !== 'image/gif') {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, 64, 64);
        const { data } = ctx.getImageData(0, 0, 64, 64);
        let skinPixels = 0;
        let centerSkinPixels = 0;
        const total = 64 * 64;
        const centerTotal = 32 * 32;

        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            const idx = (y * 64 + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];
            if (a < 180) continue;

            // Standard YCbCr + RGB skin cluster check
            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
            const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
            const isSkin =
              r > 95 &&
              g > 40 &&
              b > 20 &&
              maxC - minC > 15 &&
              Math.abs(r - g) > 15 &&
              r > g &&
              r > b &&
              cr >= 134 &&
              cr <= 176 &&
              cb >= 77 &&
              cb <= 128;

            if (isSkin) {
              skinPixels++;
              if (x >= 16 && x < 48 && y >= 16 && y < 48) {
                centerSkinPixels++;
              }
            }
          }
        }

        const totalRatio = skinPixels / total;
        const centerRatio = centerSkinPixels / centerTotal;
        // High-confidence extreme explicit guard (>= 85% entire frame & >= 92% center)
        if (totalRatio >= 0.85 && centerRatio >= 0.92) {
          return {
            allowed: false,
            reason: 'تم حظر هذه الصورة لمخالفتها سياسة المحتوى اللائق 🚫',
          };
        }
      }
    }

    return { allowed: true };
  } catch {
    return { allowed: false, reason: 'تعذر قراءة الصورة — تأكد من سلامة الملف' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
