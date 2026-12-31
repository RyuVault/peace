import { json, pageLimit, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { listFollowRequests } from '@/lib/services/misc';

export const GET = route(async (req) => {
  const auth = await requireAuth();
  const cursor = req.nextUrl.searchParams.get('cursor');
  const limit = pageLimit(req.nextUrl.searchParams.get('limit'));
  return json(await listFollowRequests(auth.profile.id, cursor, limit));
});
