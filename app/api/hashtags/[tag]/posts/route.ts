import { json, pageLimit, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { listHashtagPosts } from '@/lib/services/search';

export const GET = route<{ params: Promise<{ tag: string }> }>(async (req, ctx) => {
  const { tag } = await ctx.params;
  const auth = await getAuth();
  const tabRaw = req.nextUrl.searchParams.get('tab');
  const tab = tabRaw === 'latest' ? 'latest' : tabRaw === 'media' ? 'media' : 'top';
  return json(await listHashtagPosts(decodeURIComponent(tag), tab, auth?.profile?.id ?? null, req.nextUrl.searchParams.get('cursor'), pageLimit(req.nextUrl.searchParams.get('limit'))));
});
