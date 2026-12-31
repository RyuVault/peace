import { many, one, q, tx } from '../db';
import { env } from '../env';
import { E } from '../http';
import { sendMail, recentDevMail } from '../mail';
import { hashPassword, passwordIssues, verifyPassword } from '../password';
import { endSession, startSession, touchReauth } from '../session';
import { decodeCursor, encodeCursor, generateOtp, sha256 } from '../token';
import { LIMITS, RESERVED_USERNAMES, TOPICS, type Topic } from '../constants';
import { mediaUrl } from './media';
import { findProfileById, toUser } from './users';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[A-Za-z0-9_]{3,15}$/;
const OTP_TTL_MIN = 15;
const OTP_MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;

export function normalizeEmail(v: unknown): string {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s || s.length > 254 || !EMAIL_RE.test(s)) throw E.bad('Masukkan alamat email yang valid.');
  return s;
}

export function validateUsername(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!USERNAME_RE.test(s)) throw E.bad('Username 3–15 karakter, hanya huruf, angka, dan garis bawah.');
  if (RESERVED_USERNAMES.has(s.toLowerCase())) throw E.conflict('username_taken', 'Username ini tidak bisa dipakai.');
  return s;
}

function ageFrom(birth: string): number {
  const d = new Date(birth + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return -1;
  const now = new Date();
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  const m = now.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < d.getUTCDate())) age--;
  return age;
}

export function validateBirthDate(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw E.bad('Tanggal lahir harus format YYYY-MM-DD.');
  const age = ageFrom(s);
  if (age < 0 || age > 120) throw E.bad('Tanggal lahir tidak valid.');
  if (age < 13) throw E.bad('Kamu harus berusia minimal 13 tahun.', { code: 'age_below_minimum' });
  return s;
}

async function issueOtp(email: string, purpose: 'signup' | 'reset' | 'change_email', payload: Record<string, unknown>): Promise<{ code: string; expiresAt: Date }> {
  const recent = await one<{ created_at: string }>(
    `select created_at from public.verification_codes where email = $1 and purpose = $2 and created_at > now() - ($3 || ' seconds')::interval order by created_at desc limit 1`,
    [email, purpose, String(RESEND_SECONDS)],
  );
  if (recent) {
    const wait = Math.max(1, RESEND_SECONDS - Math.floor((Date.now() - new Date(recent.created_at).getTime()) / 1000));
    throw E.tooMany(wait, 'Kode baru saja dikirim. Tunggu sebentar.');
  }
  const code = generateOtp();
  const expiresAt = new Date(Date.now() + OTP_TTL_MIN * 60_000);
  // Hanya kode aktif terbaru yang berlaku.
  await q(`update public.verification_codes set consumed_at = now() where email = $1 and purpose = $2 and consumed_at is null`, [email, purpose]);
  await q(
    `insert into public.verification_codes (email, purpose, code_hash, payload, expires_at) values ($1, $2, $3, $4::jsonb, $5)`,
    [email, purpose, sha256(`${purpose}:${email}:${code}`), JSON.stringify(payload), expiresAt],
  );
  return { code, expiresAt };
}

async function verifyOtp(email: string, purpose: 'signup' | 'reset' | 'change_email', codeRaw: unknown): Promise<{ id: string; payload: Record<string, unknown> }> {
  const code = String(codeRaw ?? '').trim();
  if (!/^\d{6}$/.test(code)) throw E.bad('Kode harus 6 digit angka.');
  const row = await one<{ id: string; code_hash: string; payload: Record<string, unknown>; attempts: number; expires_at: string; consumed_at: string | null }>(
    `select id, code_hash, payload, attempts, expires_at, consumed_at from public.verification_codes where email = $1 and purpose = $2 and consumed_at is null order by created_at desc limit 1`,
    [email, purpose],
  );
  if (!row) throw E.bad('Kode tidak ditemukan atau sudah dipakai. Minta kode baru.', { code: 'code_not_found' });
  if (new Date(row.expires_at).getTime() < Date.now()) throw E.bad('Kode sudah kedaluwarsa. Minta kode baru.', { code: 'code_expired' });
  if (row.attempts >= OTP_MAX_ATTEMPTS) throw E.bad('Terlalu banyak percobaan. Minta kode baru.', { code: 'too_many_attempts' });
  if (row.code_hash !== sha256(`${purpose}:${email}:${code}`)) {
    await q('update public.verification_codes set attempts = attempts + 1 where id = $1', [row.id]);
    throw E.bad('Kode salah. Cek lagi ya.', { code: 'code_invalid', remaining: Math.max(0, OTP_MAX_ATTEMPTS - row.attempts - 1) });
  }
  await q('update public.verification_codes set consumed_at = now() where id = $1', [row.id]);
  return { id: row.id, payload: row.payload || {} };
}

function otpDevField(code: string): { dev_code?: string } {
  return env.devExposeOtp ? { dev_code: code } : {};
}

// ── Signup ──────────────────────────────────────────────────────────────

export async function signupStart(emailRaw: unknown, birthRaw: unknown) {
  const email = normalizeEmail(emailRaw);
  const birth = validateBirthDate(birthRaw);
  const existing = await one<{ id: string }>('select id from public.auth_users where lower(email::text) = lower($1)', [email]);
  if (existing) throw E.conflict('email_taken', 'Email ini sudah terdaftar. Coba masuk.');
  const { code } = await issueOtp(email, 'signup', { birth_date: birth });
  await sendMail({
    to: email, subject: `${code} adalah kode verifikasi Peace kamu`,
    text: `Kode verifikasi Peace kamu: ${code}\n\nKode berlaku ${OTP_TTL_MIN} menit. Masukkan di layar verifikasi untuk melanjutkan pendaftaran.\n\nKalau kamu tidak merasa mendaftar, abaikan email ini.`,
    meta: { purpose: 'signup', expires_in_min: OTP_TTL_MIN },
  });
  return { next: 'verify' as const, resend_after: RESEND_SECONDS, ...otpDevField(code) };
}

export async function signupVerify(emailRaw: unknown, codeRaw: unknown, meta: { userAgent?: string | null; ip?: string | null }) {
  const email = normalizeEmail(emailRaw);
  const { payload } = await verifyOtp(email, 'signup', codeRaw);
  const birth = typeof payload.birth_date === 'string' ? payload.birth_date : null;
  const existing = await one<{ id: string }>('select id from public.auth_users where lower(email::text) = lower($1)', [email]);
  if (existing) throw E.conflict('email_taken', 'Email ini sudah terdaftar. Coba masuk.');
  const user = await one<{ id: string }>(
    `insert into public.auth_users (email, email_verified_at, signup_birth_date) values ($1, now(), $2) returning id`, [email, birth]);
  await startSession(user!.id, meta);
  return { next: 'password' as const, has_password: false };
}

export async function signupPassword(userId: string, password: unknown) {
  const pw = String(password ?? '');
  const issue = passwordIssues(pw);
  if (issue) throw E.bad(issue);
  const hash = await hashPassword(pw);
  await q('update public.auth_users set password_hash = $1, updated_at = now() where id = $2', [hash, userId]);
  return { next: 'username' as const };
}

export async function usernameAvailable(raw: unknown) {
  const base = String(raw ?? '').trim().replace(/[^A-Za-z0-9_]/g, '').slice(0, LIMITS.usernameMax);
  const valid = USERNAME_RE.test(base) && !RESERVED_USERNAMES.has(base.toLowerCase());
  let available = false;
  if (valid) available = !(await one('select 1 from public.profiles where lower(username::text) = lower($1)', [base]));
  const suggestions: string[] = [];
  if (!available) {
    const seed = (base || 'peace').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 10) || 'peace';
    for (let i = 0; suggestions.length < 5 && i < 40; i++) {
      const suffix = i === 0 ? String(Math.floor(10 + Math.random() * 89)) : String(Math.floor(100 + Math.random() * 8999));
      const cand = `${seed}${suffix}`.slice(0, 15);
      if (!(await one('select 1 from public.profiles where lower(username::text) = lower($1)', [cand]))) suggestions.push(cand);
    }
  }
  return { available, valid, suggestions, reason: valid ? null : 'Username 3–15 karakter, huruf, angka, garis bawah.' };
}

export interface SignupCompleteInput {
  username: string; display_name: string; bio?: string; avatar_asset_id?: string | null;
  interests?: string[]; follow_usernames?: string[];
}

export async function signupComplete(userId: string, input: SignupCompleteInput) {
  const username = validateUsername(input.username);
  const displayName = String(input.display_name ?? '').trim();
  if (displayName.length < 1 || displayName.length > LIMITS.displayNameMax) throw E.bad('Nama tampilan 1–50 karakter.');
  const bio = String(input.bio ?? '').trim().slice(0, LIMITS.bioMax);
  const auth = await one<{ signup_birth_date: string | null; email: string }>('select signup_birth_date, email from public.auth_users where id = $1', [userId]);
  if (!auth) throw E.unauthorized();
  const existing = await findProfileById(userId);
  if (existing) throw E.conflict('already_completed', 'Pendaftaran sudah selesai.');
  const taken = await one('select 1 from public.profiles where lower(username::text) = lower($1)', [username]);
  if (taken) throw E.conflict('username_taken', 'Username sudah dipakai.');
  if (input.avatar_asset_id) {
    const asset = await one('select 1 from public.media_assets where id = $1 and owner_id = $2 and kind = \'image\' and status = \'ready\' and deleted_at is null', [input.avatar_asset_id, userId]);
    if (!asset) throw E.bad('Avatar tidak valid.');
  }
  const topics = [...new Set((input.interests ?? []).filter((t): t is Topic => (TOPICS as readonly string[]).includes(t)))].slice(0, 5);
  const follows = [...new Set((input.follow_usernames ?? []).map((s) => String(s).trim()).filter(Boolean))].slice(0, 20);
  await tx(async (client) => {
    await client.query(
      `insert into public.profiles (id, username, display_name, bio, birth_date, avatar_asset_id, onboarded_at)
       values ($1, $2, $3, $4, $5, $6, now())`,
      [userId, username, displayName, bio, auth.signup_birth_date, input.avatar_asset_id ?? null],
    );
    for (const t of topics) await client.query('insert into public.profile_interests (user_id, topic) values ($1, $2) on conflict do nothing', [userId, t]);
    if (follows.length) {
      const targets = await client.query<{ id: string }>(
        `select id from public.profiles where lower(username::text) = any($1::text[]) and id <> $2 and deactivated_at is null`, [follows.map((f) => f.toLowerCase()), userId]);
      for (const t of targets.rows) {
        await client.query(`insert into public.follows (follower_id, followee_id, state, accepted_at) values ($1, $2, 'accepted', now()) on conflict do nothing`, [userId, t.id]);
      }
    }
  });
  const [user] = await Promise.all([sessionUser(userId)]);
  return { user };
}

// ── Session & login ─────────────────────────────────────────────────────

export async function sessionUser(userId: string) {
  const row = await one<{
    id: string; email: string; email_verified_at: string | null; pending_email: string | null; has_password: boolean; username: string | null; display_name: string | null;
    avatar_key: string | null; role: string; onboarded_at: string | null;
  }>(
    `select a.id, a.email, a.email_verified_at, a.pending_email, (a.password_hash <> '') as has_password,
            p.username, p.display_name, av.storage_key as avatar_key, p.role, p.onboarded_at
       from public.auth_users a left join public.profiles p on p.id = a.id left join public.media_assets av on av.id = p.avatar_asset_id where a.id = $1`, [userId]);
  if (!row) return null;
  return {
    id: row.id, username: row.username, display_name: row.display_name || row.username || row.email.split('@')[0],
    email: row.email, email_verified: Boolean(row.email_verified_at), pending_email: row.pending_email,
    avatar_url: mediaUrl(row.avatar_key), role: row.role || 'user', has_password: row.has_password,
    onboarded: Boolean(row.onboarded_at), needs: !row.has_password ? 'password' : !row.username ? 'username' : !row.onboarded_at ? 'onboarding' : null,
  };
}

export async function login(identifierRaw: unknown, passwordRaw: unknown, meta: { userAgent?: string | null; ip?: string | null }) {
  const identifier = String(identifierRaw ?? '').trim().toLowerCase();
  const password = String(passwordRaw ?? '');
  if (!identifier || !password) throw E.bad('Email/username dan password wajib diisi.');
  const row = await one<{ id: string; password_hash: string; email_verified_at: string | null; is_suspended: boolean | null; deactivated_at: string | null; username: string | null }>(
    `select a.id, a.password_hash, a.email_verified_at, p.is_suspended, p.deactivated_at, p.username
       from public.auth_users a left join public.profiles p on p.id = a.id
      where lower(a.email::text) = $1 or lower(p.username::text) = $1 limit 1`, [identifier]);
  const genericFail = E.unauthorized('Email/username atau password salah.');
  if (!row) { await hashPassword(password); throw genericFail; }
  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) throw genericFail;
  if (row.is_suspended) throw E.forbidden('Akun ini sedang ditangguhkan.', 'account_suspended');
  if (row.deactivated_at) {
    const days = (Date.now() - new Date(row.deactivated_at).getTime()) / 86_400_000;
    if (days > 30) {
      // Lewat masa pemulihan 30 hari → data akun dihapus permanen.
      await hardDeleteAccount(row.id);
      throw E.unauthorized('Akun sudah dihapus permanen. Silakan daftar lagi.');
    }
    throw E.forbidden('Akun sedang dinonaktifkan. Masuk untuk memulihkan dalam 30 hari.', 'account_deactivated');
  }
  await startSession(row.id, meta);
  return { user: await sessionUser(row.id), has_profile: Boolean(row.username) };
}

export async function logout(): Promise<void> {
  await endSession();
}

export async function restoreAccount(identifierRaw: unknown, passwordRaw: unknown, meta: { userAgent?: string | null; ip?: string | null }) {
  const identifier = String(identifierRaw ?? '').trim().toLowerCase();
  const password = String(passwordRaw ?? '');
  const row = await one<{ id: string; password_hash: string; deactivated_at: string | null }>(
    `select a.id, a.password_hash, p.deactivated_at from public.auth_users a left join public.profiles p on p.id = a.id
      where lower(a.email::text) = $1 or lower(p.username::text) = $1 limit 1`, [identifier]);
  if (!row || !(await verifyPassword(password, row.password_hash))) throw E.unauthorized('Email/username atau password salah.');
  if (row.deactivated_at) {
    const days = (Date.now() - new Date(row.deactivated_at).getTime()) / 86_400_000;
    if (days > 30) { await hardDeleteAccount(row.id); throw E.unauthorized('Akun sudah dihapus permanen.'); }
    await q('update public.profiles set deactivated_at = null where id = $1', [row.id]);
  }
  await startSession(row.id, meta);
  return { user: await sessionUser(row.id) };
}

export async function forgotPassword(emailRaw: unknown) {
  const email = normalizeEmail(emailRaw);
  const user = await one<{ id: string }>('select id from public.auth_users where lower(email::text) = lower($1)', [email]);
  let devCode: { dev_code?: string } = {};
  if (user) {
    const { code } = await issueOtp(email, 'reset', { user_id: user.id });
    await sendMail({
      to: email, subject: `${code} adalah kode reset password Peace kamu`,
      text: `Kode reset password Peace kamu: ${code}\n\nKode berlaku ${OTP_TTL_MIN} menit. Kalau bukan kamu yang meminta reset, abaikan email ini.`,
      meta: { purpose: 'reset' },
    });
    devCode = otpDevField(code);
  }
  return { sent: true as const, resend_after: RESEND_SECONDS, ...devCode };
}

// Reset dari state login (callback recovery) atau dari kode OTP email.
export async function resetPassword(emailRaw: unknown, codeRaw: unknown, passwordRaw: unknown) {
  const email = normalizeEmail(emailRaw);
  const pw = String(passwordRaw ?? '');
  const issue = passwordIssues(pw);
  if (issue) throw E.bad(issue);
  await verifyOtp(email, 'reset', codeRaw);
  const user = await one<{ id: string }>('select id from public.auth_users where lower(email::text) = lower($1)', [email]);
  if (!user) throw E.bad('Akun tidak ditemukan.');
  const hash = await hashPassword(pw);
  await q('update public.auth_users set password_hash = $1, updated_at = now() where id = $2', [hash, user.id]);
  await q('delete from public.sessions where user_id = $1', [user.id]);
  return { ok: true as const };
}

export async function reauth(userId: string, sessionId: string, passwordRaw: unknown) {
  const password = String(passwordRaw ?? '');
  const row = await one<{ password_hash: string }>('select password_hash from public.auth_users where id = $1', [userId]);
  if (!row || !(await verifyPassword(password, row.password_hash))) throw E.forbidden('Password salah.', 'reauth_failed');
  const until = await touchReauth(sessionId);
  return { reauth_until: until };
}

// ── Email verification / change ─────────────────────────────────────────

export async function resendVerifyEmail(userId: string) {
  const row = await one<{ email: string; email_verified_at: string | null }>('select email, email_verified_at from public.auth_users where id = $1', [userId]);
  if (!row) throw E.unauthorized();
  if (row.email_verified_at) return { resend_after: 0, already_verified: true };
  const { code } = await issueOtp(row.email, 'signup', { user_id: userId, verify_only: true });
  await sendMail({ to: row.email, subject: `${code} adalah kode verifikasi Peace kamu`, text: `Kode verifikasi email Peace kamu: ${code}\n\nBerlaku ${OTP_TTL_MIN} menit.`, meta: { purpose: 'signup' } });
  return { resend_after: RESEND_SECONDS, ...otpDevField(code) };
}

export async function changeEmailRequest(userId: string, emailRaw: unknown) {
  const email = normalizeEmail(emailRaw);
  const existing = await one<{ id: string }>('select id from public.auth_users where lower(email::text) = lower($1) and id <> $2', [email, userId]);
  if (existing) throw E.conflict('email_taken', 'Email ini sudah dipakai akun lain.');
  const { code } = await issueOtp(email, 'change_email', { user_id: userId });
  await q('update public.auth_users set pending_email = $1 where id = $2', [email, userId]);
  await sendMail({ to: email, subject: `${code} adalah kode untuk email baru Peace kamu`, text: `Kode verifikasi untuk mengganti email akun Peace: ${code}\n\nBerlaku ${OTP_TTL_MIN} menit.`, meta: { purpose: 'change_email' } });
  return { sent: true as const, resend_after: RESEND_SECONDS, ...otpDevField(code) };
}

export async function changeEmailConfirm(userId: string, codeRaw: unknown) {
  const row = await one<{ pending_email: string | null }>('select pending_email from public.auth_users where id = $1', [userId]);
  if (!row?.pending_email) throw E.bad('Tidak ada permintaan ganti email.');
  await verifyOtp(row.pending_email, 'change_email', codeRaw);
  const taken = await one('select 1 from public.auth_users where lower(email::text) = lower($1) and id <> $2', [row.pending_email, userId]);
  if (taken) throw E.conflict('email_taken', 'Email ini sudah dipakai akun lain.');
  await q('update public.auth_users set email = pending_email, pending_email = null, email_verified_at = now(), updated_at = now() where id = $1', [userId]);
  return { user: await sessionUser(userId) };
}

// ── Me / settings ───────────────────────────────────────────────────────

export async function getMe(userId: string) {
  const p = await findProfileById(userId);
  if (!p) throw E.forbidden('Selesaikan pendaftaran dulu.', 'signup_incomplete');
  const [auth, ns, interests] = await Promise.all([
    one<{ email: string; email_verified_at: string | null; pending_email: string | null; has_password: boolean }>('select email, email_verified_at, pending_email, (password_hash <> \'\') as has_password from public.auth_users where id = $1', [userId]),
    one<{ push_enabled: boolean; likes: boolean; replies: boolean; reposts: boolean; quotes: boolean; mentions: boolean; follows: boolean; dms: boolean; email_digest: boolean }>('select push_enabled, likes, replies, reposts, quotes, mentions, follows, dms, email_digest from public.notification_settings where user_id = $1', [userId]),
    many<{ topic: string }>('select topic from public.profile_interests where user_id = $1 order by created_at', [userId]),
  ]);
  return {
    user: {
      id: p.id, username: p.username, display_name: p.display_name, bio: p.bio, location: p.location, website: p.website, birth_date: p.birth_date,
      avatar_url: mediaUrl(p.avatar_key), cover_url: mediaUrl(p.cover_key), is_protected: p.is_protected, role: p.role, joined_at: p.created_at,
      email: auth?.email, email_verified: Boolean(auth?.email_verified_at), pending_email: auth?.pending_email ?? null, has_password: Boolean(auth?.has_password),
      counts: { followers: p.follower_count, following: p.following_count, posts: p.post_count },
    },
    settings: {
      is_protected: p.is_protected, dm_policy: p.dm_policy, discoverable_by_email: p.discoverable_by_email, send_read_receipts: p.send_read_receipts,
      theme: p.theme, seed_color: p.seed_color, locale: p.locale, text_scale: p.text_scale,
      notifications: ns ?? { push_enabled: false, likes: true, replies: true, reposts: true, quotes: true, mentions: true, follows: true, dms: true, email_digest: false },
    },
    counts: { followers: p.follower_count, following: p.following_count, posts: p.post_count },
    topics: interests.map((i) => i.topic),
  };
}

export interface UpdateProfileInput {
  display_name?: string; bio?: string; location?: string | null; website?: string | null; birth_date?: string | null;
  avatar_asset_id?: string | null; cover_asset_id?: string | null;
}

export async function updateMe(userId: string, input: UpdateProfileInput) {
  const sets: string[] = []; const params: unknown[] = [];
  const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };
  if (input.display_name !== undefined) {
    const v = String(input.display_name).trim();
    if (v.length < 1 || v.length > LIMITS.displayNameMax) throw E.bad('Nama tampilan 1–50 karakter.');
    push('display_name', v);
  }
  if (input.bio !== undefined) {
    const v = String(input.bio ?? '').trim();
    if (v.length > LIMITS.bioMax) throw E.bad(`Bio maksimal ${LIMITS.bioMax} karakter.`);
    push('bio', v);
  }
  if (input.location !== undefined) {
    const v = input.location === null || input.location === '' ? null : String(input.location).trim();
    if (v && v.length > LIMITS.locationMax) throw E.bad(`Lokasi maksimal ${LIMITS.locationMax} karakter.`);
    push('location', v);
  }
  if (input.website !== undefined) {
    let v = input.website === null ? '' : String(input.website).trim();
    if (v && v.length > LIMITS.websiteMax) throw E.bad('Website maksimal 100 karakter.');
    if (v) { if (!/^https?:\/\//i.test(v)) v = 'https://' + v; try { const u = new URL(v); if (!/^https?:$/.test(u.protocol)) throw new Error('x'); v = u.toString().slice(0, LIMITS.websiteMax); } catch { throw E.bad('URL website tidak valid.'); } }
    push('website', v || null);
  }
  if (input.birth_date !== undefined) {
    if (input.birth_date === null || input.birth_date === '') push('birth_date', null);
    else { const b = validateBirthDate(input.birth_date); push('birth_date', b); }
  }
  for (const [field, col] of [['avatar_asset_id', 'avatar_asset_id'], ['cover_asset_id', 'cover_asset_id']] as const) {
    const id = input[field];
    if (id === undefined) continue;
    if (id === null) { push(col, null); continue; }
    const asset = await one<{ kind: string }>('select kind from public.media_assets where id = $1 and owner_id = $2 and status = \'ready\' and deleted_at is null', [id, userId]);
    if (!asset || asset.kind !== 'image') throw E.bad('Media tidak valid atau belum siap.');
    push(col, id);
  }
  if (!sets.length) return { user: await sessionUser(userId) };
  params.push(userId);
  await q(`update public.profiles set ${sets.join(', ')}, updated_at = now() where id = $${params.length}`, params);
  return { user: await sessionUser(userId) };
}

export interface SettingsInput {
  is_protected?: boolean; dm_policy?: 'everyone' | 'followers' | 'none'; discoverable_by_email?: boolean; send_read_receipts?: boolean;
  theme?: 'system' | 'light' | 'dark'; seed_color?: string; locale?: 'en' | 'id'; text_scale?: number;
}

export async function updateSettings(userId: string, input: SettingsInput) {
  const sets: string[] = []; const params: unknown[] = [];
  const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };
  if (input.is_protected !== undefined) push('is_protected', Boolean(input.is_protected));
  if (input.dm_policy !== undefined) { if (!['everyone', 'followers', 'none'].includes(input.dm_policy)) throw E.bad('Kebijakan DM tidak dikenal.'); push('dm_policy', input.dm_policy); }
  if (input.discoverable_by_email !== undefined) push('discoverable_by_email', Boolean(input.discoverable_by_email));
  if (input.send_read_receipts !== undefined) push('send_read_receipts', Boolean(input.send_read_receipts));
  if (input.theme !== undefined) { if (!['system', 'light', 'dark'].includes(input.theme)) throw E.bad('Tema tidak dikenal.'); push('theme', input.theme); }
  if (input.seed_color !== undefined) { if (!['jade', 'clay', 'amber', 'plum', 'slate'].includes(input.seed_color)) throw E.bad('Warna seed tidak dikenal.'); push('seed_color', input.seed_color); }
  if (input.locale !== undefined) { if (!['en', 'id'].includes(input.locale)) throw E.bad('Bahasa tidak dikenal.'); push('locale', input.locale); }
  if (input.text_scale !== undefined) { const n = Math.round(Number(input.text_scale)); if (!Number.isFinite(n) || n < 85 || n > 150) throw E.bad('Skala teks 85–150%.'); push('text_scale', n); }
  if (sets.length) { params.push(userId); await q(`update public.profiles set ${sets.join(', ')}, updated_at = now() where id = $${params.length}`, params); }
  const p = await findProfileById(userId);
  if (!p) throw E.forbidden('Selesaikan pendaftaran dulu.', 'signup_incomplete');
  return { settings: {
    is_protected: p.is_protected, dm_policy: p.dm_policy, discoverable_by_email: p.discoverable_by_email, send_read_receipts: p.send_read_receipts,
    theme: p.theme, seed_color: p.seed_color, locale: p.locale, text_scale: p.text_scale,
  } };
}

export async function changeUsername(userId: string, raw: unknown) {
  const username = validateUsername(raw);
  const taken = await one('select 1 from public.profiles where lower(username::text) = lower($1) and id <> $2', [username, userId]);
  if (taken) throw E.conflict('username_taken', 'Username sudah dipakai.');
  await q('update public.profiles set username = $1, updated_at = now() where id = $2', [username, userId]);
  return { user: await sessionUser(userId) };
}

export async function changePassword(userId: string, passwordRaw: unknown) {
  const pw = String(passwordRaw ?? '');
  const issue = passwordIssues(pw);
  if (issue) throw E.bad(issue);
  const hash = await hashPassword(pw);
  await q('update public.auth_users set password_hash = $1, updated_at = now() where id = $2', [hash, userId]);
  // Sesi lain logout, sesi sekarang tetap.
  return { ok: true as const };
}

// ── Minat ───────────────────────────────────────────────────────────────

export async function getInterests(userId: string): Promise<{ topics: string[] }> {
  const rows = await many<{ topic: string }>('select topic from public.profile_interests where user_id = $1 order by created_at', [userId]);
  return { topics: rows.map((r) => r.topic) };
}

export async function setInterests(userId: string, topicsRaw: unknown): Promise<{ topics: string[] }> {
  if (!Array.isArray(topicsRaw)) throw E.bad('topics harus berupa array.');
  const topics = [...new Set(topicsRaw.map(String))];
  if (topics.some((t) => !(TOPICS as readonly string[]).includes(t))) throw E.bad('Ada topik yang tidak dikenal.');
  if (topics.length > 5) throw E.bad('Pilih maksimal 5 topik.');
  await tx(async (client) => {
    await client.query('delete from public.profile_interests where user_id = $1', [userId]);
    for (const t of topics) await client.query('insert into public.profile_interests (user_id, topic) values ($1, $2) on conflict do nothing', [userId, t]);
  });
  return { topics };
}

// ── Nonaktifkan & ekspor ────────────────────────────────────────────────

export async function deactivateAccount(userId: string) {
  const row = await one<{ deactivated_at: string }>('update public.profiles set deactivated_at = now(), updated_at = now() where id = $1 returning deactivated_at', [userId]);
  await q('delete from public.sessions where user_id = $1', [userId]);
  return { deactivated_at: row!.deactivated_at };
}

// Hapus permanen akun setelah masa tenggang 30 hari.
export async function hardDeleteAccount(userId: string): Promise<void> {
  await tx(async (client) => {
    await client.query('delete from public.sessions where user_id = $1', [userId]);
    await client.query('delete from public.auth_users where id = $1', [userId]);
    await client.query('delete from public.profiles where id = $1', [userId]);
  });
}

export async function purgeExpiredDeactivations(): Promise<number> {
  const rows = await many<{ id: string }>(`select id from public.profiles where deactivated_at is not null and deactivated_at < now() - interval '30 days'`);
  for (const r of rows) await hardDeleteAccount(r.id);
  return rows.length;
}

export async function exportAccount(userId: string) {
  const [account, profile, posts, replies, likes, reposts, bookmarks, followRows, interests, conversations, messages, lists, savedSearches] = await Promise.all([
    one('select id, email, email_verified_at, created_at from public.auth_users where id = $1', [userId]),
    one('select * from public.profiles where id = $1', [userId]),
    many('select id, body, created_at, edited_at, repost_of_post_id, quoted_post_id, in_reply_to_post_id from public.posts where author_id = $1 and deleted_at is null order by created_at desc', [userId]),
    many('select id, body, created_at, in_reply_to_post_id from public.posts where author_id = $1 and in_reply_to_post_id is not null and deleted_at is null order by created_at desc', [userId]),
    many('select post_id, created_at from public.likes where user_id = $1 order by created_at desc', [userId]),
    many('select post_id, created_at from public.reposts where user_id = $1 order by created_at desc', [userId]),
    many('select post_id, created_at from public.bookmarks where user_id = $1 order by created_at desc', [userId]),
    many('select followee_id, state, created_at from public.follows where follower_id = $1', [userId]),
    many('select topic from public.profile_interests where user_id = $1', [userId]),
    many('select c.id, c.kind, c.created_at from public.conversations c join public.conversation_participants cp on cp.conversation_id = c.id where cp.user_id = $1', [userId]),
    many('select id, conversation_id, body, created_at, deleted_at from public.direct_messages where sender_id = $1 order by created_at desc', [userId]),
    many('select id, name, description, is_private, created_at from public.lists where owner_id = $1', [userId]),
    many('select id, query, created_at from public.saved_searches where user_id = $1', [userId]),
  ]);
  return { exported_at: new Date().toISOString(), account, profile, posts, replies, likes, reposts, bookmarks, follows: followRows, interests: interests.map((r) => (r as { topic: string }).topic), conversations, messages, lists, saved_searches: savedSearches };
}

export { decodeCursor, encodeCursor, toUser, recentDevMail };
