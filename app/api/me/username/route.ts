import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireReauth } from '@/lib/session';
import { changeUsername } from '@/lib/services/account';

const body = z.object({ username: z.string().min(1).max(30) });

export const PATCH = route(async (req) => {
  const auth = await requireReauth();
  const input = await readJson(req, body);
  return json(await changeUsername(auth.profile.id, input.username));
});
