import { json, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { suggest } from '@/lib/services/search';

export const GET = route(async (req) => {
  const auth = await getAuth();
  return json(await suggest(auth?.profile?.id ?? null, req.nextUrl.searchParams.get('q') || ''));
});
