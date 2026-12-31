import { z } from 'zod';
import { clientIp, json, readJson, route } from '@/lib/http';
import { enforceRate } from '@/lib/rate-limit';
import { signupVerify } from '@/lib/services/account';

const body = z.object({ email: z.string().min(3).max(254), code: z.string().min(1).max(12) });

export const POST = route(async (req) => {
  const input = await readJson(req, body);
  await enforceRate(`otp_verify:${clientIp(req)}`, 30, 900);
  const res = await signupVerify(input.email, input.code, { userAgent: req.headers.get('user-agent'), ip: clientIp(req) });
  return json(res);
});
