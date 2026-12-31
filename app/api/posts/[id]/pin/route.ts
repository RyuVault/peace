import { json, noContent, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { pinPost, unpinPost } from '@/lib/services/posts';

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await pinPost(auth.profile.id, id);
  return json({ pinned: true });
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await unpinPost(auth.profile.id, id);
  return noContent();
});
