import { json, queryInt, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { suggestUsers } from '@/lib/services/users';

export const GET = route(async (req) => {
  const auth = await getAuth();
  const limit = queryInt(req.nextUrl.searchParams.get('limit'), 1, 30, 3);
  return json({ items: await suggestUsers(auth?.profile?.id ?? null, limit) });
});
