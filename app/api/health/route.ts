import { NextRequest, NextResponse } from 'next/server';
import type { DeepHealthResponse, HealthResponse } from '@/types';
import { deepCheck, isAIConfigured, ProviderError } from '@/lib/ai/provider';
import { accessCodeRequired, isAuthorized } from '@/lib/server-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  // ?deep=1 performs a real (tiny) vision request to verify key, model and image input.
  if (req.nextUrl.searchParams.get('deep') === '1') {
    if (!isAuthorized(req)) {
      const r: DeepHealthResponse = { ok: false, code: 'UNAUTHORIZED', error: 'Invalid access code' };
      return NextResponse.json(r, { status: 401 });
    }
    try {
      const { latencyMs, model } = await deepCheck();
      const r: DeepHealthResponse = { ok: true, latencyMs, model };
      return NextResponse.json(r);
    } catch (e) {
      const pe = e instanceof ProviderError ? e : null;
      const r: DeepHealthResponse = { ok: false, code: pe?.code ?? 'AI_ERROR', error: pe?.message ?? 'Check failed' };
      return NextResponse.json(r, { status: 200 });
    }
  }

  const body: HealthResponse = {
    status: 'ok',
    timestamp: Date.now(),
    aiConfigured: isAIConfigured(),
    mock: process.env.AI_MOCK === 'true',
    accessCodeRequired: accessCodeRequired(),
    version: '2.0.0',
  };
  return NextResponse.json(body);
}
