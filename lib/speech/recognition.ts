import { normalizeArabic } from './arabic';
import { getSnapshot } from './tts';
import type { SpeechLanguage } from '@/types';

export type VoiceAction =
  | 'start' | 'stop' | 'silence' | 'ocr' | 'currency' | 'scene' | 'general' | 'obstacle' | 'repeat';
export type RecognitionStatus = 'listening' | 'stopped' | 'denied' | 'error';

// Phrases are matched as whole words after normalization (Arabic + Egyptian dialect + English).
// Order matters: more specific commands first.
const COMMANDS: Array<{ action: VoiceAction; phrases: string[] }> = [
  { action: 'silence', phrases: ['اسكت', 'اسكتي', 'كفايه', 'quiet', 'silence', 'be quiet', 'mute'] },
  { action: 'stop', phrases: ['توقف', 'قف', 'وقف', 'اوقف', 'خلاص', 'stop', 'pause', 'end'] },
  { action: 'repeat', phrases: ['كرر', 'اعد', 'تاني', 'مره تانيه', 'repeat', 'again', 'say again'] },
  { action: 'currency', phrases: ['العمله', 'عمله', 'الفلوس', 'فلوس', 'ورقه', 'الورقه', 'كام جنيه', 'جنيه', 'currency', 'money', 'bill', 'banknote', 'cash'] },
  { action: 'ocr', phrases: ['اقرا', 'اقرالي', 'اقرا النص', 'قراءه', 'المكتوب', 'ايه المكتوب', 'ما المكتوب', 'read', 'read text', 'text', 'whats written'] },
  { action: 'obstacle', phrases: ['عوائق', 'عايق', 'عائق', 'خطر', 'الطريق', 'obstacle', 'obstacles', 'danger', 'hazard', 'path'] },
  { action: 'general', phrases: ['صف المكان', 'وصف المكان', 'وصف عام', 'describe', 'describe it', 'general'] },
  { action: 'scene', phrases: ['ايه قدامي', 'قدامي ايه', 'ايه امامي', 'ماذا امامي', 'وصف', 'اوصف', 'ايه ده', 'whats ahead', 'whats in front', 'what do you see', 'what is in front', 'scene'] },
  { action: 'start', phrases: ['ابدا', 'ابدأ', 'شغل', 'شغله', 'تشغيل', 'start', 'begin', 'go', 'guide me'] },
];

const NORMALIZED = COMMANDS.map((c) => ({
  action: c.action,
  phrases: c.phrases.map((p) => ` ${normalizeArabic(p)} `),
}));

export function matchCommand(transcript: string): VoiceAction | null {
  const t = ` ${normalizeArabic(transcript)} `;
  for (const c of NORMALIZED) {
    if (c.phrases.some((p) => t.includes(p))) return c.action;
  }
  return null;
}

// ---- Minimal typings for the Web Speech API ----
interface SRResult { isFinal: boolean; 0: { transcript: string }; length: number }
interface SREvent { resultIndex: number; results: ArrayLike<SRResult> }
interface SRInstance {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type SRCtor = new () => SRInstance;

function getCtor(): SRCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isRecognitionSupported(): boolean {
  return getCtor() !== null;
}

let instance: SRInstance | null = null;
let active = false;
let restarts: number[] = [];

export interface RecognitionHandlers {
  onCommand: (action: VoiceAction, transcript: string) => void;
  onStatus?: (status: RecognitionStatus) => void;
}

export function startRecognition(language: SpeechLanguage, handlers: RecognitionHandlers): boolean {
  const Ctor = getCtor();
  if (!Ctor) return false;
  stopRecognition();
  active = true;
  restarts = [];

  const create = () => {
    const rec = new Ctor();
    rec.lang = language === 'ar' ? 'ar-EG' : 'en-US';
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 3;

    rec.onresult = (e) => {
      // Ignore the app's own voice.
      const s = getSnapshot();
      if (s.speaking || Date.now() - s.lastEndedAt < 800) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (!res.isFinal) continue;
        for (let j = 0; j < res.length; j++) {
          const transcript = (res as unknown as ArrayLike<{ transcript: string }>)[j].transcript;
          const action = matchCommand(transcript);
          if (action) { handlers.onCommand(action, transcript); return; }
        }
      }
    };

    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        active = false;
        handlers.onStatus?.('denied');
      }
    };

    rec.onend = () => {
      if (!active) { handlers.onStatus?.('stopped'); return; }
      const now = Date.now();
      restarts = restarts.filter((t) => now - t < 5000);
      restarts.push(now);
      if (restarts.length > 8) { active = false; handlers.onStatus?.('error'); return; }
      setTimeout(() => {
        if (!active) return;
        try { instance = create(); instance.start(); } catch { active = false; handlers.onStatus?.('error'); }
      }, 300);
    };
    return rec;
  };

  try {
    instance = create();
    instance.start();
    handlers.onStatus?.('listening');
    return true;
  } catch {
    active = false;
    handlers.onStatus?.('error');
    return false;
  }
}

export function stopRecognition(): void {
  active = false;
  try { instance?.abort(); } catch { /* ignore */ }
  instance = null;
}
