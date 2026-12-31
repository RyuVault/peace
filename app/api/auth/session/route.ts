import { json, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { sessionUser } from '@/lib/services/account';
import { unreadNotificationCount } from '@/lib/services/notifications';
import { unreadDmCounts } from '@/lib/services/dm';

export const GET = route(async () => {
  const auth = await getAuth();
  if (!auth) return json({ user: null, badges: null });
  const user = await sessionUser(auth.authUser.id);
  if (!user?.username) return json({ user, badges: null });
  const [notif, dm] = await Promise.all([unreadNotificationCount(auth.authUser.id), unreadDmCounts(auth.authUser.id)]);
  return json({ user, badges: { notifications: notif, messages: dm.unread, requests: dm.requests } });
});
