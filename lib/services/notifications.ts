import { many, one, q } from '../db';
import { env } from '../env';
import { E } from '../http';
import { decodeCursor, encodeCursor } from '../token';
import { hydratePosts, type PostDbRow, type PostView } from './posts';
import { NIL, toUser, type UserSummary } from './users';

export interface NotificationItem {
  group_key: string; type: string; created_at: string; count: number; unread: boolean; latest_id: string;
  actors: UserSummary[]; post_id: string | null; post: PostView | null; last_actor: UserSummary | null;
}

export async function listNotifications(viewerId: string, tab: 'all' | 'mentions', cursor: string | null, limit: number) {
  const c = cursor ? decodeCursor<{ t: string; g: string }>(cursor, env.cursorSecret) : null;
  const typeFilter = tab === 'mentions' ? `and n.type in ('mention','reply','quote')` : '';
  const rows = await many<{ group_key: string; created_at: string; group_count: number; unread: boolean; actor_ids: string[]; post_id: string | null; type: string; latest_id: string }>(
    `select n.group_key, max(n.created_at) as created_at, count(*)::int as group_count, bool_or(n.read_at is null) as unread,
            (array_agg(n.actor_id order by n.created_at desc))[1:3] as actor_ids,
            (array_agg(n.post_id order by n.created_at desc))[1] as post_id,
            (array_agg(n.type order by n.created_at desc))[1] as type,
            max(n.id::text) as latest_id
       from public.notifications n
      where n.recipient_id = $1 ${typeFilter}
      group by n.group_key
     having ($2::timestamptz is null or (max(n.created_at), n.group_key) < ($2, $3))
      order by max(n.created_at) desc, n.group_key desc
      limit $4`,
    [viewerId, c?.t ?? null, c?.g ?? '', limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const actorIds = [...new Set(page.flatMap((r) => r.actor_ids || []).filter(Boolean))];
  const actors = actorIds.length
    ? await many<{ id: string; username: string; display_name: string; avatar_key: string | null; is_protected: boolean }>(
        `select p.id, p.username, p.display_name, av.storage_key as avatar_key, p.is_protected from public.profiles p left join public.media_assets av on av.id = p.avatar_asset_id where p.id = any($1::uuid[])`, [actorIds])
    : [];
  const actorMap = new Map(actors.map((a) => [a.id, toUser(a)]));
  const postIds = [...new Set(page.map((r) => r.post_id).filter((x): x is string => Boolean(x)))];
  const postRows = postIds.length ? await many<PostDbRow & { id: string }>(
    `select p.id, p.author_id, p.body, p.conversation_id, p.in_reply_to_post_id, p.quoted_post_id, p.reply_scope, p.is_pinned, p.edit_count, p.edited_at, p.created_at, p.updated_at, p.deleted_at,
            a.username as author_username, a.display_name as author_display_name, av.storage_key as author_avatar_key, a.is_protected as author_protected,
            m.reply_count, m.repost_count, m.quote_count, m.like_count, m.bookmark_count, m.view_count
       from public.posts p join public.profiles a on a.id = p.author_id left join public.media_assets av on av.id = a.avatar_asset_id join public.post_metrics m on m.post_id = p.id
      where p.id = any($1::uuid[])`, [postIds]) : [];
  // Notifikasi untuk post yang sudah dihapus tidak menampilkan isi post (soft delete → tampil sebagai null).
  const visibleRows = postRows.filter((r) => !r.deleted_at);
  const postViews = visibleRows.length ? await hydratePosts(visibleRows, viewerId) : [];
  const postMap = new Map(postViews.map((p) => [p.id, p]));

  const items: NotificationItem[] = page.map((r) => ({
    group_key: r.group_key, type: r.type, created_at: r.created_at, count: r.group_count, unread: r.unread, latest_id: r.latest_id,
    actors: (r.actor_ids || []).map((id) => actorMap.get(id)).filter((u): u is UserSummary => Boolean(u)),
    last_actor: actorMap.get((r.actor_ids || [])[0]) ?? null,
    post_id: r.post_id, post: r.post_id ? postMap.get(r.post_id) ?? null : null,
  }));
  const last = page[page.length - 1];
  return { items, next_cursor: hasMore && last ? encodeCursor({ t: last.created_at, g: last.group_key }, env.cursorSecret) : null };
}

export async function unreadNotificationCount(viewerId: string): Promise<number> {
  const row = await one<{ n: number }>('select count(*)::int as n from public.notifications where recipient_id = $1 and read_at is null', [viewerId]);
  return row?.n ?? 0;
}

export async function markNotificationsRead(viewerId: string, upToId: string | null): Promise<number> {
  if (!upToId) {
    const res = await q('update public.notifications set read_at = now() where recipient_id = $1 and read_at is null', [viewerId]);
    return res.rowCount ?? 0;
  }
  const target = await one<{ id: string }>('select id from public.notifications where id = $1 and recipient_id = $2', [upToId, viewerId]);
  if (!target) throw E.notFound('Notifikasi tidak ditemukan.');
  const res = await q(
    `update public.notifications n set read_at = now()
      where n.recipient_id = $1 and n.read_at is null
        and (n.created_at, n.id) <= (select t.created_at, t.id from public.notifications t where t.id = $2)`,
    [viewerId, upToId],
  );
  return res.rowCount ?? 0;
}

export async function getNotificationSettings(viewerId: string) {
  const row = await one<{ push_enabled: boolean; likes: boolean; replies: boolean; reposts: boolean; quotes: boolean; mentions: boolean; follows: boolean; dms: boolean; email_digest: boolean }>(
    'select push_enabled, likes, replies, reposts, quotes, mentions, follows, dms, email_digest from public.notification_settings where user_id = $1', [viewerId]);
  return row ?? { push_enabled: false, likes: true, replies: true, reposts: true, quotes: true, mentions: true, follows: true, dms: true, email_digest: false };
}

export async function updateNotificationSettings(viewerId: string, patch: Record<string, boolean>): Promise<Record<string, boolean>> {
  const cur = await getNotificationSettings(viewerId);
  const allowed = ['push_enabled', 'likes', 'replies', 'reposts', 'quotes', 'mentions', 'follows', 'dms', 'email_digest'] as const;
  const next: Record<string, boolean> = { ...cur };
  for (const k of allowed) if (typeof patch[k] === 'boolean') next[k] = patch[k];
  await q(
    `insert into public.notification_settings (user_id, push_enabled, likes, replies, reposts, quotes, mentions, follows, dms, email_digest, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
     on conflict (user_id) do update set push_enabled = excluded.push_enabled, likes = excluded.likes, replies = excluded.replies, reposts = excluded.reposts,
       quotes = excluded.quotes, mentions = excluded.mentions, follows = excluded.follows, dms = excluded.dms, email_digest = excluded.email_digest, updated_at = now()`,
    [viewerId, next.push_enabled, next.likes, next.replies, next.reposts, next.quotes, next.mentions, next.follows, next.dms, next.email_digest],
  );
  return next;
}

export { NIL };
