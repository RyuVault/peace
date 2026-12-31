import { json, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { enforceRate } from '@/lib/rate-limit';
import { setLike } from '@/lib/services/posts';

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await enforceRate(`like:${auth.profile.id}`, 300, 300);
  return json(await setLike(id, auth.profile.id, true));
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  return json(await setLike(id, auth.profile.id, false));
});
