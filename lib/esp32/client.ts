import type { ESP32Config, ESP32DeviceInfo } from '@/types';
import { AppError } from '@/lib/errors';
import { sleep } from '@/lib/utils';

// ------------------------------------------------------------------
// Bluetooth LE transport (Web Bluetooth) between the PWA and the ESP32-CAM.
//
// GATT layout (must match the firmware):
//   Service  SERVICE_UUID
//     CMD  (write)   : [ 'C', id ]                -> "capture a frame, tag it with id"
//     DATA (notify)  : header  [0xA5, 0x5A, id, len(uint32 LE)]   (len 0 = capture failed)
//                      then raw JPEG bytes split in MTU-sized chunks
//     INFO (read)    : JSON string with device information
// ------------------------------------------------------------------
export const SERVICE_UUID = '5a7c0001-9d2e-4b6f-a1c3-2f8e6d4b7a10';
export const CMD_UUID = '5a7c0002-9d2e-4b6f-a1c3-2f8e6d4b7a10';
export const DATA_UUID = '5a7c0003-9d2e-4b6f-a1c3-2f8e6d4b7a10';
export const INFO_UUID = '5a7c0004-9d2e-4b6f-a1c3-2f8e6d4b7a10';

const CMD_CAPTURE = 0x43; // 'C'
const MAGIC_0 = 0xa5;
const MAGIC_1 = 0x5a;
const HEADER_LEN = 7;
const MAX_FRAME_BYTES = 400_000; // sanity limit

// ------------------------------------------------------------------
// Support / error mapping
// ------------------------------------------------------------------
export function isBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.bluetooth;
}

function mapBluetoothError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const name = e instanceof Error ? e.name : '';
  const raw = e instanceof Error ? e.message : String(e);
  const msg = name ? `${name}: ${raw}` : raw;
  if (name === 'NotFoundError') {
    // Chooser dismissed by the user vs. no adapter / Bluetooth turned off.
    if (/cancel/i.test(raw)) return new AppError('CANCELLED', msg);
    if (/adapter|not available|powered/i.test(raw)) return new AppError('BLUETOOTH_OFF', msg);
    return new AppError('CAMERA_UNREACHABLE', msg);
  }
  if (name === 'NotAllowedError' || name === 'SecurityError') return new AppError('PERMISSION_DENIED', msg);
  if (name === 'NetworkError') return new AppError('CAMERA_UNREACHABLE', msg);
  if (name === 'NotSupportedError') return new AppError('CAMERA_UNREACHABLE', msg); // e.g. "GATT Error: Not supported"
  if (name === 'AbortError') return new AppError('ABORTED', msg);
  return new AppError('CAMERA_UNREACHABLE', msg);
}

function withTimeout<T>(p: Promise<T>, ms: number, onTimeout?: () => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => { onTimeout?.(); reject(new AppError('CAMERA_TIMEOUT')); }, ms);
    p.then(
      (v) => { clearTimeout(t); resolve(v); },
      (err) => { clearTimeout(t); reject(err); },
    );
  });
}

// ------------------------------------------------------------------
// Session (one glasses connection at a time)
// ------------------------------------------------------------------
interface Pending {
  id: number;
  expected: number | null;
  got: number;
  chunks: Uint8Array[];
  resolve: (b: Blob) => void;
  reject: (e: AppError) => void;
}

interface Session {
  device: BluetoothDevice;
  cmd: BluetoothRemoteGATTCharacteristic;
  data: BluetoothRemoteGATTCharacteristic;
  info: BluetoothRemoteGATTCharacteristic;
}

let session: Session | null = null;
let pending: Pending | null = null;
let seq = 0;
let disconnectCb: ((device: BluetoothDevice) => void) | null = null;

export function onDeviceDisconnected(cb: ((device: BluetoothDevice) => void) | null) {
  disconnectCb = cb;
}

export function isSessionConnected(): boolean {
  return !!session && !!session.device.gatt?.connected;
}

export function currentDeviceName(): string | null {
  return session?.device.name ?? null;
}

function failPending(err: AppError) {
  const p = pending;
  pending = null;
  p?.reject(err);
}

function handleNotification(ev: Event) {
  const p = pending;
  if (!p) return; // stale data from an abandoned transfer
  const ch = ev.target as BluetoothRemoteGATTCharacteristic;
  const dv = ch.value;
  if (!dv) return;
  const bytes = new Uint8Array(dv.buffer.slice(dv.byteOffset, dv.byteOffset + dv.byteLength));

  if (p.expected === null) {
    // Waiting for the header of OUR frame. Anything else is leftover from an earlier timed-out frame.
    if (bytes.length !== HEADER_LEN || bytes[0] !== MAGIC_0 || bytes[1] !== MAGIC_1 || bytes[2] !== p.id) return;
    const len = bytes[3] | (bytes[4] << 8) | (bytes[5] << 16) | (bytes[6] * 2 ** 24);
    if (len <= 0) { pending = null; p.reject(new AppError('CAMERA_BAD_RESPONSE', 'Camera capture failed')); return; }
    if (len > MAX_FRAME_BYTES) { pending = null; p.reject(new AppError('CAMERA_BAD_RESPONSE', 'Frame too large')); return; }
    p.expected = len;
    return;
  }

  p.chunks.push(bytes);
  p.got += bytes.length;
  if (p.got < p.expected) return;

  pending = null;
  const all = new Uint8Array(p.got);
  let off = 0;
  for (const c of p.chunks) { all.set(c, off); off += c.length; }
  const jpeg = all.subarray(0, p.expected);
  // Valid JPEG: starts with FFD8 and ends with FFD9.
  if (jpeg.length < 500 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[jpeg.length - 2] !== 0xff || jpeg[jpeg.length - 1] !== 0xd9) {
    p.reject(new AppError('CAMERA_BAD_RESPONSE', 'Corrupted frame'));
    return;
  }
  p.resolve(new Blob([jpeg], { type: 'image/jpeg' }));
}

// ------------------------------------------------------------------
// Pairing / connecting
// ------------------------------------------------------------------
/** Opens the system Bluetooth chooser. MUST be called from a user gesture (button tap). */
export async function pickDevice(deviceName: string): Promise<BluetoothDevice> {
  if (!isBluetoothSupported()) throw new AppError('BLUETOOTH_UNSUPPORTED');
  try {
    const filters: BluetoothRequestDeviceFilter[] = [{ services: [SERVICE_UUID] }];
    if (deviceName.trim()) filters.push({ namePrefix: deviceName.trim() });
    return await navigator.bluetooth!.requestDevice({ filters, optionalServices: [SERVICE_UUID] });
  } catch (e) {
    throw mapBluetoothError(e);
  }
}

/** Devices the user already allowed for this site (Chrome 85+). Empty when unsupported. */
export async function getKnownDevices(): Promise<BluetoothDevice[]> {
  try {
    return (await navigator.bluetooth?.getDevices?.()) ?? [];
  } catch {
    return [];
  }
}

export async function connectDevice(device: BluetoothDevice, timeoutMs = 15000): Promise<ESP32DeviceInfo & { latencyMs: number }> {
  if (!device.gatt) throw new AppError('BLUETOOTH_UNSUPPORTED');
  closeSession(session?.device !== device);
  let stage = 'connect';
  try {
    const server = await withTimeout(device.gatt.connect(), timeoutMs, () => device.gatt?.disconnect());
    stage = 'service';
    const service = await server.getPrimaryService(SERVICE_UUID);
    stage = 'characteristics';
    const [cmd, data, info] = await Promise.all([
      service.getCharacteristic(CMD_UUID),
      service.getCharacteristic(DATA_UUID),
      service.getCharacteristic(INFO_UUID),
    ]);
    data.addEventListener('characteristicvaluechanged', handleNotification);
    stage = 'notifications';
    await data.startNotifications();

    device.removeEventListener('gattserverdisconnected', handleDisconnect);
    device.addEventListener('gattserverdisconnected', handleDisconnect);
    session = { device, cmd, data, info };

    stage = 'info';
    const started = performance.now();
    const parsed = await readInfo();
    return { ...parsed, latencyMs: Math.round(performance.now() - started) };
  } catch (e) {
    try { device.gatt.disconnect(); } catch { /* ignore */ }
    session = null;
    const err = mapBluetoothError(e);
    throw new AppError(err.code, `[${stage}] ${err.message}`);
  }
}

function handleDisconnect(ev: Event) {
  const device = ev.target as BluetoothDevice;
  if (session?.device === device) session = null;
  failPending(new AppError('CAMERA_UNREACHABLE', 'Bluetooth disconnected'));
  disconnectCb?.(device);
}

/** Drops the link. A user-initiated close does not fire the disconnect callback. */
export function closeSession(disconnect = true) {
  const s = session;
  session = null;
  failPending(new AppError('ABORTED'));
  if (s) {
    s.data.removeEventListener('characteristicvaluechanged', handleNotification);
    if (disconnect) {
      s.device.removeEventListener('gattserverdisconnected', handleDisconnect);
      try { s.device.gatt?.disconnect(); } catch { /* ignore */ }
    }
  }
}

// ------------------------------------------------------------------
// Device info
// ------------------------------------------------------------------
export async function readInfo(): Promise<ESP32DeviceInfo> {
  if (!session) throw new AppError('CAMERA_UNREACHABLE');
  try {
    const dv = await session.info.readValue();
    const text = new TextDecoder().decode(dv);
    const data: unknown = JSON.parse(text);
    return data && typeof data === 'object' ? (data as ESP32DeviceInfo) : {};
  } catch (e) {
    if (e instanceof SyntaxError) return {}; // firmware without JSON info is still usable
    throw mapBluetoothError(e);
  }
}

// ------------------------------------------------------------------
// Frame capture
// ------------------------------------------------------------------
async function captureOnce(timeoutMs: number, outer?: AbortSignal): Promise<Blob> {
  if (outer?.aborted) throw new AppError('ABORTED');
  if (!session || !session.device.gatt?.connected) throw new AppError('CAMERA_UNREACHABLE', 'Not connected');
  if (pending) throw new AppError('CAMERA_UNREACHABLE', 'Transfer already in progress');

  const id = (seq = (seq % 250) + 1);
  const s = session;

  return new Promise<Blob>((resolve, reject) => {
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      outer?.removeEventListener('abort', onAbort);
      fn();
    };
    const onAbort = () => { pending = null; finish(() => reject(new AppError('ABORTED'))); };
    const timer = setTimeout(() => { pending = null; finish(() => reject(new AppError('CAMERA_TIMEOUT'))); }, timeoutMs);
    outer?.addEventListener('abort', onAbort, { once: true });

    pending = {
      id, expected: null, got: 0, chunks: [],
      resolve: (b) => finish(() => resolve(b)),
      reject: (e) => finish(() => reject(e)),
    };

    const payload = new Uint8Array([CMD_CAPTURE, id]);
    const write = s.cmd.writeValueWithoutResponse ? s.cmd.writeValueWithoutResponse(payload) : s.cmd.writeValue(payload);
    write.catch((e) => { pending = null; finish(() => reject(mapBluetoothError(e))); });
  });
}

export async function captureFrame(config: ESP32Config, signal?: AbortSignal): Promise<Blob> {
  const attempts = Math.max(1, config.retryAttempts);
  let last: AppError = new AppError('CAMERA_UNREACHABLE');
  for (let i = 1; i <= attempts; i++) {
    try {
      return await captureOnce(config.transferTimeout, signal);
    } catch (e) {
      last = e instanceof AppError ? e : mapBluetoothError(e);
      if (last.code === 'ABORTED' || !isSessionConnected()) break;
      if (i < attempts) await sleep(config.retryDelay, signal);
    }
  }
  throw last;
}
