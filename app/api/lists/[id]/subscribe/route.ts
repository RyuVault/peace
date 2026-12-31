import { noContent, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { subscribeList, unsubscribeList } from '@/lib/services/misc';

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await subscribeList(id, auth.profile.id);
  return noContent();
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await unsubscribeList(id, auth.profile.id);
  return noContent();
});
