import { json, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { getThreadAncestors } from '@/lib/services/posts';

export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const { id } = await ctx.params;
  const auth = await getAuth();
  return json({ items: await getThreadAncestors(id, auth?.profile?.id ?? null) });
});
