import type { AIMode, AppSettings } from '@/types';

export interface ImageProfile {
  maxWidth: number;
  maxHeight: number;
  quality: number;
  maxSizeBytes: number;
}

export interface ProcessedImage {
  base64: string;
  width: number;
  height: number;
  sizeBytes: number;
}

/** Text and banknotes need more pixels; hazards and scenes can be smaller and faster. */
export function getImageProfile(mode: AIMode, s: AppSettings['image']): ImageProfile {
  if (mode === 'ocr' || mode === 'currency') {
    return {
      maxWidth: Math.max(s.maxWidth, 1024),
      maxHeight: Math.max(s.maxHeight, 768),
      quality: Math.max(s.quality, 0.85),
      maxSizeBytes: Math.max(s.maxSizeBytes, 1_800_000),
    };
  }
  return { maxWidth: 640, maxHeight: 480, quality: Math.min(s.quality, 0.75), maxSizeBytes: s.maxSizeBytes };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(new Error('read failed'));
    r.readAsDataURL(blob);
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', quality),
  );
}

export async function processImage(blob: Blob, profile: ImageProfile): Promise<ProcessedImage> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, profile.maxWidth / bitmap.width, profile.maxHeight / bitmap.height);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  let quality = profile.quality;
  let out = await canvasToBlob(canvas, quality);
  while (out.size > profile.maxSizeBytes && quality > 0.4) {
    quality -= 0.1;
    out = await canvasToBlob(canvas, quality);
  }
  return { base64: await blobToBase64(out), width, height, sizeBytes: out.size };
}
