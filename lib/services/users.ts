import { many, one, q, tx } from '../db';
import { E } from '../http';
import { decodeCursor, encodeCursor } from '../token';
import { env } from '../env';
import { mediaUrl } from './media';

export const NIL = '00000000-0000-0000-0000-000000000000';

export interface UserSummary { id: string; username: string; display_name: string; avatar_url: string | null; is_protected: boolean }

export interface ProfileRow {
  id: string; username: string; display_name: string; bio: string; location: string | null; website: string | null; birth_date: string | null;
  is_protected: boolean; is_suspended: boolean; deactivated_at: string | null; role: string; dm_policy: string; discoverable_by_email: boolean;
  send_read_receipts: boolean; theme: string; seed_color: string; locale: 'en' | 'id'; text_scale: number;
  follower_count: number; following_count: number; post_count: number; onboarded_at: string | null; created_at: string; updated_at: string;
  avatar_asset_id: string | null; cover_asset_id: string | null; avatar_key: string | null; cover_key: string | null;
}

export const PROFILE_SELECT = `
  select p.*, av.storage_key as avatar_key, cv.storage_key as cover_key
    from public.profiles p
    left join public.media_assets av on av.id = p.avatar_asset_id
    left join public.media_assets cv on cv.id = p.cover_asset_id`;

export function toUser(r: { id: string; username: string; display_name: string; avatar_key?: string | null; is_protected?: boolean | null; avatar_url?: string | null }): UserSummary {
  return {
    id: r.id, username: r.username, display_name: r.display_name,
    avatar_url: r.avatar_url !== undefined ? r.avatar_url : mediaUrl(r.avatar_key ?? null),
    is_protected: Boolean(r.is_protected),
  };
}

export async function findProfile(username: string): Promise<ProfileRow | null> {
  if (!/^[A-Za-z0-9_]{1,15}$/.test(username)) return null;
  return one<ProfileRow>(`${PROFILE_SELECT} where p.username = $1`, [username]);
}

export async function findProfileById(id: string): Promise<ProfileRow | null> {
  return one<ProfileRow>(`${PROFILE_SELECT} where p.id = $1`, [id]);
}

export async function requireProfile(username: string): Promise<ProfileRow> {
  const p = await findProfile(username);
  if (!p || p.deactivated_at) throw E.notFound('Akun tidak ditemukan.');
  return p;
}

export function isFollowingAccepted(a: string, b: string): Promise<boolean> {
  return one(`select 1 from public.follows where follower_id = $1 and followee_id = $2 and state = 'accepted'`, [a, b]).then(Boolean);
}

export function hasBlockBetween(a: string, b: string): Promise<boolean> {
  return one(`select 1 from public.blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)`, [a, b]).then(Boolean);
}

export interface ViewerState { following: 'none' | 'accepted' | 'pending'; follows_you: boolean; blocked: boolean; muted: boolean; is_self: boolean }

export async function viewerStateFor(target: ProfileRow, viewerId: string | null): Promise<ViewerState> {
  if (!viewerId) return { following: 'none', follows_you: false, blocked: false, muted: false, is_self: false };
  if (viewerId === target.id) return { following: 'none', follows_you: false, blocked: false, muted: false, is_self: true };
  const row = await one<{ following: string | null; follows_you: boolean; blocked: boolean; muted: boolean }>(
    `select (select state from public.follows where follower_id = $1 and followee_id = $2) as following,
            exists(select 1 from public.follows where follower_id = $2 and followee_id = $1 and state = 'accepted') as follows_you,
            exists(select 1 from public.blocks where blocker_id = $1 and blocked_id = $2) as blocked,
            exists(select 1 from public.mutes where muter_id = $1 and muted_id = $2 and (expires_at is null or expires_at > now())) as muted`,
    [viewerId, target.id],
  );
  return { following: (row?.following as ViewerState['following']) ?? 'none', follows_you: Boolean(row?.follows_you), blocked: Boolean(row?.blocked), muted: Boolean(row?.muted), is_self: false };
}

export async function canViewProfile(target: ProfileRow, viewerId: string | null): Promise<boolean> {
  if (viewerId === target.id) return true;
  if (!target.is_protected) return true;
  if (!viewerId) return false;
  return isFollowingAccepted(viewerId, target.id);
}

export async function getProfileView(username: string, viewerId: string | null) {
  const p = await requireProfile(username);
  const state = await viewerStateFor(p, viewerId);
  const [profile] = await Promise.all([serializeProfile(p, viewerId), Promise.resolve()]);
  return { profile, viewer_state: state };
}

export async function serializeProfile(p: ProfileRow, viewerId: string | null) {
  const canSeeBirth = viewerId === p.id;
  return {
    id: p.id, username: p.username, display_name: p.display_name, bio: p.bio,
    location: p.location, website: p.website, birth_date: canSeeBirth ? p.birth_date : undefined,
    joined_at: p.created_at, avatar_url: mediaUrl(p.avatar_key), cover_url: mediaUrl(p.cover_key),
    is_protected: p.is_protected,
    counts: { followers: p.follower_count, following: p.following_count, posts: p.post_count },
    can_view_posts: await canViewProfile(p, viewerId),
  };
}

// ── Follow ──────────────────────────────────────────────────────────────
export async function followUser(viewerId: string, username: string): Promise<{ state: 'accepted' | 'pending' }> {
  const target = await requireProfile(username);
  if (target.id === viewerId) throw E.bad('Tidak bisa follow diri sendiri.');
  if (await hasBlockBetween(viewerId, target.id)) throw E.forbidden('Tidak bisa follow akun ini.', 'blocked');
  const state: 'accepted' | 'pending' = target.is_protected ? 'pending' : 'accepted';
  const existing = await one<{ state: string }>('select state from public.follows where follower_id = $1 and followee_id = $2', [viewerId, target.id]);
  if (existing) return { state: existing.state as 'accepted' | 'pending' };
  await q('insert into public.follows (follower_id, followee_id, state, accepted_at) values ($1, $2, $3, case when $3 = \'accepted\' then now() else null end) on conflict do nothing', [viewerId, target.id, state]);
  const row = await one<{ state: 'accepted' | 'pending' }>('select state from public.follows where follower_id = $1 and followee_id = $2', [viewerId, target.id]);
  return { state: row?.state ?? state };
}

export async function unfollowUser(viewerId: string, username: string): Promise<void> {
  const target = await requireProfile(username);
  await q('delete from public.follows where follower_id = $1 and followee_id = $2', [viewerId, target.id]);
}

interface FollowCursor { t: string; u: string; [k: string]: unknown }

export async function listFollowRequests(viewerId: string, cursor: string | null, limit: number) {
  const c = cursor ? decodeCursor<FollowCursor>(cursor, env.cursorSecret) : null;
  const rows = await many<{ id: string; username: string; display_name: string; avatar_key: string | null; is_protected: boolean; created_at: string; state: string }>(
    `select p.id, p.username, p.display_name, av.storage_key as avatar_key, p.is_protected, f.created_at, f.state
       from public.follows f join public.profiles p on p.id = f.follower_id
       left join public.media_assets av on av.id = p.avatar_asset_id
      where f.followee_id = $1 and f.state = 'pending'
        and ($2::timestamptz is null or (f.created_at, f.follower_id) < ($2, $3::uuid))
      order by f.created_at desc, f.follower_id desc limit $4`,
    [viewerId, c?.t ?? null, c?.u ?? NIL, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  return {
    items: page.map((r) => ({ user: toUser(r), requested_at: r.created_at })),
    next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].created_at, u: page[page.length - 1].id }, env.cursorSecret) : null,
  };
}

export async function respondFollowRequest(viewerId: string, username: string, accept: boolean): Promise<void> {
  const target = await findProfile(username);
  if (!target) throw E.notFound('Permintaan tidak ditemukan.');
  if (accept) {
    const res = await q(`update public.follows set state = 'accepted' where follower_id = $1 and followee_id = $2 and state = 'pending'`, [target.id, viewerId]);
    if (!res.rowCount) throw E.notFound('Permintaan tidak ditemukan.');
  } else {
    await q(`delete from public.follows where follower_id = $1 and followee_id = $2 and state = 'pending'`, [target.id, viewerId]);
  }
}

export async function listFollowers(username: string, kind: 'followers' | 'following', viewerId: string | null, cursor: string | null, limit: number, searchQ: string | null) {
  const target = await requireProfile(username);
  if (!(await canViewProfile(target, viewerId))) throw E.forbidden('Akun ini privat.', 'private_account');
  if (viewerId && viewerId !== target.id && (await hasBlockBetween(viewerId, target.id))) throw E.forbidden('Tidak tersedia.', 'blocked');
  const c = cursor ? decodeCursor<FollowCursor>(cursor, env.cursorSecret) : null;
  const joinCol = kind === 'followers' ? 'f.follower_id' : 'f.followee_id';
  const whereCol = kind === 'followers' ? 'f.followee_id' : 'f.follower_id';
  const v = viewerId ?? NIL;
  const rows = await many<{ id: string; username: string; display_name: string; avatar_key: string | null; is_protected: boolean; created_at: string; followed_by_viewer: boolean }>(
    `select p.id, p.username, p.display_name, av.storage_key as avatar_key, p.is_protected, f.created_at,
            exists(select 1 from public.follows me where me.follower_id = $5 and me.followee_id = p.id and me.state = 'accepted') as followed_by_viewer
       from public.follows f join public.profiles p on p.id = ${joinCol}
       left join public.media_assets av on av.id = p.avatar_asset_id
      where f.${whereCol} = $1 and f.state = 'accepted' and p.deactivated_at is null
        and ($2::timestamptz is null or (f.created_at, ${joinCol}) < ($2, $3::uuid))
        and ($4::text is null or p.username ilike $4 || '%' or p.display_name ilike '%' || $4 || '%')
        and not exists (select 1 from public.blocks b where (b.blocker_id = $5 and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = $5))
      order by f.created_at desc, ${joinCol} desc limit $6`,
    [target.id, c?.t ?? null, c?.u ?? NIL, searchQ, v, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  return {
    items: page.map((r) => ({ ...toUser(r), followed_by_viewer: r.followed_by_viewer })),
    next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].created_at, u: page[page.length - 1].id }, env.cursorSecret) : null,
  };
}

// ── Block / mute ────────────────────────────────────────────────────────
export async function blockUser(viewerId: string, username: string): Promise<void> {
  const target = await requireProfile(username);
  if (target.id === viewerId) throw E.bad('Tidak bisa memblokir diri sendiri.');
  await q('insert into public.blocks (blocker_id, blocked_id) values ($1, $2) on conflict do nothing', [viewerId, target.id]);
  await q('delete from public.mutes where muter_id = $1 and muted_id = $2', [viewerId, target.id]);
  // Sembunyikan percakapan langsung dari sisi pemblokir.
  await q(
    `update public.conversation_participants cp set request_state = 'hidden', unread_count = 0
      from public.conversations c
     where cp.conversation_id = c.id and cp.user_id = $1 and c.kind = 'direct' and c.dm_key like '%' || $2::text || '%'`,
    [viewerId, target.id],
  );
}

export async function unblockUser(viewerId: string, username: string): Promise<void> {
  const target = await requireProfile(username);
  await q('delete from public.blocks where blocker_id = $1 and blocked_id = $2', [viewerId, target.id]);
  await q(`update public.conversation_participants cp set request_state = 'inbox' from public.conversations c where cp.conversation_id = c.id and cp.user_id = $1 and c.dm_key is not null and cp.request_state = 'hidden' and exists (select 1 from public.conversation_participants o where o.conversation_id = c.id and o.user_id = $2)`, [viewerId, target.id]);
}

export async function muteUser(viewerId: string, username: string, durationMinutes: number | null, muteNotifications: boolean): Promise<{ muted_until: string | null }> {
  const target = await requireProfile(username);
  if (target.id === viewerId) throw E.bad('Tidak bisa membisukan diri sendiri.');
  const expires = durationMinutes ? new Date(Date.now() + durationMinutes * 60_000).toISOString() : null;
  await q(
    `insert into public.mutes (muter_id, muted_id, mute_notifications, expires_at) values ($1, $2, $3, $4)
     on conflict (muter_id, muted_id) do update set mute_notifications = excluded.mute_notifications, expires_at = excluded.expires_at`,
    [viewerId, target.id, muteNotifications, expires],
  );
  return { muted_until: expires };
}

export async function unmuteUser(viewerId: string, username: string): Promise<void> {
  const target = await requireProfile(username);
  await q('delete from public.mutes where muter_id = $1 and muted_id = $2', [viewerId, target.id]);
}

export async function listMutes(viewerId: string, cursor: string | null, limit: number) {
  const c = cursor ? decodeCursor<FollowCursor>(cursor, env.cursorSecret) : null;
  const rows = await many<{ id: string; username: string; display_name: string; avatar_key: string | null; is_protected: boolean; created_at: string; expires_at: string | null }>(
    `select p.id, p.username, p.display_name, av.storage_key as avatar_key, p.is_protected, m.created_at, m.expires_at
       from public.mutes m join public.profiles p on p.id = m.muted_id
       left join public.media_assets av on av.id = p.avatar_asset_id
      where m.muter_id = $1 and (m.expires_at is null or m.expires_at > now())
        and ($2::timestamptz is null or (m.created_at, m.muted_id) < ($3::timestamptz, $4::uuid))
      order by m.created_at desc, m.muted_id desc limit $5`,
    [viewerId, c?.t ?? null, c?.t ?? null, c?.u ?? NIL, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  return {
    items: page.map((r) => ({ ...toUser(r), muted_at: r.created_at, muted_until: r.expires_at })),
    next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].created_at, u: page[page.length - 1].id }, env.cursorSecret) : null,
  };
}

export async function listBlocks(viewerId: string, cursor: string | null, limit: number) {
  const c = cursor ? decodeCursor<FollowCursor>(cursor, env.cursorSecret) : null;
  const rows = await many<{ id: string; username: string; display_name: string; avatar_key: string | null; is_protected: boolean; created_at: string }>(
    `select p.id, p.username, p.display_name, av.storage_key as avatar_key, p.is_protected, b.created_at
       from public.blocks b join public.profiles p on p.id = b.blocked_id
       left join public.media_assets av on av.id = p.avatar_asset_id
      where b.blocker_id = $1 and ($2::timestamptz is null or (b.created_at, b.blocked_id) < ($2, $3::uuid))
      order by b.created_at desc, b.blocked_id desc limit $4`,
    [viewerId, c?.t ?? null, c?.u ?? NIL, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  return {
    items: page.map((r) => ({ ...toUser(r), blocked_at: r.created_at })),
    next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].created_at, u: page[page.length - 1].id }, env.cursorSecret) : null,
  };
}

// ── Saran akun ──────────────────────────────────────────────────────────
export async function suggestUsers(viewerId: string | null, limit: number, opts: { excludeIds?: string[] } = {}) {
  const v = viewerId ?? NIL;
  const rows = await many<{ id: string; username: string; display_name: string; avatar_key: string | null; is_protected: boolean; bio: string; follower_count: number; mutual: number; reason: string }>(
    `select p.id, p.username, p.display_name, av.storage_key as avatar_key, p.is_protected, p.bio, p.follower_count,
            (select count(*) from public.follows f1 join public.follows f2 on f2.followee_id = f1.followee_id
              where f1.follower_id = p.id and f1.state = 'accepted' and f2.follower_id = $1 and f2.state = 'accepted') as mutual,
            case when exists (select 1 from public.profile_interests i join public.post_tags t on t.tag = i.topic::text and t.post_id in (select id from public.posts where author_id = p.id))
                 then 'interest' when exists (select 1 from public.follows f1 join public.follows f2 on f2.followee_id = f1.followee_id where f1.follower_id = p.id and f1.state = 'accepted' and f2.follower_id = $1 and f2.state = 'accepted') then 'mutual' else 'popular' end as reason
       from public.profiles p
       left join public.media_assets av on av.id = p.avatar_asset_id
      where p.id <> $1 and p.deactivated_at is null and not p.is_suspended
        and not exists (select 1 from public.follows f where f.follower_id = $1 and f.followee_id = p.id)
        and not exists (select 1 from public.blocks b where (b.blocker_id = $1 and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = $1))
        and not exists (select 1 from public.mutes m where m.muter_id = $1 and m.muted_id = p.id)
        and not (p.id = any($3::uuid[]))
      order by (mutual * 8 + p.follower_count * 0.05 + (case when exists (select 1 from public.profile_interests i where i.user_id = $1 and i.topic::text in (select tag::text from public.post_tags t where t.post_id in (select id from public.posts where author_id = p.id))) then 6 else 0 end)) desc, p.follower_count desc, p.created_at desc
      limit $2`,
    [v, limit, opts.excludeIds ?? []],
  );
  return rows.map((r) => ({ ...toUser(r), bio: r.bio, follower_count: r.follower_count, mutual_count: r.mutual, reason: r.reason }));
}

export async function getMutualCount(a: string, b: string): Promise<number> {
  const row = await one<{ n: number }>(
    `select count(*)::int as n from public.follows f1 join public.follows f2 on f2.followee_id = f1.followee_id
      where f1.follower_id = $1 and f2.follower_id = $2 and f1.state = 'accepted' and f2.state = 'accepted'`,
    [a, b],
  );
  return row?.n ?? 0;
}

export async function getFollowingIds(viewerId: string): Promise<Set<string>> {
  const rows = await many<{ followee_id: string }>(`select followee_id from public.follows where follower_id = $1 and state = 'accepted'`, [viewerId]);
  return new Set(rows.map((r) => r.followee_id));
}

export { tx };
