import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { enforceRate } from '@/lib/rate-limit';
import { createImageTicket } from '@/lib/services/media';

const body = z.object({ mime_type: z.string().min(3).max(80), size_bytes: z.number().int().positive() });

export const POST = route(async (req) => {
  const auth = await requireAuth();
  await enforceRate(`media_img:${auth.profile.id}`, 60, 600);
  const input = await readJson(req, body);
  const t = await createImageTicket(auth.profile.id, input.mime_type, input.size_bytes);
  return json({ asset_id: t.assetId, upload_url: t.uploadUrl, headers: t.headers, expires_at: t.expiresAt, mode: t.mode }, { status: 201 });
});
