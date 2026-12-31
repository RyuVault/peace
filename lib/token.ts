import { createHmac, timingSafeEqual, createHash, randomBytes } from 'node:crypto';

function secretOf(secret: string): string {
  return secret || 'peace-dev-secret-please-set-SESSION_SECRET-0123456789';
}

export function hmacHex(value: string, secret: string): string {
  return createHmac('sha256', secretOf(secret)).update(value).digest('hex');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function signToken(payload: Record<string, unknown>, ttlSeconds: number, secret: string): string {
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const b64 = Buffer.from(JSON.stringify(body)).toString('base64url');
  const sig = createHmac('sha256', secretOf(secret)).update(b64).digest('base64url');
  return `${b64}.${sig}`;
}

export function verifyToken<T extends Record<string, unknown>>(token: string | undefined | null, secret: string): (T & { exp: number }) | null {
  if (!token || typeof token !== 'string') return null;
  const idx = token.lastIndexOf('.');
  if (idx <= 0) return null;
  const b64 = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = createHmac('sha256', secretOf(secret)).update(b64).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    if (typeof parsed.exp !== 'number' || parsed.exp * 1000 < Date.now()) return null;
    return parsed as T & { exp: number };
  } catch {
    return null;
  }
}

export function generateOtp(): string {
  return String(Math.floor(100000 + (randomBytes(4).readUInt32BE(0) % 900000)));
}

export function encodeCursor(obj: Record<string, unknown>, secret: string): string {
  const b64 = Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${b64}.${hmacHex(b64, secret).slice(0, 16)}`;
}

export function decodeCursor<T extends Record<string, unknown>>(cursor: string | null | undefined, secret: string): T | null {
  if (!cursor) return null;
  const idx = cursor.lastIndexOf('.');
  if (idx <= 0) return null;
  const b64 = cursor.slice(0, idx);
  const sig = cursor.slice(idx + 1);
  const expected = hmacHex(b64, secret).slice(0, 16);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}
