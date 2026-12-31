import { noContent, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { deleteMessage } from '@/lib/services/dm';

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await deleteMessage(id, auth.profile.id);
  return noContent();
});
