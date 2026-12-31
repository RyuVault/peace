import { json, route } from '@/lib/http';
import { requireReauth } from '@/lib/session';
import { deactivateAccount } from '@/lib/services/account';

export const POST = route(async (req) => {
  const auth = await requireReauth();
  const res = await deactivateAccount(auth.profile.id);
  return json({ ...res, restore_within_days: 30 });
});
