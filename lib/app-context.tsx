'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppSettings, DEFAULT_SETTINGS } from '@/types';
import { I18N, type I18nDict } from '@/lib/i18n';
import { loadSettings, mergeSettings, saveSettings, type DeepPartial } from '@/lib/settings/store';
import * as tts from '@/lib/speech/tts';
import {
  isRecognitionSupported, startRecognition, stopRecognition,
  type RecognitionStatus, type VoiceAction,
} from '@/lib/speech/recognition';
import { useESP32 } from '@/lib/hooks/useESP32';
import { useAssistant } from '@/lib/hooks/useAssistant';
import { vibrate } from '@/lib/utils';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function useAppState() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<RecognitionStatus>('stopped');
  const [lastCommand, setLastCommand] = useState<string | null>(null);

  useEffect(() => { setSettings(loadSettings()); setIsLoaded(true); }, []);

  const update = useCallback((patch: DeepPartial<AppSettings>) => {
    setSettings((prev) => {
      const next = mergeSettings(prev, patch);
      saveSettings(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => { saveSettings(DEFAULT_SETTINGS); setSettings(DEFAULT_SETTINGS); }, []);

  const setLanguage = useCallback((language: 'ar' | 'en') => {
    update({ interface: { language }, speech: { language } });
  }, [update]);

  const speechState = useSyncExternalStore(tts.subscribe, tts.getSnapshot, tts.getServerSnapshot);
  const esp32 = useESP32(settings, isLoaded);
  const assistant = useAssistant(settings, esp32);

  const t: I18nDict = I18N[settings.interface.language];
  const lang = settings.interface.language;

  // Accessibility attributes on <html>
  useEffect(() => {
    if (!isLoaded) return;
    const el = document.documentElement;
    el.lang = lang;
    el.dir = lang === 'ar' ? 'rtl' : 'ltr';
    el.dataset.contrast = settings.interface.highContrast ? 'high' : 'normal';
    el.dataset.text = settings.interface.largeText ? 'large' : 'normal';
  }, [isLoaded, lang, settings.interface.highContrast, settings.interface.largeText]);

  // Online/offline
  useEffect(() => {
    setIsOnline(navigator.onLine);
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  // PWA install prompt
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setInstallEvent(e as BeforeInstallPromptEvent); };
    window.addEventListener('beforeinstallprompt', h);
    const done = () => setInstallEvent(null);
    window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', h); window.removeEventListener('appinstalled', done); };
  }, []);

  const install = useCallback(async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    setInstallEvent(null);
  }, [installEvent]);

  // Keep the screen awake while live guidance runs (browsers freeze background tabs).
  useEffect(() => {
    if (!assistant.isMonitoring || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    const acquire = async () => { try { sentinel = await navigator.wakeLock.request('screen'); } catch { /* denied */ } };
    const onVis = () => { if (document.visibilityState === 'visible' && (!sentinel || sentinel.released)) acquire(); };
    acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); sentinel?.release().catch(() => {}); };
  }, [assistant.isMonitoring]);

  // ---- Voice commands ----
  const assistantRef = useRef(assistant);
  assistantRef.current = assistant;

  const handleAction = useCallback((action: VoiceAction, transcript: string) => {
    setLastCommand(transcript);
    vibrate(40);
    const a = assistantRef.current;
    switch (action) {
      case 'start': a.startMonitoring(); break;
      case 'stop': a.stopMonitoring(); break;
      case 'silence': a.stopSpeaking(); break;
      case 'repeat': a.repeatLast(); break;
      default: a.runOnce(action);
    }
  }, []);

  const toggleVoice = useCallback(() => {
    if (listening) {
      stopRecognition();
      setListening(false);
      setVoiceStatus('stopped');
      return;
    }
    const ok = startRecognition(settings.interface.language, {
      onCommand: handleAction,
      onStatus: (s) => { setVoiceStatus(s); setListening(s === 'listening'); },
    });
    setListening(ok);
  }, [listening, settings.interface.language, handleAction]);

  useEffect(() => () => stopRecognition(), []);

  // Restart recognition when the language changes.
  useEffect(() => {
    if (!listening) return;
    startRecognition(settings.interface.language, {
      onCommand: handleAction,
      onStatus: (s) => { setVoiceStatus(s); setListening(s === 'listening'); },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.interface.language]);

  return {
    settings, isLoaded, update, reset, setLanguage, t, lang, isOnline,
    esp32, assistant,
    speech: { ...speechState, supported: typeof window !== 'undefined' && tts.isSupported() },
    voice: { listening, status: voiceStatus, lastCommand, toggle: toggleVoice, supported: typeof window !== 'undefined' && isRecognitionSupported() },
    installable: installEvent !== null,
    install,
  };
}

export type AppApi = ReturnType<typeof useAppState>;
const AppContext = createContext<AppApi | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const value = useAppState();
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppApi {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}
