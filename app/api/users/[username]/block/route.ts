import { json, noContent, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { blockUser, unblockUser } from '@/lib/services/users';

export const POST = route<{ params: Promise<{ username: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { username } = await ctx.params;
  await blockUser(auth.profile.id, username);
  return json({ blocked: true });
});

export const DELETE = route<{ params: Promise<{ username: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { username } = await ctx.params;
  await unblockUser(auth.profile.id, username);
  return noContent();
});
