import { json, pageLimit, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { searchUsers } from '@/lib/services/search';

export const GET = route(async (req) => {
  const sp = req.nextUrl.searchParams;
  const auth = await getAuth();
  return json(await searchUsers({ q: sp.get('q') || '', cursor: sp.get('cursor'), limit: pageLimit(sp.get('limit')), viewerId: auth?.profile?.id ?? null }));
});
