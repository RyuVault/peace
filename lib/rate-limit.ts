import { q } from './db';
import { E } from './http';

export interface RateResult { ok: boolean; remaining: number; retryAfter: number; resetAt: Date }

export async function rateLimit(bucket: string, limit: number, windowSec: number): Promise<RateResult> {
  const res = await q<{ hits: number; window_start: string }>(
    `insert into public.rate_limits (bucket, window_start, hits)
     values ($1, to_timestamp(floor(extract(epoch from now()) / $2) * $2), 1)
     on conflict (bucket, window_start) do update set hits = public.rate_limits.hits + 1
     returning hits, window_start`,
    [bucket, windowSec],
  );
  const hits = res.rows[0].hits;
  const ws = new Date(res.rows[0].window_start).getTime();
  const resetAt = new Date(ws + windowSec * 1000);
  const retryAfter = Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000));
  return { ok: hits <= limit, remaining: Math.max(0, limit - hits), retryAfter, resetAt };
}

export async function enforceRate(bucket: string, limit: number, windowSec: number): Promise<void> {
  const r = await rateLimit(bucket, limit, windowSec);
  if (!r.ok) throw E.tooMany(r.retryAfter);
}
