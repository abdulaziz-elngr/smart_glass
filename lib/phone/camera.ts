// ------------------------------------------------------------------
// Phone camera (getUserMedia). Used instead of the glasses when the
// user picks "Phone camera" as the image source.
// Requires HTTPS (or localhost) and the user's permission.
// ------------------------------------------------------------------
import { AppError } from '@/lib/errors';

export type CameraFacing = 'environment' | 'user';

let stream: MediaStream | null = null;
let video: HTMLVideoElement | null = null;
let currentFacing: CameraFacing = 'environment';
let endedHandler: (() => void) | null = null;

export function isPhoneCameraSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

export function getPhoneStream(): MediaStream | null {
  return stream && stream.getVideoTracks().some((t) => t.readyState === 'live') ? stream : null;
}

export function isPhoneCameraActive(): boolean {
  return getPhoneStream() !== null;
}

/** Called when the OS/browser kills the camera (app went to background, another app took it, ...). */
export function onPhoneCameraEnded(cb: (() => void) | null) {
  endedHandler = cb;
}

export function stopPhoneCamera() {
  const s = stream;
  stream = null;
  if (s) {
    s.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  }
  if (video) {
    video.pause();
    video.srcObject = null;
    video = null;
  }
}

export async function startPhoneCamera(facing: CameraFacing): Promise<MediaStream> {
  if (!isPhoneCameraSupported()) throw new AppError('PHONE_CAMERA_UNSUPPORTED');
  if (stream && facing === currentFacing && getPhoneStream()) return stream;

  stopPhoneCamera();
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e) {
    const name = e instanceof DOMException ? e.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new AppError('PHONE_CAMERA_DENIED', String(e));
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new AppError('PHONE_CAMERA_NOT_FOUND', String(e));
    throw new AppError('PHONE_CAMERA_FAILED', e instanceof Error ? `${e.name}: ${e.message}` : String(e));
  }
  currentFacing = facing;

  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.srcObject = stream;
  video = v;
  try { await v.play(); } catch { /* autoplay of a muted stream is normally allowed */ }

  stream.getVideoTracks().forEach((t) => {
    t.onended = () => {
      if (stream && !getPhoneStream()) { stopPhoneCamera(); endedHandler?.(); }
    };
  });
  return stream;
}

/** Human readable name of the active camera (e.g. "Back camera"). */
export function phoneCameraLabel(): string | null {
  const track = stream?.getVideoTracks()[0];
  return track?.label || null;
}

export function phoneCameraResolution(): string | null {
  const s = stream?.getVideoTracks()[0]?.getSettings();
  return s?.width && s?.height ? `${s.width}×${s.height}` : null;
}

/** Grabs the current frame as a JPEG blob. */
export async function capturePhoneFrame(quality = 0.85, signal?: AbortSignal): Promise<Blob> {
  const v = video;
  if (!v || !getPhoneStream()) throw new AppError('PHONE_CAMERA_FAILED', 'camera not started');

  // Wait (max ~3 s) until the first real frame is available.
  const start = Date.now();
  while ((v.readyState < 2 || !v.videoWidth) && Date.now() - start < 3000) {
    if (signal?.aborted) throw new AppError('ABORTED');
    await new Promise((r) => setTimeout(r, 50));
  }
  if (!v.videoWidth) throw new AppError('PHONE_CAMERA_FAILED', 'no video frame');
  if (signal?.aborted) throw new AppError('ABORTED');

  const canvas = document.createElement('canvas');
  canvas.width = v.videoWidth;
  canvas.height = v.videoHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new AppError('PHONE_CAMERA_FAILED', 'canvas unavailable');
  ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new AppError('PHONE_CAMERA_FAILED', 'encode failed'))), 'image/jpeg', quality),
  );
}
