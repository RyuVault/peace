import { cookies } from 'next/headers';
import { cache } from 'react';
import { q, one } from './db';
import { env } from './env';
import { E } from './http';
import { randomToken, sha256 } from './token';

export const SESSION_COOKIE = 'peace_session';
const SESSION_DAYS = 30;

export interface AuthUser { id: string; email: string; email_verified_at: string | null; has_password: boolean; pending_email: string | null }
export interface Viewer {
  id: string; username: string; display_name: string; role: 'user' | 'moderator' | 'admin';
  is_protected: boolean; is_suspended: boolean; deactivated_at: string | null;
  avatar_asset_id: string | null; locale: 'en' | 'id'; theme: string; seed_color: string; text_scale: number;
  dm_policy: string; discoverable_by_email: boolean; send_read_receipts: boolean; onboarded_at: string | null;
}
export interface AuthContext { token: string; authUser: AuthUser; profile: Viewer | null; reauthAt: number | null; sessionId: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function startSession(userId: string, meta: { userAgent?: string | null; ip?: string | null } = {}): Promise<string> {
  const token = randomToken(32);
  const id = sha256(token);
  await q(
    `insert into public.sessions (id, user_id, expires_at, user_agent, ip_hash) values ($1, $2, now() + ($3 || ' days')::interval, $4, $5)`,
    [id, userId, String(SESSION_DAYS), (meta.userAgent || '').slice(0, 300) || null, meta.ip ? sha256(meta.ip).slice(0, 32) : null],
  );
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && env.appUrl.startsWith('https://'),
    path: '/', maxAge: SESSION_DAYS * 24 * 3600,
  });
  return token;
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await q('delete from public.sessions where id = $1', [sha256(token)]);
  store.delete(SESSION_COOKIE);
}

export async function currentToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

export const getAuth = cache(async (): Promise<AuthContext | null> => {
  const token = await currentToken();
  if (!token) return null;
  const sessionId = sha256(token);
  const row = await one<{
    session_id: string; user_id: string; reauth_at: string | null; email: string; email_verified_at: string | null; password_hash: string;
    pending_email: string | null; p_username: string | null; p_display_name: string | null; p_role: 'user' | 'moderator' | 'admin' | null;
    p_protected: boolean | null; p_suspended: boolean | null; p_deactivated: string | null; p_avatar: string | null;
    p_locale: 'en' | 'id' | null; p_theme: string | null; p_seed: string | null; p_scale: number | null; p_dm_policy: string | null;
    p_discoverable: boolean | null; p_read_receipts: boolean | null; p_onboarded: string | null;
  }>(
    `select s.id as session_id, s.user_id, s.reauth_at, a.email, a.email_verified_at, a.password_hash, a.pending_email,
            p.username as p_username, p.display_name as p_display_name, p.role as p_role, p.is_protected as p_protected,
            p.is_suspended as p_suspended, p.deactivated_at as p_deactivated, p.avatar_asset_id as p_avatar,
            p.locale as p_locale, p.theme as p_theme, p.seed_color as p_seed, p.text_scale as p_scale, p.dm_policy as p_dm_policy,
            p.discoverable_by_email as p_discoverable, p.send_read_receipts as p_read_receipts, p.onboarded_at as p_onboarded
       from public.sessions s
       join public.auth_users a on a.id = s.user_id
       left join public.profiles p on p.id = s.user_id
      where s.id = $1 and s.expires_at > now()`,
    [sessionId],
  );
  if (!row) return null;
  return {
    token, sessionId,
    authUser: { id: row.user_id, email: row.email, email_verified_at: row.email_verified_at, has_password: Boolean(row.password_hash), pending_email: row.pending_email },
    profile: row.p_username ? {
      id: row.user_id, username: row.p_username, display_name: row.p_display_name || row.p_username, role: row.p_role || 'user',
      is_protected: Boolean(row.p_protected), is_suspended: Boolean(row.p_suspended), deactivated_at: row.p_deactivated,
      avatar_asset_id: row.p_avatar, locale: row.p_locale || 'en', theme: row.p_theme || 'system', seed_color: row.p_seed || 'jade',
      text_scale: row.p_scale || 100, dm_policy: row.p_dm_policy || 'everyone', discoverable_by_email: Boolean(row.p_discoverable),
      send_read_receipts: Boolean(row.p_read_receipts), onboarded_at: row.p_onboarded,
    } : null,
    reauthAt: row.reauth_at ? new Date(row.reauth_at).getTime() : null,
  };
});

export async function optionalAuth(): Promise<AuthContext | null> {
  try { return await getAuth(); } catch { return null; }
}

export async function requireAuth(opts: { allowDeactivated?: boolean; allowSuspended?: boolean; requireProfile?: boolean } = {}): Promise<AuthContext & { profile: Viewer }> {
  const auth = await getAuth();
  if (!auth) throw E.unauthorized();
  if (auth.profile?.is_suspended && !opts.allowSuspended) throw E.forbidden('Akun ini sedang ditangguhkan.', 'account_suspended');
  if (auth.profile?.deactivated_at && !opts.allowDeactivated) throw E.forbidden('Akun sedang dinonaktifkan. Pulihkan dulu untuk lanjut.', 'account_deactivated');
  if (opts.requireProfile !== false) {
    if (!auth.profile) throw E.forbidden('Selesaikan pendaftaran dulu.', 'signup_incomplete');
  }
  return auth as AuthContext & { profile: Viewer };
}

export async function requireReauth(maxMinutes = 5): Promise<AuthContext & { profile: Viewer }> {
  const auth = await requireAuth();
  if (!auth.reauthAt || Date.now() - auth.reauthAt > maxMinutes * 60_000) {
    throw E.forbidden('Konfirmasi password dulu untuk aksi ini.', 'reauth_required');
  }
  return auth;
}

export async function requireAdmin(): Promise<AuthContext & { profile: Viewer }> {
  const auth = await requireAuth();
  if (auth.profile.role !== 'admin' && auth.profile.role !== 'moderator') throw E.forbidden('Khusus moderator.', 'admin_only');
  return auth;
}

export function isUuid(v: string | null | undefined): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

export async function touchReauth(sessionId: string): Promise<string> {
  const res = await q<{ reauth_at: string }>('update public.sessions set reauth_at = now() where id = $1 returning reauth_at', [sessionId]);
  return res.rows[0]?.reauth_at ?? new Date().toISOString();
}
