import { json, pageLimit, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { listTimelineForYou } from '@/lib/services/posts';

export const GET = route(async (req) => {
  const auth = await getAuth();
  const cursor = req.nextUrl.searchParams.get('cursor');
  return json(await listTimelineForYou(auth?.profile?.id ?? null, cursor, pageLimit(req.nextUrl.searchParams.get('limit'))));
});
