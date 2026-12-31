import { requireAuth } from '@/lib/session';
import { json, route } from '@/lib/http';
import { resendVerifyEmail } from '@/lib/services/account';

export const POST = route(async () => {
  const auth = await requireAuth({ requireProfile: false });
  return json(await resendVerifyEmail(auth.authUser.id));
});
