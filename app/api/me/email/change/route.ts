import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireReauth } from '@/lib/session';
import { changeEmailRequest } from '@/lib/services/account';

const body = z.object({ email: z.string().min(3).max(254) });

export const POST = route(async (req) => {
  const auth = await requireReauth();
  const input = await readJson(req, body);
  return json(await changeEmailRequest(auth.profile.id, input.email));
});
