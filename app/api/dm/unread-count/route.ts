import { json, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { unreadDmCounts } from '@/lib/services/dm';

export const GET = route(async () => {
  const auth = await requireAuth();
  return json(await unreadDmCounts(auth.profile.id));
});
