import type { MessagePriority, SpeechLanguage } from '@/types';
import { PRIORITY_ORDER } from '@/types';

export interface TTSSnapshot {
  speaking: boolean;
  lastText: string;
  lastEndedAt: number;
}

export interface TTSConfig {
  language: SpeechLanguage;
  rate: number;
  volume: number;
  repeatInterval: number;
}

export interface SpeakOptions {
  priority?: MessagePriority;
  /** Cut off current speech. Defaults to true for critical/warning. */
  interrupt?: boolean;
  /** Bypass duplicate suppression. */
  force?: boolean;
}

const SERVER_SNAPSHOT: TTSSnapshot = { speaking: false, lastText: '', lastEndedAt: 0 };
let snapshot: TTSSnapshot = SERVER_SNAPSHOT;
const listeners = new Set<() => void>();

let generation = 0;
let pending = 0;
let lastSpokenText = '';
let lastSpokenAt = 0;

function emit(patch: Partial<TTSSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((l) => l());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const getSnapshot = (): TTSSnapshot => snapshot;
export const getServerSnapshot = (): TTSSnapshot => SERVER_SNAPSHOT;

export function isSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function pickVoice(lang: SpeechLanguage): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const norm = (v: SpeechSynthesisVoice) => v.lang.replace('_', '-').toLowerCase();
  const prefs = lang === 'ar' ? ['ar-eg', 'ar-sa', 'ar'] : ['en-us', 'en-gb', 'en'];
  for (const p of prefs) {
    const exact = voices.find((v) => norm(v) === p);
    if (exact) return exact;
    if (p.length === 2) {
      const prefix = voices.find((v) => norm(v).startsWith(p));
      if (prefix) return prefix;
    }
  }
  return null;
}

/** Splits long text into short chunks; some engines cut off long utterances. */
function chunk(text: string, max = 180): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?؟…\n]+[.!?؟…]*/g) ?? [text];
  const out: string[] = [];
  let cur = '';
  for (const raw of sentences) {
    const part = raw.trim();
    if (!part) continue;
    if ((cur + ' ' + part).trim().length <= max) {
      cur = (cur + ' ' + part).trim();
      continue;
    }
    if (cur) out.push(cur);
    if (part.length <= max) {
      cur = part;
    } else {
      let buf = '';
      for (const w of part.split(' ')) {
        if ((buf + ' ' + w).trim().length > max) { out.push(buf); buf = w; }
        else buf = (buf + ' ' + w).trim();
      }
      cur = buf;
    }
  }
  if (cur) out.push(cur);
  return out;
}

export function stop(): void {
  if (!isSupported()) return;
  generation += 1;
  pending = 0;
  window.speechSynthesis.cancel();
  emit({ speaking: false, lastEndedAt: Date.now() });
}

export function speak(text: string, config: TTSConfig, opts: SpeakOptions = {}): boolean {
  if (!isSupported()) return false;
  const clean = text?.trim();
  if (!clean) return false;

  const priority = opts.priority ?? 'normal';
  const urgent = PRIORITY_ORDER[priority] < PRIORITY_ORDER.normal;
  const interrupt = opts.interrupt ?? urgent;
  const now = Date.now();

  if (!opts.force && clean === lastSpokenText && now - lastSpokenAt < config.repeatInterval) {
    return false;
  }

  const synth = window.speechSynthesis;
  if (synth.speaking || pending > 0) {
    if (interrupt) stop();
    else return false;
  }

  const gen = ++generation;
  const voice = pickVoice(config.language);
  const parts = chunk(clean);
  lastSpokenText = clean;
  lastSpokenAt = now;

  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    u.lang = voice?.lang ?? (config.language === 'ar' ? 'ar-SA' : 'en-US');
    if (voice) u.voice = voice;
    u.rate = config.rate;
    u.volume = config.volume;
    pending += 1;
    if (i === 0) u.onstart = () => { if (gen === generation) emit({ speaking: true }); };
    const done = () => {
      if (gen !== generation) return;
      pending = Math.max(0, pending - 1);
      if (pending === 0) emit({ speaking: false, lastEndedAt: Date.now() });
    };
    u.onend = done;
    u.onerror = done;
    synth.speak(u);
  });

  emit({ lastText: clean, speaking: true });
  return true;
}

/** Resolves when speech finishes, or after maxMs. */
export function waitUntilIdle(maxMs = 8000): Promise<void> {
  return new Promise((resolve) => {
    if (!snapshot.speaking) return resolve();
    const timer = setTimeout(finish, maxMs);
    const unsub = subscribe(() => { if (!snapshot.speaking) finish(); });
    function finish() { clearTimeout(timer); unsub(); resolve(); }
  });
}
