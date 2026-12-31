import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { enforceRate } from '@/lib/rate-limit';
import { createPostThread } from '@/lib/services/posts';

const item = z.object({
  body: z.string().max(5000).default(''),
  media_ids: z.array(z.string().uuid()).max(4).optional(),
  alt_texts: z.array(z.string().max(1000)).max(4).optional(),
  poll: z.object({ options: z.array(z.string().min(1).max(80)).min(2).max(4), duration_minutes: z.number().int().min(1).max(10080) }).nullable().optional(),
  quoted_post_id: z.string().uuid().nullable().optional(),
  in_reply_to_post_id: z.string().uuid().nullable().optional(),
  reply_scope: z.enum(['anyone', 'following', 'mentioned']).optional(),
});
const body = z.object({ items: z.array(item).min(1).max(25) });

export const POST = route(async (req) => {
  const auth = await requireAuth();
  await enforceRate(`post:${auth.profile.id}`, 100, 3600);
  await enforceRate(`post-min:${auth.profile.id}`, 20, 60);
  const input = await readJson(req, body);
  const key = req.headers.get('idempotency-key')?.slice(0, 100) || null;
  const res = await createPostThread(auth.profile.id, input.items, key);
  return json(res, { status: 201 });
});
