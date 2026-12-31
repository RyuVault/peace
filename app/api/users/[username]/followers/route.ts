import { json, pageLimit, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { listFollowers } from '@/lib/services/users';

export const GET = route<{ params: Promise<{ username: string }> }>(async (req, ctx) => {
  const { username } = await ctx.params;
  const auth = await getAuth();
  const cursor = req.nextUrl.searchParams.get('cursor');
  const q = req.nextUrl.searchParams.get('q') || '';
  return json(await listFollowers(username, 'followers', auth?.profile?.id ?? null, cursor, pageLimit(req.nextUrl.searchParams.get('limit')), q));
});
