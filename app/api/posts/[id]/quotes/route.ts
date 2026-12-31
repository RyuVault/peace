import { json, pageLimit, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { listQuotes } from '@/lib/services/posts';

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const { id } = await ctx.params;
  const auth = await getAuth();
  return json(await listQuotes(id, auth?.profile?.id ?? null, req.nextUrl.searchParams.get('cursor'), pageLimit(req.nextUrl.searchParams.get('limit'))));
});
