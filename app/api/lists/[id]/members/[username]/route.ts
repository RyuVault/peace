import { noContent, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { addListMember, removeListMember } from '@/lib/services/misc';

export const PUT = route<{ params: Promise<{ id: string; username: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id, username } = await ctx.params;
  await addListMember(id, auth.profile.id, username);
  return noContent();
});

export const DELETE = route<{ params: Promise<{ id: string; username: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id, username } = await ctx.params;
  await removeListMember(id, auth.profile.id, username);
  return noContent();
});
