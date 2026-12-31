import { z } from 'zod';
import { json, pageLimit, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { createDraft, listDrafts } from '@/lib/services/misc';

const body = z.object({
  items: z.array(z.object({ body: z.string().max(5000).default(''), media_ids: z.array(z.string().uuid()).max(4).optional(), poll: z.unknown().optional(), quoted_post_id: z.string().uuid().nullable().optional() })).min(1).max(25),
  reply_to_post_id: z.string().uuid().nullable().optional(),
  quoted_post_id: z.string().uuid().nullable().optional(),
});

export const GET = route(async (req) => {
  const auth = await requireAuth();
  return json(await listDrafts(auth.profile.id, req.nextUrl.searchParams.get('cursor'), pageLimit(req.nextUrl.searchParams.get('limit'))));
});

export const POST = route(async (req) => {
  const auth = await requireAuth();
  const input = await readJson(req, body);
  return json({ draft: await createDraft(auth.profile.id, input) }, { status: 201 });
});
