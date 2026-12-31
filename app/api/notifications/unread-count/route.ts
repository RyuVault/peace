import { json, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { unreadNotificationCount } from '@/lib/services/notifications';

export const GET = route(async () => {
  const auth = await requireAuth();
  return json({ count: await unreadNotificationCount(auth.profile.id) });
});
