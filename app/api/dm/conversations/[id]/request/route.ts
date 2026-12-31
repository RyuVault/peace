import { noContent, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { hideConversation } from '@/lib/services/dm';

// Hapus message request: sembunyikan percakapan dari inbox/requests milik viewer.
export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await hideConversation(id, auth.profile.id);
  return noContent();
});
