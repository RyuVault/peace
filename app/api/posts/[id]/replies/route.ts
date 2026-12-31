import { json, pageLimit, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { listReplies } from '@/lib/services/posts';

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const { id } = await ctx.params;
  const auth = await getAuth();
  const sort = req.nextUrl.searchParams.get('sort') === 'latest' ? 'latest' : 'relevant';
  return json(await listReplies(id, auth?.profile?.id ?? null, sort, req.nextUrl.searchParams.get('cursor'), pageLimit(req.nextUrl.searchParams.get('limit'))));
});
