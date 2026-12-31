import { json, noContent, pageLimit, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { clearBookmarks, listBookmarks } from '@/lib/services/posts';

export const GET = route(async (req) => {
  const auth = await requireAuth();
  const cursor = req.nextUrl.searchParams.get('cursor');
  return json(await listBookmarks(auth.profile.id, cursor, pageLimit(req.nextUrl.searchParams.get('limit'))));
});

export const DELETE = route(async () => {
  const auth = await requireAuth();
  await clearBookmarks(auth.profile.id);
  return noContent();
});
