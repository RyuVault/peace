import { z } from 'zod';
import { clientIp, json, readJson, route } from '@/lib/http';
import { enforceRate } from '@/lib/rate-limit';
import { getAuth } from '@/lib/session';
import { resetPassword } from '@/lib/services/account';
import { hashPassword, passwordIssues } from '@/lib/password';
import { q } from '@/lib/db';
import { E } from '@/lib/http';

const body = z.object({ password: z.string().min(1).max(200), email: z.string().min(3).max(254).optional(), code: z.string().max(12).optional() });

// Dua jalur: (1) dari kode OTP email {email, code, password}; (2) dari sesi hasil verifikasi OTP {password}.
export const POST = route(async (req) => {
  const input = await readJson(req, body);
  await enforceRate(`reset:${clientIp(req)}`, 20, 900);
  if (input.email && input.code) {
    await resetPassword(input.email, input.code, input.password);
    return json({ ok: true });
  }
  const auth = await getAuth();
  if (!auth) throw E.unauthorized('Sesi reset tidak ditemukan. Minta kode baru.');
  const issue = passwordIssues(input.password);
  if (issue) throw E.bad(issue);
  const hash = await hashPassword(input.password);
  await q('update public.auth_users set password_hash = $1, updated_at = now() where id = $2', [hash, auth.authUser.id]);
  await q('delete from public.sessions where user_id = $1 and id <> $2', [auth.authUser.id, auth.sessionId]);
  return json({ ok: true });
});
