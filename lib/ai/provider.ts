import type { AIAnalysisResponse, AIMode, MessagePriority, SpeechLanguage } from '@/types';
import { buildPrompt, userInstruction } from './prompts';

export interface AIConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  maxTokens: number;
  temperature: number;
  reasoningEffort?: string;
  timeoutMs: number;
}

export class ProviderError extends Error {
  constructor(public code: string, message: string, public status = 502) {
    super(message);
  }
}

export function getAIConfig(): AIConfig {
  return {
    apiKey: process.env.AI_API_KEY ?? '',
    baseUrl: (process.env.AI_BASE_URL ?? 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/+$/, ''),
    model: process.env.AI_MODEL ?? 'gemini-flash-latest',
    maxTokens: Number(process.env.AI_MAX_TOKENS) || 1024,
    temperature: Number(process.env.AI_TEMPERATURE ?? 0.2),
    reasoningEffort: process.env.AI_REASONING_EFFORT || undefined,
    timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 25000,
  };
}

export const isAIConfigured = (): boolean => getAIConfig().apiKey.length > 0;

// Thinking models spend part of max_tokens on reasoning, so keep generous floors.
const MIN_TOKENS: Record<AIMode, number> = { ocr: 1500, currency: 800, scene: 800, obstacle: 800, general: 800 };
// Text and banknotes need full-resolution analysis; the rest favors speed.
const DETAIL: Record<AIMode, 'low' | 'high'> = { ocr: 'high', currency: 'high', scene: 'low', obstacle: 'low', general: 'low' };

const PRIORITIES: MessagePriority[] = ['critical', 'warning', 'normal', 'info'];

export function cleanForSpeech(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/[*_#`~>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseModelOutput(raw: string, mode: AIMode): Omit<AIAnalysisResponse, 'timestamp' | 'model' | 'latencyMs'> {
  const stripped = raw.replace(/```(?:json)?/gi, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      const o = JSON.parse(stripped.slice(start, end + 1)) as Record<string, unknown>;
      const text = cleanForSpeech(String(o.text ?? ''));
      if (text) {
        const priority = PRIORITIES.includes(o.priority as MessagePriority) ? (o.priority as MessagePriority) : 'normal';
        const confidence = Math.min(1, Math.max(0, Number(o.confidence) || 0.7));
        const objects = Array.isArray(o.objects) ? o.objects.map(String).slice(0, 12) : undefined;
        return { text, priority, mode, confidence, objects };
      }
    } catch { /* fall through to plain text */ }
  }
  return { text: cleanForSpeech(stripped), priority: 'normal', mode, confidence: 0.5 };
}

async function chat(cfg: AIConfig, body: Record<string, unknown>, signal?: AbortSignal): Promise<{ text: string; finish?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  signal?.addEventListener('abort', () => controller.abort(), { once: true });
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      if (res.status === 401 || res.status === 403) throw new ProviderError('AI_ERROR', `Provider rejected the API key (${res.status}). ${detail}`, 502);
      if (res.status === 429) throw new ProviderError('RATE_LIMIT_EXCEEDED', 'Provider rate limit reached', 429);
      throw new ProviderError('AI_ERROR', `Provider error ${res.status}: ${detail}`, 502);
    }
    const data = await res.json();
    const choice = data?.choices?.[0];
    const content = choice?.message?.content;
    const text = Array.isArray(content)
      ? content.map((p: { text?: string }) => p?.text ?? '').join('')
      : String(content ?? '');
    return { text, finish: choice?.finish_reason };
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    if ((e as Error).name === 'AbortError') throw new ProviderError('TIMEOUT', 'AI request timed out', 504);
    throw new ProviderError('AI_ERROR', e instanceof Error ? e.message : 'AI request failed', 502);
  } finally {
    clearTimeout(timer);
  }
}

function baseBody(cfg: AIConfig, maxTokens: number): Record<string, unknown> {
  const body: Record<string, unknown> = { model: cfg.model, max_tokens: maxTokens, temperature: cfg.temperature };
  if (cfg.reasoningEffort) body.reasoning_effort = cfg.reasoningEffort;
  return body;
}

export async function analyzeImage(args: {
  imageBase64: string;
  mode: AIMode;
  language: SpeechLanguage;
  signal?: AbortSignal;
}): Promise<AIAnalysisResponse> {
  const cfg = getAIConfig();
  if (!cfg.apiKey) throw new ProviderError('AI_NOT_CONFIGURED', 'AI_API_KEY is not set', 503);
  const started = Date.now();
  const { text, finish } = await chat(cfg, {
    ...baseBody(cfg, Math.max(cfg.maxTokens, MIN_TOKENS[args.mode])),
    messages: [
      { role: 'system', content: buildPrompt(args.mode, args.language) },
      {
        role: 'user',
        content: [
          { type: 'text', text: userInstruction(args.language) },
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${args.imageBase64}`, detail: DETAIL[args.mode] } },
        ],
      },
    ],
  }, args.signal);

  if (!text.trim()) {
    throw new ProviderError('AI_ERROR', finish === 'length'
      ? 'Model ran out of tokens before answering. Raise AI_MAX_TOKENS or set AI_REASONING_EFFORT=low.'
      : 'Model returned an empty answer');
  }
  const parsed = parseModelOutput(text, args.mode);
  return { ...parsed, timestamp: Date.now(), model: cfg.model, latencyMs: Date.now() - started, rawResponse: process.env.NODE_ENV === 'development' ? text : undefined };
}

// 16x16 white PNG, used to verify that the model accepts images.
const TEST_PNG = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGP4TyJgGNUwqmH4agAAr639H708R/EAAAAASUVORK5CYII=';

export async function deepCheck(): Promise<{ latencyMs: number; model: string }> {
  const cfg = getAIConfig();
  if (!cfg.apiKey) throw new ProviderError('AI_NOT_CONFIGURED', 'AI_API_KEY is not set', 503);
  const started = Date.now();
  const { text } = await chat(cfg, {
    ...baseBody(cfg, 512),
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: 'Reply with the single word OK.' },
        { type: 'image_url', image_url: { url: `data:image/png;base64,${TEST_PNG}` } },
      ],
    }],
  });
  if (!text.trim()) throw new ProviderError('AI_ERROR', 'Model returned an empty answer');
  return { latencyMs: Date.now() - started, model: cfg.model };
}
