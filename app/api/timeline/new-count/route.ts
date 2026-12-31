import { json, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { countNewPosts } from '@/lib/services/posts';

export const GET = route(async (req) => {
  const auth = await getAuth();
  const sinceRaw = req.nextUrl.searchParams.get('since');
  const since = sinceRaw ? new Date(sinceRaw) : new Date(Date.now() - 30_000);
  if (Number.isNaN(since.getTime())) return json({ count: 0 });
  return json({ count: await countNewPosts(auth?.profile?.id ?? null, since) });
});
