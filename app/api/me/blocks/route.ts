import { json, pageLimit, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { listBlocks } from '@/lib/services/misc';

export const GET = route(async (req) => {
  const auth = await requireAuth();
  return json(await listBlocks(auth.profile.id, req.nextUrl.searchParams.get('cursor'), pageLimit(req.nextUrl.searchParams.get('limit'))));
});
