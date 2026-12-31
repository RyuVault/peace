import { json, pageLimit, queryInt, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { searchPosts } from '@/lib/services/search';
import { enforceRate } from '@/lib/rate-limit';
import { clientIp } from '@/lib/http';

export const GET = route(async (req) => {
  await enforceRate(`search:${clientIp(req)}`, 120, 60);
  const sp = req.nextUrl.searchParams;
  const auth = await getAuth();
  const tab = sp.get('tab') === 'latest' ? 'latest' : sp.get('tab') === 'media' ? 'media' : 'top';
  const res = await searchPosts({
    q: sp.get('q') || '', tab, cursor: sp.get('cursor'), limit: pageLimit(sp.get('limit')),
    viewerId: auth?.profile?.id ?? null, from: sp.get('from'), to: sp.get('to'),
    minLikes: sp.get('min_likes') ? queryInt(sp.get('min_likes'), 0, 1_000_000, 0) : null, exclude: sp.get('exclude'),
  });
  return json(res);
});
