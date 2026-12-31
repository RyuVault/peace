import { NextResponse, type NextRequest } from 'next/server';
import { ZodError, type ZodType } from 'zod';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  headers?: Record<string, string>;
  constructor(status: number, code: string, message?: string, details?: unknown, headers?: Record<string, string>) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.details = details;
    this.headers = headers;
  }
}

export const E = {
  bad: (message = 'Input tidak valid.', details?: unknown) => new ApiError(400, 'validation_error', message, details),
  unauthorized: (message = 'Kamu perlu masuk dulu.') => new ApiError(401, 'unauthorized', message),
  forbidden: (message = 'Aksi ini tidak diizinkan.', code = 'forbidden') => new ApiError(403, code, message),
  notFound: (message = 'Tidak ditemukan.') => new ApiError(404, 'not_found', message),
  conflict: (code: string, message: string, details?: unknown) => new ApiError(409, code, message, details),
  tooMany: (retryAfter: number, message = 'Terlalu cepat. Coba lagi sebentar.') =>
    new ApiError(429, 'rate_limited', message, { retry_after: retryAfter }, { 'Retry-After': String(Math.max(1, retryAfter)) }),
  gone: (message = 'Sudah tidak tersedia.') => new ApiError(410, 'gone', message),
};

// Error dari trigger DB (raise exception 'kode') → ApiError yang enak dibaca klien.
const DB_ERROR_MAP: Record<string, [number, string, string]> = {
  edit_window_closed: [403, 'edit_window_closed', 'Batas waktu edit (1 jam) sudah lewat.'],
  edit_limit_reached: [403, 'edit_limit_reached', 'Post ini sudah diedit 5 kali.'],
  post_not_editable: [403, 'post_not_editable', 'Post ini tidak bisa diedit.'],
  reply_not_allowed: [403, 'reply_not_allowed', 'Balasan dibatasi oleh penulis.'],
  reply_restricted: [403, 'reply_not_allowed', 'Balasan dibatasi oleh penulis.'],
  post_deleted: [404, 'post_deleted', 'Post sudah dihapus.'],
  quote_self: [400, 'quote_self', 'Tidak bisa mengutip post sendiri.'],
  quote_deleted: [400, 'quote_deleted', 'Post yang dikutip sudah dihapus.'],
  poll_closed: [403, 'poll_closed', 'Polling sudah ditutup.'],
  poll_invalid_option: [400, 'poll_invalid_option', 'Pilihan polling tidak valid.'],
  already_voted: [409, 'already_voted', 'Kamu sudah memilih di polling ini.'],
  body_too_long: [400, 'body_too_long', 'Post melebihi 280 karakter.'],
  body_empty: [400, 'body_empty', 'Post tidak boleh kosong.'],
  username_taken: [409, 'username_taken', 'Username sudah dipakai.'],
  email_taken: [409, 'email_taken', 'Email sudah terdaftar.'],
  blocked: [403, 'blocked', 'Kamu diblokir oleh pengguna ini.'],
  account_suspended: [403, 'account_suspended', 'Akun ini sedang ditangguhkan.'],
  account_deactivated: [403, 'account_deactivated', 'Akun ini sudah dinonaktifkan.'],
  dm_not_allowed: [403, 'dm_not_allowed', 'Pesan langsung tidak diizinkan untuk akun ini.'],
  dm_closed: [403, 'dm_closed', 'Percakapan sudah ditutup.'],
  reply_parent_missing: [404, 'not_found', 'Post yang dibalas sudah tidak ada.'],
  reply_blocked: [403, 'blocked', 'Balasan tidak bisa dikirim.'],
  poll_missing: [404, 'not_found', 'Polling tidak ditemukan.'],
  age_below_minimum: [400, 'age_below_minimum', 'Kamu harus berusia minimal 13 tahun.'],
  post_immutable_columns: [400, 'invalid_input', 'Kolom ini tidak boleh diubah.'],
  direct_conversation_requires_two_participants: [400, 'invalid_input', 'Percakapan langsung butuh dua peserta.'],
};

export function mapDbError(err: unknown): ApiError | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as { code?: string; message?: string; constraint?: string; detail?: string };
  if (e.message) {
    const key = e.message.split('\n')[0].trim();
    const hit = DB_ERROR_MAP[key];
    if (hit) return new ApiError(hit[0], hit[1], hit[2]);
    const direct = DB_ERROR_MAP[key.toLowerCase()];
    if (direct) return new ApiError(direct[0], direct[1], direct[2]);
  }
  if (e.code === '23505') {
    const msg = e.constraint || '';
    if (msg.includes('username')) return new ApiError(409, 'username_taken', 'Username sudah dipakai.');
    if (msg.includes('email')) return new ApiError(409, 'email_taken', 'Email sudah terdaftar.');
    if (msg.includes('like') || msg.includes('repost') || msg.includes('bookmark') || msg.includes('follow')) return new ApiError(409, 'conflict', 'Sudah tercatat.');
    if (msg.includes('vote')) return new ApiError(409, 'already_voted', 'Kamu sudah memilih di polling ini.');
    return new ApiError(409, 'conflict', 'Data sudah ada.');
  }
  if (e.code === '23514') return new ApiError(400, 'constraint_violation', 'Data tidak memenuhi aturan validasi.');
  if (e.code === '23503') return new ApiError(400, 'reference_missing', 'Data rujukan tidak ditemukan.');
  if (e.code === '22P02') return new ApiError(400, 'invalid_input', 'Format data tidak valid.');
  if (e.code === '42501') return new ApiError(403, 'forbidden', 'Aksi ini tidak diizinkan.');
  return null;
}

export function json<T>(data: T, init?: { status?: number; headers?: Record<string, string> }): NextResponse {
  return NextResponse.json(data, { status: init?.status ?? 200, headers: init?.headers });
}

export function noContent(headers?: Record<string, string>): NextResponse {
  return new NextResponse(null, { status: 204, headers });
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof ApiError) {
    return NextResponse.json({ error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) } }, { status: err.status, headers: err.headers });
  }
  if (err instanceof ZodError) {
    return NextResponse.json({ error: { code: 'validation_error', message: 'Input tidak valid.', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } }, { status: 400 });
  }
  const mapped = mapDbError(err);
  if (mapped) return errorResponse(mapped);
  console.error('[api] unhandled error:', err);
  return NextResponse.json({ error: { code: 'internal_error', message: 'Terjadi kesalahan di server.' } }, { status: 500 });
}

type Handler<C> = (req: NextRequest, ctx: C) => Promise<NextResponse | Response>;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Tolak request mutasi lintas-origin (CSRF) berdasarkan Origin/Referer vs Host.
function assertSameOrigin(req: NextRequest): void {
  if (SAFE_METHODS.has(req.method)) return;
  const origin = req.headers.get('origin');
  const ref = req.headers.get('referer');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (!host) return;
  const source = origin || ref;
  if (!source) return;
  try {
    const u = new URL(source);
    if (u.host !== host) throw new ApiError(403, 'csrf_origin_mismatch', 'Asal request tidak dikenal.');
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(403, 'csrf_origin_mismatch', 'Asal request tidak dikenal.');
  }
}

export function route<C = { params: Promise<Record<string, string>> }>(fn: Handler<C>, opts: { csrf?: boolean } = {}): Handler<C> {
  return async (req, ctx) => {
    try {
      if (opts.csrf !== false) assertSameOrigin(req);
      return await fn(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function requireCron(req: NextRequest): void {
  const secret = (process.env.CRON_SECRET || '').trim();
  if (!secret) throw new ApiError(503, 'cron_disabled', 'CRON_SECRET belum diset.');
  const given = req.headers.get('x-cron-secret') || (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!given || given !== secret) throw new ApiError(401, 'unauthorized', 'Rahasia cron tidak cocok.');
}

export function pageLimit(raw: string | null, def = 20, max = 50): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return def;
  return Math.min(max, Math.floor(n));
}

export function queryInt(raw: string | null, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

// rate-limit bucket per IP untuk endpoint publik.
export function ipBucket(req: NextRequest, name: string): string {
  return `${name}:${clientIp(req)}`;
}

export async function readJson<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    const text = await req.text();
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw E.bad('Body harus JSON yang valid.');
  }
  return schema.parse(raw);
}

export function parseQuery<T>(req: NextRequest, schema: ZodType<T>): T {
  const obj: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => { obj[k] = v; });
  return schema.parse(obj);
}

export function clientIp(req: NextRequest): string {
  return (req.headers.get('x-forwarded-for') || '').split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
}
