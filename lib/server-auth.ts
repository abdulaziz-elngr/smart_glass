import { timingSafeEqual } from 'crypto';
import type { NextRequest } from 'next/server';

export const accessCodeRequired = (): boolean => Boolean(process.env.APP_ACCESS_CODE);

/** Optional shared passcode that protects the paid AI endpoint on public deployments. */
export function isAuthorized(req: NextRequest): boolean {
  const expected = process.env.APP_ACCESS_CODE;
  if (!expected) return true;
  const given = req.headers.get('x-access-code') ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function clientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
}
