import { json, noContent, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { getConversationView, hideConversation } from '@/lib/services/dm';

export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  return json(await getConversationView(id, auth.profile.id));
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await hideConversation(id, auth.profile.id);
  return noContent();
});
