import type { AIAnalysisResponse, AIMode, DeepHealthResponse, SpeechLanguage } from '@/types';
import { AppError } from '@/lib/errors';

export async function requestAnalysis(args: {
  image: string;
  mode: AIMode;
  language: SpeechLanguage;
  accessCode?: string;
  signal?: AbortSignal;
}): Promise<AIAnalysisResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 40000);
  args.signal?.addEventListener('abort', () => controller.abort(), { once: true });
  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(args.accessCode ? { 'x-access-code': args.accessCode } : {}) },
      body: JSON.stringify({ image: args.image, mode: args.mode, language: args.language }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new AppError(data?.code ?? `HTTP_${res.status}`, data?.error);
    }
    return (await res.json()) as AIAnalysisResponse;
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (args.signal?.aborted) throw new AppError('ABORTED');
    if ((e as Error).name === 'AbortError') throw new AppError('TIMEOUT');
    throw new AppError('NETWORK');
  } finally {
    clearTimeout(timer);
  }
}

export async function runDeepHealth(accessCode?: string): Promise<DeepHealthResponse> {
  try {
    const res = await fetch('/api/health?deep=1', { headers: accessCode ? { 'x-access-code': accessCode } : {} });
    return (await res.json()) as DeepHealthResponse;
  } catch {
    return { ok: false, code: 'NETWORK', error: 'Network error' };
  }
}
