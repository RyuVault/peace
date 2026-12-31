import { json, noContent, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { followUser, unfollowUser } from '@/lib/services/users';
import { enforceRate } from '@/lib/rate-limit';

export const POST = route<{ params: Promise<{ username: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { username } = await ctx.params;
  await enforceRate(`follow:${auth.profile.id}`, 60, 600);
  return json(await followUser(auth.profile.id, username));
});

export const DELETE = route<{ params: Promise<{ username: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { username } = await ctx.params;
  await unfollowUser(auth.profile.id, username);
  return noContent();
});
