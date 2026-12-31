import { z } from 'zod';
import { clientIp, json, readJson, route } from '@/lib/http';
import { enforceRate } from '@/lib/rate-limit';
import { login } from '@/lib/services/account';

const body = z.object({ identifier: z.string().min(1).max(254), password: z.string().min(1).max(200) });

export const POST = route(async (req) => {
  const input = await readJson(req, body);
  const ip = clientIp(req);
  await enforceRate(`login:ip:${ip}`, 30, 900);
  await enforceRate(`login:id:${input.identifier.toLowerCase()}`, 10, 900);
  return json(await login(input.identifier, input.password, { userAgent: req.headers.get('user-agent'), ip }));
});
