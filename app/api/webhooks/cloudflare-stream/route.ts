import { json, route } from '@/lib/http';
import { env } from '@/lib/env';
import { applyStreamWebhook, verifyStreamWebhook } from '@/lib/services/media';
import { ApiError } from '@/lib/http';

export const POST = route(async (req) => {
  const raw = await req.text();
  const secret = env.stream.webhookSecret;
  if (!secret) throw new ApiError(503, 'webhook_disabled', 'STREAM_WEBHOOK_SECRET belum diset.');
  const sig = req.headers.get('webhook-signature');
  if (!verifyStreamWebhook(raw, sig, secret)) throw new ApiError(401, 'invalid_signature', 'Signature webhook tidak cocok.');
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(raw) as Record<string, unknown>; } catch { throw new ApiError(400, 'validation_error', 'Body webhook bukan JSON.'); }
  const accepted = await applyStreamWebhook(payload as { uid?: string });
  return json({ received: accepted });
}, { csrf: false });
