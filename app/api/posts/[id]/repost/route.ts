import { json, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { enforceRate } from '@/lib/rate-limit';
import { setRepost } from '@/lib/services/posts';

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await enforceRate(`repost:${auth.profile.id}`, 120, 300);
  return json(await setRepost(id, auth.profile.id, true));
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  return json(await setRepost(id, auth.profile.id, false));
});
