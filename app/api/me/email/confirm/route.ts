import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireReauth } from '@/lib/session';
import { changeEmailConfirm } from '@/lib/services/account';

const body = z.object({ code: z.string().min(1).max(12) });

export const POST = route(async (req) => {
  const auth = await requireReauth();
  const input = await readJson(req, body);
  return json(await changeEmailConfirm(auth.profile.id, input.code));
});
