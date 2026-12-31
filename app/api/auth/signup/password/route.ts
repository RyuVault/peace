import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { signupPassword } from '@/lib/services/account';

const body = z.object({ password: z.string().min(1).max(200) });

export const POST = route(async (req) => {
  const auth = await requireAuth({ requireProfile: false });
  const input = await readJson(req, body);
  return json(await signupPassword(auth.authUser.id, input.password));
});
