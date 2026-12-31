import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireReauth } from '@/lib/session';
import { changePassword } from '@/lib/services/account';
import { q } from '@/lib/db';

const body = z.object({ password: z.string().min(1).max(200) });

export const PATCH = route(async (req) => {
  const auth = await requireReauth();
  const input = await readJson(req, body);
  await changePassword(auth.profile.id, input.password);
  // Logout semua sesi lain setelah ganti password.
  await q('delete from public.sessions where user_id = $1 and id <> $2', [auth.profile.id, auth.sessionId]);
  return json({ ok: true });
});
