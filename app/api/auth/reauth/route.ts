import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { enforceRate } from '@/lib/rate-limit';
import { reauth } from '@/lib/services/account';

const body = z.object({ password: z.string().min(1).max(200) });

export const POST = route(async (req) => {
  const auth = await requireAuth();
  const input = await readJson(req, body);
  await enforceRate(`reauth:${auth.authUser.id}`, 10, 900);
  return json(await reauth(auth.authUser.id, auth.sessionId, input.password));
});
