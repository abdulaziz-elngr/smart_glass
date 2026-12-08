import { NextRequest, NextResponse } from 'next/server';
import type { AIMode, APIErrorResponse, SpeechLanguage } from '@/types';
import { analyzeImage, isAIConfigured, ProviderError } from '@/lib/ai/provider';
import { mockAnalysis } from '@/lib/ai/mock';
import { clientIp, isAuthorized } from '@/lib/server-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const MODES: AIMode[] = ['scene', 'obstacle', 'ocr', 'currency', 'general'];
const MAX_BASE64_CHARS = 4_200_000; // stays under typical 4.5MB serverless body limits

// Per-instance rate limit (best effort on serverless).
const hits = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 40;

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now > entry.resetAt) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

function fail(status: number, code: string, error: string, details?: string) {
  const body: APIErrorResponse = { error, code, details };
  return NextResponse.json(body, { status });
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) return fail(401, 'UNAUTHORIZED', 'Invalid access code');
  if (rateLimited(clientIp(req))) return fail(429, 'RATE_LIMIT_EXCEEDED', 'Too many requests');

  let body: { image?: unknown; mode?: unknown; language?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail(400, 'INVALID_JSON', 'Request body must be JSON');
  }

  const mode = body.mode as AIMode;
  const language = (body.language ?? 'ar') as SpeechLanguage;
  if (!MODES.includes(mode)) return fail(400, 'INVALID_MODE', 'Unknown mode');
  if (language !== 'ar' && language !== 'en') return fail(400, 'INVALID_LANGUAGE', 'Unknown language');

  const mock = process.env.AI_MOCK === 'true';
  if (mock) return NextResponse.json(mockAnalysis(mode, language));

  const image = typeof body.image === 'string' ? body.image.replace(/^data:image\/\w+;base64,/, '') : '';
  if (!image) return fail(400, 'MISSING_IMAGE', 'image (base64) is required');
  if (image.length > MAX_BASE64_CHARS) return fail(413, 'PAYLOAD_TOO_LARGE', 'Image too large');
  if (!isAIConfigured()) return fail(503, 'AI_NOT_CONFIGURED', 'AI service is not configured');

  try {
    const result = await analyzeImage({ imageBase64: image, mode, language, signal: req.signal });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof ProviderError) return fail(e.status, e.code, e.message);
    console.error('[analyze]', e);
    return fail(500, 'AI_ERROR', 'Unexpected server error');
  }
}
