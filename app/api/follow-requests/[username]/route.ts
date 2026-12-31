import { noContent, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { rejectFollowRequest } from '@/lib/services/misc';

export const DELETE = route<{ params: Promise<{ username: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { username } = await ctx.params;
  await rejectFollowRequest(auth.profile.id, username);
  return noContent();
});
