'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppSettings, ESP32State } from '@/types';
import { AppError } from '@/lib/errors';
import {
  captureFrame, closeSession, connectDevice, currentDeviceName, getKnownDevices,
  isBluetoothSupported, isSessionConnected, onDeviceDisconnected, pickDevice,
} from '@/lib/esp32/client';
import {
  capturePhoneFrame, getPhoneStream, isPhoneCameraSupported, onPhoneCameraEnded,
  phoneCameraLabel, phoneCameraResolution, startPhoneCamera, stopPhoneCamera,
} from '@/lib/phone/camera';

const INITIAL: ESP32State = {
  status: 'disconnected', supported: true, deviceName: null, info: null, latencyMs: null,
  lastFrameBytes: null, lastCapture: null, lastErrorCode: null, lastErrorDetail: null, frameCount: 0,
};

const RECONNECT_ATTEMPTS = 8;

export function useESP32(settings: AppSettings, isLoaded: boolean) {
  const mock = settings.dev.mockMode;
  const phone = settings.camera.source === 'phone';
  const facing = settings.camera.facing;
  const [state, setState] = useState<ESP32State>(INITIAL);
  const [frameUrl, setFrameUrl] = useState<string | null>(null);
  const [previewEnabled, setPreviewEnabled] = useState(false);

  // ---- phone camera state (used when settings.camera.source === 'phone') ----
  const [phoneStatus, setPhoneStatus] = useState<'connected' | 'disconnected' | 'connecting' | 'error'>('disconnected');
  const [phoneStream, setPhoneStream] = useState<MediaStream | null>(null);
  const [phoneError, setPhoneError] = useState<{ code: string; detail: string | null } | null>(null);
  const [phoneInfo, setPhoneInfo] = useState<{ label: string | null; resolution: string | null }>({ label: null, resolution: null });
  const phoneStartRef = useRef<Promise<boolean> | null>(null);
  const facingRef = useRef(facing);
  facingRef.current = facing;

  const cfgRef = useRef(settings.esp32);
  cfgRef.current = settings.esp32;
  const deviceRef = useRef<BluetoothDevice | null>(null);
  const lockRef = useRef<Promise<unknown>>(Promise.resolve());
  const busyRef = useRef(false);
  const wasConnectedRef = useRef(false);
  const userClosedRef = useRef(false);
  const reconnectRef = useRef(0); // token: bump to cancel a running reconnect loop
  const frameRef = useRef<string | null>(null);
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  const phoneErrorRef = useRef(phoneError);
  phoneErrorRef.current = phoneError;

  const withLock = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const run = lockRef.current.then(async () => { busyRef.current = true; try { return await fn(); } finally { busyRef.current = false; } });
    lockRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const showFrame = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const old = frameRef.current;
    frameRef.current = url;
    setFrameUrl(url);
    if (old) setTimeout(() => URL.revokeObjectURL(old), 1000);
  }, []);

  /** Connects to a device and updates state. Throws AppError. */
  const link = useCallback(async (device: BluetoothDevice, timeoutMs = 15000) => {
    const { latencyMs, ...info } = await connectDevice(device, timeoutMs);
    deviceRef.current = device;
    wasConnectedRef.current = true;
    userClosedRef.current = false;
    setState((s) => ({ ...s, status: 'connected', deviceName: device.name ?? null, info, latencyMs, lastErrorCode: null, lastErrorDetail: null }));
  }, []);

  // ---- phone camera: start / stop ----
  const startPhone = useCallback((): Promise<boolean> => {
    if (getPhoneStream()) return Promise.resolve(true);
    if (phoneStartRef.current) return phoneStartRef.current; // a start is already running
    setPhoneStatus('connecting');
    setPhoneError(null);
    const p = (async () => {
      try {
        const stream = await startPhoneCamera(facingRef.current);
        setPhoneStream(stream);
        setPhoneInfo({ label: phoneCameraLabel(), resolution: phoneCameraResolution() });
        setPhoneStatus('connected');
        return true;
      } catch (e) {
        const err = e instanceof AppError ? e : new AppError('PHONE_CAMERA_FAILED');
        setPhoneStream(null);
        setPhoneStatus('error');
        setPhoneError({ code: err.code, detail: err.message !== err.code ? err.message : null });
        return false;
      } finally {
        phoneStartRef.current = null;
      }
    })();
    phoneStartRef.current = p;
    return p;
  }, []);

  const stopPhone = useCallback(() => {
    stopPhoneCamera();
    setPhoneStream(null);
    setPhoneStatus('disconnected');
    setPhoneError(null);
  }, []);

  // ---- explicit connect (user gesture): reuse the last device, or open the Bluetooth chooser ----
  const connectWith = useCallback(async (forcePick: boolean): Promise<boolean> => {
    if (mock) return true;
    if (!isBluetoothSupported()) {
      setState((s) => ({ ...s, supported: false, status: 'error', lastErrorCode: 'BLUETOOTH_UNSUPPORTED' }));
      return false;
    }
    reconnectRef.current += 1; // cancel any background reconnect
    setState((s) => ({ ...s, status: 'connecting', lastErrorCode: null, lastErrorDetail: null }));
    try {
      let device = forcePick ? null : deviceRef.current;
      if (!device) device = await pickDevice(cfgRef.current.deviceName);
      await link(device);
      return true;
    } catch (e) {
      const err = e instanceof AppError ? e : new AppError('CAMERA_UNREACHABLE');
      if (err.code === 'CANCELLED') {
        // The user just closed the chooser: not an error.
        setState((s) => ({ ...s, status: 'disconnected', lastErrorCode: null }));
      } else {
        setState((s) => ({ ...s, status: 'error', lastErrorCode: err.code, lastErrorDetail: err.message !== err.code ? err.message : null }));
      }
      return false;
    }
  }, [mock, link]);

  const connect = useCallback(() => connectWith(false), [connectWith]);
  const pairNew = useCallback(() => connectWith(true), [connectWith]);

  const disconnect = useCallback(() => {
    userClosedRef.current = true;
    wasConnectedRef.current = false;
    reconnectRef.current += 1;
    closeSession(true);
    setState((s) => ({ ...s, status: 'disconnected', info: null, latencyMs: null, lastErrorCode: null }));
  }, []);

  // ---- capture (serialized: one transfer at a time over the BLE link) ----
  const capture = useCallback((signal?: AbortSignal): Promise<Blob> =>
    withLock(async () => {
      try {
        let blob: Blob;
        if (phoneRef.current) {
          // Phone camera: start it on demand (e.g. from a voice command), then grab a frame.
          if (!getPhoneStream() && !(await startPhone())) {
            throw new AppError(phoneErrorRef.current?.code ?? 'PHONE_CAMERA_FAILED');
          }
          blob = await capturePhoneFrame(0.9, signal);
        } else {
          blob = await captureFrame(cfgRef.current, signal);
        }
        showFrame(blob);
        setState((s) => ({
          ...s, status: 'connected', lastCapture: Date.now(), lastFrameBytes: blob.size,
          frameCount: s.frameCount + 1, lastErrorCode: null,
        }));
        wasConnectedRef.current = true;
        return blob;
      } catch (e) {
        const err = e instanceof AppError ? e : new AppError(phoneRef.current ? 'PHONE_CAMERA_FAILED' : 'CAMERA_UNREACHABLE');
        if (phoneRef.current) {
          if (err.code !== 'ABORTED') setPhoneError({ code: err.code, detail: err.message !== err.code ? err.message : null });
          throw err;
        }
        if (err.code !== 'ABORTED') {
          // One bad frame does not mean the link is down: only flip to "disconnected" if it really dropped.
          setState((s) => ({ ...s, status: isSessionConnected() ? s.status : 'disconnected', lastErrorCode: err.code }));
        }
        throw err;
      }
    }), [withLock, showFrame]);

  // ---- link dropped (glasses out of range / powered off): reconnect in the background ----
  useEffect(() => {
    if (mock || phone) return;
    onDeviceDisconnected((device) => {
      if (userClosedRef.current || !wasConnectedRef.current) return;
      const token = ++reconnectRef.current;
      setState((s) => ({ ...s, status: 'connecting', info: null, latencyMs: null, lastErrorCode: 'CAMERA_UNREACHABLE' }));
      (async () => {
        for (let i = 1; i <= RECONNECT_ATTEMPTS; i++) {
          await new Promise((r) => setTimeout(r, Math.min(2000 * i, 8000)));
          if (token !== reconnectRef.current) return;
          try {
            await link(device, 8000);
            return;
          } catch { /* keep trying */ }
        }
        if (token === reconnectRef.current) setState((s) => ({ ...s, status: 'disconnected', lastErrorCode: 'CAMERA_UNREACHABLE' }));
      })();
    });
    return () => onDeviceDisconnected(null);
  }, [mock, phone, link]);

  // ---- on load: detect support, and silently reconnect to a glasses the user already allowed ----
  useEffect(() => {
    if (!isLoaded || mock || phone) return;
    const supported = isBluetoothSupported();
    setState((s) => ({ ...s, supported }));
    if (!supported) return;
    let cancelled = false;
    (async () => {
      const devices = await getKnownDevices();
      if (cancelled || devices.length === 0) return;
      const prefix = cfgRef.current.deviceName.trim().toLowerCase();
      const device = devices.find((d) => prefix && d.name?.toLowerCase().startsWith(prefix)) ?? devices[0];
      deviceRef.current = device;
      setState((s) => ({ ...s, deviceName: device.name ?? null, status: 'connecting' }));
      try {
        await link(device, 8000);
      } catch {
        // Glasses are probably off or out of range: stay quietly disconnected, the user can tap "Connect".
        if (!cancelled) setState((s) => ({ ...s, status: 'disconnected' }));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, mock, phone]);

  // ---- switching between glasses and phone camera ----
  useEffect(() => {
    if (!isLoaded) return;
    if (phone) {
      // Leave Bluetooth alone and start the phone camera if the browser already has permission.
      userClosedRef.current = true;
      reconnectRef.current += 1;
      closeSession(true);
      setState((s) => ({ ...s, status: 'disconnected', info: null, latencyMs: null, lastErrorCode: null, lastErrorDetail: null }));
      if (!mock && isPhoneCameraSupported()) {
        navigator.permissions?.query({ name: 'camera' as PermissionName })
          .then((r) => { if (r.state === 'granted') startPhone(); })
          .catch(() => undefined);
      }
    } else {
      stopPhone();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, phone]);

  // Restart the phone camera when the user flips front/back.
  useEffect(() => {
    if (!phone || !getPhoneStream()) return;
    stopPhoneCamera();
    setPhoneStream(null);
    startPhone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing]);

  // The OS may take the camera away (app in background, call, ...).
  useEffect(() => {
    onPhoneCameraEnded(() => { setPhoneStream(null); setPhoneStatus('disconnected'); });
    return () => onPhoneCameraEnded(null);
  }, []);

  // ---- optional live preview (only on the Camera tab). A BLE frame takes ~0.5-2 s, so this is a slideshow. ----
  useEffect(() => {
    if (!previewEnabled || mock || phone || state.status !== 'connected') return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stopped) return;
      if (!document.hidden && !busyRef.current) {
        try { await capture(); } catch { /* status handled in capture */ }
      }
      if (!stopped) timer = setTimeout(tick, 300);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [previewEnabled, mock, phone, state.status, capture]);

  useEffect(() => () => {
    if (frameRef.current) URL.revokeObjectURL(frameRef.current);
    closeSession(true);
    stopPhoneCamera();
  }, []);

  return {
    ...state,
    deviceName: phone ? phoneInfo.label : (state.deviceName ?? currentDeviceName()),
    status: mock ? ('connected' as const) : phone ? phoneStatus : state.status,
    supported: phone ? isPhoneCameraSupported() : state.supported,
    info: phone ? (phoneInfo.resolution ? { framesize: phoneInfo.resolution } : null) : state.info,
    latencyMs: phone ? null : state.latencyMs,
    lastErrorCode: phone ? (phoneError?.code ?? null) : state.lastErrorCode,
    lastErrorDetail: phone ? (phoneError?.detail ?? null) : state.lastErrorDetail,
    source: (phone ? 'phone' : 'glasses') as 'phone' | 'glasses',
    phoneStream,
    startPhone,
    stopPhone,
    isMock: mock,
    frameUrl,
    previewEnabled,
    setPreviewEnabled,
    connect: phone ? startPhone : connect,
    pairNew,
    disconnect: phone ? stopPhone : disconnect,
    capture,
  };
}

export type ESP32Api = ReturnType<typeof useESP32>;
