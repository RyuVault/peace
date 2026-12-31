import { json, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { acceptFollowRequest } from '@/lib/services/misc';

export const POST = route<{ params: Promise<{ username: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { username } = await ctx.params;
  await acceptFollowRequest(auth.profile.id, username);
  return json({ state: 'accepted' });
});
