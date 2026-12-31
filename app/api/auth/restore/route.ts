import { z } from 'zod';
import { clientIp, json, readJson, route } from '@/lib/http';
import { enforceRate } from '@/lib/rate-limit';
import { restoreAccount } from '@/lib/services/account';

const body = z.object({ identifier: z.string().min(1).max(254), password: z.string().min(1).max(200) });

export const POST = route(async (req) => {
  const input = await readJson(req, body);
  await enforceRate(`restore:${clientIp(req)}`, 10, 900);
  return json(await restoreAccount(input.identifier, input.password, { userAgent: req.headers.get('user-agent'), ip: clientIp(req) }));
});
