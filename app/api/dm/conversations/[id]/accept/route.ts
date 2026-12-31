import { json, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { acceptRequest } from '@/lib/services/dm';

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await acceptRequest(id, auth.profile.id);
  return json({ request_state: 'inbox' });
});
