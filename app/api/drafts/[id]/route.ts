import { z } from 'zod';
import { json, noContent, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { deleteDraft, updateDraft } from '@/lib/services/misc';

const body = z.object({ items: z.array(z.object({ body: z.string().max(5000).default(''), media_ids: z.array(z.string().uuid()).max(4).optional(), poll: z.unknown().optional(), quoted_post_id: z.string().uuid().nullable().optional() })).min(1).max(25) });

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  const input = await readJson(req, body);
  return json({ draft: await updateDraft(auth.profile.id, id, input) });
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await deleteDraft(auth.profile.id, id);
  return noContent();
});
