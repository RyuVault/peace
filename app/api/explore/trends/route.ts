import { json, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { trends } from '@/lib/services/search';

export const GET = route(async (req) => {
  const auth = await getAuth();
  const category = req.nextUrl.searchParams.get('category');
  const items = await trends(auth?.profile?.id ?? null, category && category !== 'all' ? category : null);
  return json({ items });
});
