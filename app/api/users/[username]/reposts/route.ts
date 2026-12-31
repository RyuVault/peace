import { json, pageLimit, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { listUserPosts } from '@/lib/services/posts';

export const GET = route<{ params: Promise<{ username: string }> }>(async (req, ctx) => {
  const { username } = await ctx.params;
  const auth = await getAuth();
  const cursor = req.nextUrl.searchParams.get('cursor');
  const limit = pageLimit(req.nextUrl.searchParams.get('limit'));
  return json(await listUserPosts(username, 'reposts', auth?.profile?.id ?? null, cursor, limit));
});
