'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppSettings, ESP32State } from '@/types';
import { AppError } from '@/lib/errors';
import {
  captureFrame, closeSession, connectDevice, currentDeviceName, getKnownDevices,
  isBluetoothSupported, isSessionConnected, onDeviceDisconnected, pickDevice,
} from '@/lib/esp32/client';

const INITIAL: ESP32State = {
  status: 'disconnected', supported: true, deviceName: null, info: null, latencyMs: null,
  lastFrameBytes: null, lastCapture: null, lastErrorCode: null, lastErrorDetail: null, frameCount: 0,
};

const RECONNECT_ATTEMPTS = 8;

export function useESP32(settings: AppSettings, isLoaded: boolean) {
  const mock = settings.dev.mockMode;
  const [state, setState] = useState<ESP32State>(INITIAL);
  const [frameUrl, setFrameUrl] = useState<string | null>(null);
  const [previewEnabled, setPreviewEnabled] = useState(false);

  const cfgRef = useRef(settings.esp32);
  cfgRef.current = settings.esp32;
  const deviceRef = useRef<BluetoothDevice | null>(null);
  const lockRef = useRef<Promise<unknown>>(Promise.resolve());
  const busyRef = useRef(false);
  const wasConnectedRef = useRef(false);
  const userClosedRef = useRef(false);
  const reconnectRef = useRef(0); // token: bump to cancel a running reconnect loop
  const frameRef = useRef<string | null>(null);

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
        const blob = await captureFrame(cfgRef.current, signal);
        showFrame(blob);
        setState((s) => ({
          ...s, status: 'connected', lastCapture: Date.now(), lastFrameBytes: blob.size,
          frameCount: s.frameCount + 1, lastErrorCode: null,
        }));
        wasConnectedRef.current = true;
        return blob;
      } catch (e) {
        const err = e instanceof AppError ? e : new AppError('CAMERA_UNREACHABLE');
        if (err.code !== 'ABORTED') {
          // One bad frame does not mean the link is down: only flip to "disconnected" if it really dropped.
          setState((s) => ({ ...s, status: isSessionConnected() ? s.status : 'disconnected', lastErrorCode: err.code }));
        }
        throw err;
      }
    }), [withLock, showFrame]);

  // ---- link dropped (glasses out of range / powered off): reconnect in the background ----
  useEffect(() => {
    if (mock) return;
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
  }, [mock, link]);

  // ---- on load: detect support, and silently reconnect to a glasses the user already allowed ----
  useEffect(() => {
    if (!isLoaded || mock) return;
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
  }, [isLoaded, mock]);

  // ---- optional live preview (only on the Camera tab). A BLE frame takes ~0.5-2 s, so this is a slideshow. ----
  useEffect(() => {
    if (!previewEnabled || mock || state.status !== 'connected') return;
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
  }, [previewEnabled, mock, state.status, capture]);

  useEffect(() => () => {
    if (frameRef.current) URL.revokeObjectURL(frameRef.current);
    closeSession(true);
  }, []);

  return {
    ...state,
    deviceName: state.deviceName ?? currentDeviceName(),
    status: mock ? ('connected' as const) : state.status,
    isMock: mock,
    frameUrl,
    previewEnabled,
    setPreviewEnabled,
    connect,
    pairNew,
    disconnect,
    capture,
  };
}

export type ESP32Api = ReturnType<typeof useESP32>;
