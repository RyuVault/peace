import { json, pageLimit, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { listTimelineFollowing } from '@/lib/services/posts';

export const GET = route(async (req) => {
  const auth = await requireAuth();
  const cursor = req.nextUrl.searchParams.get('cursor');
  return json(await listTimelineFollowing(auth.profile.id, cursor, pageLimit(req.nextUrl.searchParams.get('limit'))));
});
