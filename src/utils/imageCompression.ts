/**
 * Image Compression & Banner / Avatar Cropping Utilities
 * Fast client-side resize/compression via createImageBitmap & canvas.toBlob.
 */

export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  maxBytes?: number;
  initialQuality?: number;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('تعذر ضغط الصورة'));
      },
      'image/jpeg',
      quality
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة المضغوطة'));
    reader.readAsDataURL(blob);
  });
}

async function decodeImageSource(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close?: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        close: () => {
          try { bitmap.close(); } catch {}
        },
      };
    } catch {}
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذر قراءة الصورة المختارة'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      close: () => {
        try { URL.revokeObjectURL(objectUrl); } catch {}
      },
    };
  } catch (err) {
    try { URL.revokeObjectURL(objectUrl); } catch {}
    throw err;
  }
}

export async function compressImageFileToBlob(
  file: File,
  options: CompressImageOptions = {}
): Promise<{ blob: Blob; dataUrl: string }> {
  const maxWidth = options.maxWidth ?? 900;
  const maxHeight = options.maxHeight ?? 900;
  const maxBytes = options.maxBytes ?? 240 * 1024;
  let quality = options.initialQuality ?? 0.78;

  const decoded = await decodeImageSource(file);
  try {
    const scale = Math.min(1, maxWidth / Math.max(1, decoded.width), maxHeight / Math.max(1, decoded.height));
    let targetW = Math.max(1, Math.round(decoded.width * scale));
    let targetH = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const dataUrl = await blobToDataUrl(file);
      return { blob: file, dataUrl };
    }

    ctx.drawImage = ctx.drawImage.bind(ctx);
    decoded.draw(ctx, canvas.width, canvas.height);

    let blob = await canvasToJpegBlob(canvas, quality);
    let attempts = 0;
    while (blob.size > maxBytes && attempts < 5) {
      attempts += 1;
      if (quality > 0.48) {
        quality = Math.max(0.42, quality - 0.14);
      } else {
        targetW = Math.max(320, Math.round(canvas.width * 0.76));
        targetH = Math.max(220, Math.round(canvas.height * 0.76));
        canvas.width = targetW;
        canvas.height = targetH;
        const resizedCtx = canvas.getContext('2d');
        if (resizedCtx) {
          decoded.draw(resizedCtx, canvas.width, canvas.height);
        }
      }
      blob = await canvasToJpegBlob(canvas, quality);
    }

    const dataUrl = await blobToDataUrl(blob);
    return { blob, dataUrl };
  } finally {
    decoded.close?.();
  }
}

export async function compressImageFile(
  file: File,
  options: CompressImageOptions = {}
): Promise<string> {
  const { dataUrl } = await compressImageFileToBlob(file, options);
  return dataUrl;
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return await res.blob();
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.ceil((base64.length * 3) / 4);
}

/**
 * Crops an image inside a rectangular banner frame (16:5 ratio, e.g., 960x300)
 * using zoom (1..2.5) and focal offset percentages (-50..50).
 */
export async function cropBannerToDataUrl(
  imageSrc: string,
  zoom: number = 1,
  offsetXPercent: number = 0,
  offsetYPercent: number = 0,
  targetWidth: number = 960,
  targetHeight: number = 300
): Promise<{ dataUrl: string; blob: Blob }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('تعذر تحميل صورة البانر'));
    el.src = imageSrc;
  });

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const blob = await dataUrlToBlob(imageSrc);
    return { dataUrl: imageSrc, blob };
  }

  const targetRatio = targetWidth / targetHeight;
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  const imgRatio = imgW / imgH;

  let baseDrawW: number;
  let baseDrawH: number;
  if (imgRatio > targetRatio) {
    baseDrawH = targetHeight;
    baseDrawW = targetHeight * imgRatio;
  } else {
    baseDrawW = targetWidth;
    baseDrawH = targetWidth / imgRatio;
  }

  const safeZoom = Math.max(1, Math.min(3, zoom));
  const drawW = baseDrawW * safeZoom;
  const drawH = baseDrawH * safeZoom;

  const maxOverflowX = Math.max(0, (drawW - targetWidth) / 2);
  const maxOverflowY = Math.max(0, (drawH - targetHeight) / 2);

  const shiftX = (offsetXPercent / 50) * maxOverflowX;
  const shiftY = (offsetYPercent / 50) * maxOverflowY;

  const drawX = (targetWidth - drawW) / 2 + shiftX;
  const drawY = (targetHeight - drawH) / 2 + shiftY;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, drawX, drawY, drawW, drawH);

  let quality = 0.84;
  let blob = await canvasToJpegBlob(canvas, quality);
  while (blob.size > 200 * 1024 && quality > 0.48) {
    quality -= 0.1;
    blob = await canvasToJpegBlob(canvas, quality);
  }
  const dataUrl = await blobToDataUrl(blob);
  return { dataUrl, blob };
}

/**
 * Crops an avatar into a crisp square portrait (512x512) with zoom (1..3) and pan (-50..50).
 */
export async function cropAvatarToDataUrl(
  imageSrc: string,
  zoom: number = 1,
  offsetXPercent: number = 0,
  offsetYPercent: number = 0,
  size: number = 512
): Promise<{ dataUrl: string; blob: Blob }> {
  return cropBannerToDataUrl(imageSrc, zoom, offsetXPercent, offsetYPercent, size, size);
}
