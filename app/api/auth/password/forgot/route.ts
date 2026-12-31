import { z } from 'zod';
import { clientIp, json, readJson, route } from '@/lib/http';
import { enforceRate } from '@/lib/rate-limit';
import { forgotPassword } from '@/lib/services/account';

const body = z.object({ email: z.string().min(3).max(254) });

export const POST = route(async (req) => {
  const input = await readJson(req, body);
  await enforceRate(`forgot:ip:${clientIp(req)}`, 10, 900);
  await enforceRate(`forgot:email:${input.email.toLowerCase()}`, 5, 3600);
  return json(await forgotPassword(input.email));
});
