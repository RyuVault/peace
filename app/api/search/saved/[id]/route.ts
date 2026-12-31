import { noContent, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { deleteSavedSearch } from '@/lib/services/search';

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await deleteSavedSearch(auth.profile.id, id);
  return noContent();
});
