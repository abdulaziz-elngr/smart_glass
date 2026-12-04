'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AIAnalysisResponse, AIMode, AppSettings, AssistantStatus } from '@/types';
import { PRIORITY_ORDER } from '@/types';
import { I18N } from '@/lib/i18n';
import { AppError, toAppError } from '@/lib/errors';
import { requestAnalysis } from '@/lib/ai/client';
import { mockAnalysis } from '@/lib/ai/mock';
import { getImageProfile, processImage } from '@/lib/image/processor';
import * as tts from '@/lib/speech/tts';
import { similarity, sleep, vibrate } from '@/lib/utils';
import type { ESP32Api } from './useESP32';

type RunOutcome = 'ok' | 'error' | 'aborted';

export function useAssistant(settings: AppSettings, esp32: ESP32Api) {
  const [status, setStatus] = useState<AssistantStatus>('idle');
  const [activeMode, setActiveMode] = useState<AIMode | null>(null);
  const [lastResult, setLastResult] = useState<AIAnalysisResponse | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [isMonitoring, setIsMonitoring] = useState(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const captureRef = useRef(esp32.capture);
  captureRef.current = esp32.capture;

  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const monitoringRef = useRef(false);
  const loopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSpokenRef = useRef<{ text: string; at: number } | null>(null);
  const lastErrorSpeechRef = useRef<{ code: string; at: number } | null>(null);
  const lastResultRef = useRef<AIAnalysisResponse | null>(null);

  const speakCfg = () => settingsRef.current.speech;
  const strings = () => I18N[settingsRef.current.interface.language];

  const run = useCallback(async (mode: AIMode, source: 'user' | 'live'): Promise<RunOutcome> => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const runId = ++runIdRef.current;
    const current = () => runId === runIdRef.current;
    const s = settingsRef.current;
    const lang = s.interface.language;

    setActiveMode(mode);
    setLastError(null);

    try {
      if (!s.dev.mockMode && typeof navigator !== 'undefined' && !navigator.onLine) throw new AppError('OFFLINE');

      let result: AIAnalysisResponse;
      if (s.dev.mockMode) {
        setStatus('analyzing');
        await sleep(600, controller.signal);
        result = mockAnalysis(mode, lang);
      } else {
        setStatus('capturing');
        const blob = await captureRef.current(controller.signal);
        if (controller.signal.aborted) return 'aborted';
        const image = await processImage(blob, getImageProfile(mode, s.image));
        if (controller.signal.aborted) return 'aborted';
        setStatus('analyzing');
        result = await requestAnalysis({
          image: image.base64, mode, language: lang, accessCode: s.security.accessCode, signal: controller.signal,
        });
      }
      if (controller.signal.aborted) return 'aborted';

      lastResultRef.current = result;
      setLastResult(result);

      const urgent = PRIORITY_ORDER[result.priority] < PRIORITY_ORDER.normal;
      const prev = lastSpokenRef.current;
      const repeated =
        source === 'live' && !urgent && s.monitoring.suppressDuplicates && prev !== null &&
        Date.now() - prev.at < s.monitoring.duplicateThresholdMs && similarity(prev.text, result.text) >= 0.8;

      if (!repeated) {
        tts.speak(result.text, s.speech, { priority: result.priority, interrupt: source === 'user' || urgent, force: source === 'user' });
        lastSpokenRef.current = { text: result.text, at: Date.now() };
      }
      if (result.priority === 'critical') vibrate([300, 120, 300, 120, 300]);
      else if (result.priority === 'warning') vibrate([200, 100, 200]);

      if (current()) setStatus('idle');
      return 'ok';
    } catch (e) {
      const err = toAppError(e);
      if (err.code === 'ABORTED' || controller.signal.aborted) return 'aborted';
      const message = I18N[lang].errors[err.code];
      if (current()) { setStatus('error'); setLastError(message); }
      const prevErr = lastErrorSpeechRef.current;
      if (source === 'user' || !prevErr || prevErr.code !== err.code || Date.now() - prevErr.at > 30000) {
        tts.speak(message, s.speech, { priority: 'warning', interrupt: true, force: true });
        lastErrorSpeechRef.current = { code: err.code, at: Date.now() };
      }
      return 'error';
    } finally {
      if (current()) setActiveMode(null);
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, []);

  const runOnce = useCallback((mode: AIMode) => run(mode, 'user'), [run]);

  const startMonitoring = useCallback(() => {
    if (monitoringRef.current) return;
    monitoringRef.current = true;
    setIsMonitoring(true);
    vibrate(80);
    tts.speak(strings().home.liveStarted, speakCfg(), { priority: 'info', interrupt: true, force: true });

    let errorStreak = 0;
    const loop = async () => {
      if (!monitoringRef.current) return;
      const outcome = await run(settingsRef.current.ai.mode, 'live');
      if (!monitoringRef.current) return;
      errorStreak = outcome === 'error' ? errorStreak + 1 : outcome === 'ok' ? 0 : errorStreak;
      await tts.waitUntilIdle(8000);
      if (!monitoringRef.current) return;
      const base = settingsRef.current.monitoring.intervalMs;
      loopTimerRef.current = setTimeout(loop, Math.min(15000, base * (1 + errorStreak * 2)));
    };
    loop();
  }, [run]);

  const stopMonitoring = useCallback((announce = true) => {
    if (!monitoringRef.current) return;
    monitoringRef.current = false;
    setIsMonitoring(false);
    if (loopTimerRef.current) clearTimeout(loopTimerRef.current);
    abortRef.current?.abort();
    setStatus('idle');
    setActiveMode(null);
    vibrate(80);
    tts.stop();
    if (announce) tts.speak(strings().home.liveStopped, speakCfg(), { priority: 'info', interrupt: true, force: true });
  }, []);

  const repeatLast = useCallback(() => {
    const r = lastResultRef.current;
    if (r) tts.speak(r.text, speakCfg(), { priority: r.priority, interrupt: true, force: true });
  }, []);

  const stopSpeaking = useCallback(() => tts.stop(), []);

  useEffect(() => () => {
    monitoringRef.current = false;
    if (loopTimerRef.current) clearTimeout(loopTimerRef.current);
    abortRef.current?.abort();
  }, []);

  return { status, activeMode, lastResult, lastError, isMonitoring, runOnce, startMonitoring, stopMonitoring, repeatLast, stopSpeaking };
}

export type AssistantApi = ReturnType<typeof useAssistant>;
