import { json, pageLimit, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { listNotifications } from '@/lib/services/notifications';

export const GET = route(async (req) => {
  const auth = await requireAuth();
  const tab = req.nextUrl.searchParams.get('tab') === 'mentions' ? 'mentions' : 'all';
  return json(await listNotifications(auth.profile.id, tab, req.nextUrl.searchParams.get('cursor'), pageLimit(req.nextUrl.searchParams.get('limit'))));
});
