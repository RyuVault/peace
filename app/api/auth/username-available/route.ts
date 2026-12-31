import { json, route } from '@/lib/http';
import { enforceRate } from '@/lib/rate-limit';
import { usernameAvailable } from '@/lib/services/account';
import { clientIp } from '@/lib/http';

export const GET = route(async (req) => {
  await enforceRate(`username_check:${clientIp(req)}`, 120, 300);
  const username = req.nextUrl.searchParams.get('username') || '';
  return json(await usernameAvailable(username));
});
