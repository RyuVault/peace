import { z } from 'zod';
import { clientIp, ipBucket, json, readJson, route } from '@/lib/http';
import { rateLimit, enforceRate } from '@/lib/rate-limit';
import { E } from '@/lib/http';
import { signupStart } from '@/lib/services/account';

const body = z.object({ email: z.string().min(3).max(254), birth_date: z.string().min(10).max(10) });

export const POST = route(async (req) => {
  const ip = clientIp(req);
  await enforceRate(`signup_start:ip:${ip}`, 10, 3600);
  const input = await readJson(req, body);
  const res = await rateLimit(`signup_start:email:${input.email.toLowerCase()}`, 5, 3600);
  if (!res.ok) throw E.tooMany(res.retryAfter);
  return json(await signupStart(input.email, input.birth_date), { status: 201 });
});
