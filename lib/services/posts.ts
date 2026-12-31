import type { PoolClient } from 'pg';
import { many, one, q, tx } from '../db';
import { env } from '../env';
import { E } from '../http';
import { decodeCursor, encodeCursor } from '../token';
import { extractHashtags, extractMentions } from '../utils';
import { assetUrls, type MediaAssetRow } from './media';
import { canViewProfile, findProfile, NIL, requireProfile, toUser, type UserSummary } from './users';

export type ReplyScope = 'anyone' | 'following' | 'mentioned';

export interface PostItemInput {
  body: string;
  media_ids?: string[];
  alt_texts?: string[];
  poll?: { options: string[]; duration_minutes: number } | null;
  quoted_post_id?: string | null;
  in_reply_to_post_id?: string | null;
  reply_scope?: ReplyScope;
}

export interface PostDbRow {
  id: string; author_id: string; body: string; conversation_id: string | null; in_reply_to_post_id: string | null; quoted_post_id: string | null;
  reply_scope: ReplyScope; is_pinned: boolean; edit_count: number; edited_at: string | null; created_at: string; updated_at: string; deleted_at: string | null;
  author_username: string; author_display_name: string; author_avatar_key: string | null; author_protected: boolean;
  reply_count: number; repost_count: number; quote_count: number; like_count: number; bookmark_count: number; view_count: number;
  sort_at?: string; item_key?: string; reposter_id?: string | null; reposted_at?: string | null;
}

export interface MediaView { id: string; kind: 'image' | 'video'; url: string | null; thumb_url: string | null; orig_url: string | null; width: number | null; height: number | null; duration_ms: number | null; blur_hash: string | null; alt_text: string | null; mime_type: string }

export interface PollView { id: string; ends_at: string; total_votes: number; is_ended: boolean; viewer_vote: string | null; options: { id: string; label: string; votes: number; percent: number }[] }

export interface PostView {
  id: string; author: UserSummary; body: string; created_at: string; edited_at: string | null; edit_count: number; is_pinned: boolean;
  reply_scope: ReplyScope; in_reply_to_post_id: string | null; quoted_post_id: string | null; conversation_id: string | null;
  media: MediaView[]; poll: PollView | null; quoted_post: PostView | null;
  metrics: { reply_count: number; repost_count: number; quote_count: number; like_count: number; bookmark_count: number; view_count: number };
  viewer_state: { liked: boolean; reposted: boolean; bookmarked: boolean };
}

export const POST_SELECT = `
  select p.id, p.author_id, p.body, p.conversation_id, p.in_reply_to_post_id, p.quoted_post_id, p.reply_scope, p.is_pinned, p.edit_count,
         p.edited_at, p.created_at, p.updated_at, p.deleted_at,
         a.username as author_username, a.display_name as author_display_name, av.storage_key as author_avatar_key, a.is_protected as author_protected,
         m.reply_count, m.repost_count, m.quote_count, m.like_count, m.bookmark_count, m.view_count
    from public.posts p
    join public.profiles a on a.id = p.author_id
    left join public.media_assets av on av.id = a.avatar_asset_id
    join public.post_metrics m on m.post_id = p.id`;

// Fragmen visibilitas. $v = uuid viewer (NIL untuk guest).
export function visibleSql(v: string): string {
  return `not exists (select 1 from public.blocks bx where (bx.blocker_id = ${v} and bx.blocked_id = p.author_id) or (bx.blocker_id = p.author_id and bx.blocked_id = ${v}))
      and a.deactivated_at is null
      and (not a.is_protected or p.author_id = ${v} or exists (select 1 from public.follows fx where fx.follower_id = ${v} and fx.followee_id = p.author_id and fx.state = 'accepted'))`;
}

export function notMutedSql(v: string): string {
  return `not exists (select 1 from public.mutes mu where mu.muter_id = ${v} and mu.muted_id = p.author_id and (mu.expires_at is null or mu.expires_at > now()))`;
}

function respondVisibility(viewerId: string | null): string {
  return visibleSql(viewerId ?? NIL);
}

export async function hydratePosts(rows: PostDbRow[], viewerId: string | null, depth = 0): Promise<PostView[]> {
  if (rows.length === 0) return [];
  const v = viewerId ?? NIL;
  const ids = [...new Set(rows.map((r) => r.id))];

  const refIds = [...new Set(rows.map((r) => r.quoted_post_id).filter((x): x is string => Boolean(x)))];
  const missingRefIds = refIds.filter((id) => !rows.some((r) => r.id === id));

  const [states, mediaRows, pollRows, quotedFetched] = await Promise.all([
    viewerId
      ? q<{ post_id: string; liked: boolean; reposted: boolean; bookmarked: boolean }>(
          `select p.id as post_id,
                  exists(select 1 from public.likes l where l.post_id = p.id and l.user_id = $2) as liked,
                  exists(select 1 from public.reposts r where r.post_id = p.id and r.user_id = $2) as reposted,
                  exists(select 1 from public.bookmarks b where b.post_id = p.id and b.user_id = $2) as bookmarked
             from unnest($1::uuid[]) as p(id)`, [ids, viewerId])
      : Promise.resolve({ rows: [] as { post_id: string; liked: boolean; reposted: boolean; bookmarked: boolean }[] }),
    q<MediaAssetRow & { post_id: string; position: number; alt_text: string | null; asset_id: string }>(
      `select pm.post_id, pm.position, pm.alt_text, ma.* from public.post_media pm join public.media_assets ma on ma.id = pm.asset_id
        where pm.post_id = any($1::uuid[]) order by pm.post_id, pm.position`, [ids]),
    q<{ id: string; post_id: string; ends_at: string; total_votes: number; option_id: string; label: string; votes: number; position: number; viewer_vote: string | null }>(
      `select p.id, p.post_id, p.ends_at, p.total_votes, o.id as option_id, o.label, o.vote_count as votes, o.position,
              (select option_id from public.poll_votes pv where pv.poll_id = p.id and pv.user_id = $2) as viewer_vote
         from public.polls p join public.poll_options o on o.poll_id = p.id where p.post_id = any($1::uuid[]) order by p.id, o.position`, [ids, v]),
    depth < 2 && missingRefIds.length
      ? q<PostDbRow>(`${POST_SELECT} where p.id = any($1::uuid[]) and p.deleted_at is null and ${visibleSql(v)}`, [missingRefIds])
      : Promise.resolve({ rows: [] as PostDbRow[] }),
  ]);
  const quotedViews = quotedFetched.rows.length ? await hydratePosts(quotedFetched.rows, viewerId, depth + 1) : [];
  const quotedMap = new Map<string, PostView>();
  for (const qp of quotedViews) quotedMap.set(qp.id, qp);

  const stateMap = new Map(states.rows.map((s) => [s.post_id, s]));
  const mediaMap = new Map<string, MediaView[]>();
  for (const m of mediaRows.rows) {
    const urls = assetUrls(m);
    const list = mediaMap.get(m.post_id) ?? [];
    list.push({ id: m.id, kind: m.kind, url: urls.url, thumb_url: urls.thumb, orig_url: urls.orig, width: m.width, height: m.height, duration_ms: m.duration_ms, blur_hash: m.blur_hash, alt_text: m.alt_text, mime_type: m.mime_type });
    mediaMap.set(m.post_id, list);
  }
  const pollMap = new Map<string, PollView>();
  for (const r of pollRows.rows) {
    let pv = pollMap.get(r.id);
    if (!pv) { pv = { id: r.id, ends_at: r.ends_at, total_votes: r.total_votes, is_ended: new Date(r.ends_at).getTime() <= Date.now(), viewer_vote: r.viewer_vote, options: [] }; pollMap.set(r.id, pv); }
    pv.options.push({ id: r.option_id, label: r.label, votes: r.votes, percent: r.total_votes > 0 ? Math.round((r.votes / r.total_votes) * 1000) / 10 : 0 });
  }

  const out: PostView[] = [];
  for (const r of rows) {
    const st = stateMap.get(r.id);
    const quotedId = r.quoted_post_id;
    out.push({
      id: r.id, body: r.body, created_at: r.created_at, edited_at: r.edited_at, edit_count: r.edit_count, is_pinned: r.is_pinned,
      reply_scope: r.reply_scope, in_reply_to_post_id: r.in_reply_to_post_id, quoted_post_id: quotedId, conversation_id: r.conversation_id,
      author: toUser({ id: r.author_id, username: r.author_username, display_name: r.author_display_name, avatar_key: r.author_avatar_key, is_protected: r.author_protected }),
      media: mediaMap.get(r.id) ?? [],
      poll: pollMap.get(r.id) ?? null,
      quoted_post: quotedId ? quotedMap.get(quotedId) ?? null : null,
      metrics: { reply_count: r.reply_count, repost_count: r.repost_count, quote_count: r.quote_count, like_count: r.like_count, bookmark_count: r.bookmark_count, view_count: r.view_count },
      viewer_state: { liked: Boolean(st?.liked), reposted: Boolean(st?.reposted), bookmarked: Boolean(st?.bookmarked) },
    });
  }
  return out;
}

export async function getPostById(id: string, viewerId: string | null): Promise<PostView> {
  const v = viewerId ?? NIL;
  const row = await one<PostDbRow>(`${POST_SELECT} where p.id = $1 and p.deleted_at is null and ${visibleSql(v)}`, [id]);
  if (!row) throw E.notFound('Post tidak ditemukan.');
  const [post] = await hydratePosts([row], viewerId);
  return post;
}

export async function getPostRow(id: string): Promise<PostDbRow | null> {
  return one<PostDbRow>(`${POST_SELECT} where p.id = $1`, [id]);
}

// ── Thread & balasan ────────────────────────────────────────────────────
export async function getThreadAncestors(postId: string, viewerId: string | null): Promise<PostView[]> {
  const v = viewerId ?? NIL;
  const start = await one<{ in_reply_to_post_id: string | null }>('select in_reply_to_post_id from public.posts where id = $1 and deleted_at is null', [postId]);
  if (!start?.in_reply_to_post_id) return [];
  const ids: string[] = [];
  let cursorId: string | null = start.in_reply_to_post_id;
  for (let i = 0; i < 20 && cursorId; i++) {
    const parent: { id: string; in_reply_to_post_id: string | null } | null = await one('select id, in_reply_to_post_id from public.posts where id = $1 and deleted_at is null', [cursorId]);
    if (!parent) break;
    ids.push(parent.id);
    cursorId = parent.in_reply_to_post_id;
  }
  if (!ids.length) return [];
  const rows = await many<PostDbRow>(`${POST_SELECT} where p.id = any($1::uuid[]) and ${visibleSql(v)}`, [ids]);
  const map = new Map(rows.map((r) => [r.id, r]));
  const ordered = ids.map((id) => map.get(id)).filter((r): r is PostDbRow => Boolean(r)).reverse();
  return hydratePosts(ordered, viewerId);
}

export async function listReplies(postId: string, viewerId: string | null, sort: 'relevant' | 'latest', cursor: string | null, limit: number) {
  const v = viewerId ?? NIL;
  const exists = await one('select 1 from public.posts where id = $1 and deleted_at is null', [postId]);
  if (!exists) throw E.notFound('Post tidak ditemukan.');
  type Cur = { t: string; id: string; l?: number };
  const c = cursor ? decodeCursor<Cur>(cursor, env.cursorSecret) : null;
  let rows: PostDbRow[];
  if (sort === 'relevant') {
    rows = await many<PostDbRow>(
      `${POST_SELECT} where p.in_reply_to_post_id = $1 and p.deleted_at is null and ${visibleSql(v)}
          and ($2::int is null or (m.like_count, p.created_at, p.id) < ($2, $3::timestamptz, $4::uuid))
        order by m.like_count desc, p.created_at desc, p.id desc limit $5`,
      [postId, c?.l ?? null, c?.t ?? null, c?.id ?? NIL, limit + 1],
    );
  } else {
    rows = await many<PostDbRow>(
      `${POST_SELECT} where p.in_reply_to_post_id = $1 and p.deleted_at is null and ${visibleSql(v)}
          and ($2::timestamptz is null or (p.created_at, p.id) < ($2, $3::uuid))
        order by p.created_at desc, p.id desc limit $4`,
      [postId, c?.t ?? null, c?.id ?? NIL, limit + 1],
    );
  }
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const items = await hydratePosts(page, viewerId);
  const last = page[page.length - 1];
  return {
    items,
    next_cursor: hasMore && last ? encodeCursor(sort === 'relevant' ? { t: last.created_at, id: last.id, l: last.like_count } : { t: last.created_at, id: last.id }, env.cursorSecret) : null,
  };
}

export async function listQuotes(postId: string, viewerId: string | null, cursor: string | null, limit: number) {
  const v = viewerId ?? NIL;
  type Cur = { t: string; id: string };
  const c = cursor ? decodeCursor<Cur>(cursor, env.cursorSecret) : null;
  const rows = await many<PostDbRow>(
    `${POST_SELECT} where p.quoted_post_id = $1 and p.deleted_at is null and ${visibleSql(v)}
        and ($2::timestamptz is null or (p.created_at, p.id) < ($2, $3::uuid))
      order by p.created_at desc, p.id desc limit $4`,
    [postId, c?.t ?? null, c?.id ?? NIL, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  return { items: await hydratePosts(page, viewerId), next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].created_at, id: page[page.length - 1].id }, env.cursorSecret) : null };
}

async function listEngagers(table: 'likes' | 'reposts', postId: string, viewerId: string | null, cursor: string | null, limit: number) {
  const v = viewerId ?? NIL;
  type Cur = { t: string; u: string };
  const c = cursor ? decodeCursor<Cur>(cursor, env.cursorSecret) : null;
  const rows = await many<{ id: string; username: string; display_name: string; avatar_key: string | null; is_protected: boolean; created_at: string }>(
    `select p.id, p.username, p.display_name, av.storage_key as avatar_key, p.is_protected, x.created_at
       from public.${table} x join public.profiles p on p.id = x.user_id left join public.media_assets av on av.id = p.avatar_asset_id
      where x.post_id = $1 and ($2::timestamptz is null or (x.created_at, x.user_id) < ($2, $3::uuid))
        and p.deactivated_at is null
        and not exists (select 1 from public.blocks b where (b.blocker_id = $4 and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = $4))
      order by x.created_at desc, x.user_id desc limit $5`,
    [postId, c?.t ?? null, c?.u ?? NIL, v, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const followed = viewerId ? new Set((await many<{ followee_id: string }>(`select followee_id from public.follows where follower_id = $1 and state = 'accepted' and followee_id = any($2::uuid[])`, [viewerId, page.map((r) => r.id)])).map((r) => r.followee_id)) : new Set<string>();
  return {
    items: page.map((r) => ({ ...toUser(r), followed_by_viewer: followed.has(r.id) })),
    next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].created_at, u: page[page.length - 1].id }, env.cursorSecret) : null,
  };
}

export const listLikers = (postId: string, viewerId: string | null, cursor: string | null, limit: number) => listEngagers('likes', postId, viewerId, cursor, limit);
export const listReposters = (postId: string, viewerId: string | null, cursor: string | null, limit: number) => listEngagers('reposts', postId, viewerId, cursor, limit);

// ── Timeline ────────────────────────────────────────────────────────────
export interface TimelineItem { type: 'post' | 'repost'; post: PostView; reposted_at?: string; reposter?: UserSummary }

async function hydrateTimeline(rows: (PostDbRow & { post_id?: string; reposter_id: string | null; reposted_at: string | null })[], viewerId: string | null): Promise<TimelineItem[]> {
  const postIds = [...new Set(rows.map((r) => r.post_id ?? r.id))];
  const full = await many<PostDbRow>(`${POST_SELECT} where p.id = any($1::uuid[])`, [postIds]);
  const views = await hydratePosts(full, viewerId);
  const viewMap = new Map(views.map((p) => [p.id, p]));
  const reposterIds = [...new Set(rows.map((r) => r.reposter_id).filter((x): x is string => Boolean(x)))];
  const reposters = reposterIds.length
    ? await many<{ id: string; username: string; display_name: string; avatar_key: string | null; is_protected: boolean }>(
        `select p.id, p.username, p.display_name, av.storage_key as avatar_key, p.is_protected from public.profiles p left join public.media_assets av on av.id = p.avatar_asset_id where p.id = any($1::uuid[])`, [reposterIds])
    : [];
  const reposterMap = new Map(reposters.map((r) => [r.id, toUser(r)]));
  const items: TimelineItem[] = [];
  for (const r of rows) {
    const pid = r.post_id ?? r.id;
    const post = viewMap.get(pid);
    if (!post) continue;
    if (r.reposter_id) items.push({ type: 'repost', post, reposted_at: r.reposted_at ?? undefined, reposter: reposterMap.get(r.reposter_id) });
    else items.push({ type: 'post', post });
  }
  return items;
}

export async function listTimelineFollowing(viewerId: string, cursor: string | null, limit: number) {
  const v = viewerId;
  const c = cursor ? decodeCursor<{ t: string; k: string }>(cursor, env.cursorSecret) : null;
  const rows = await many<PostDbRow & { post_id: string; reposter_id: string | null; reposted_at: string | null }>(
    `with followees as (select followee_id from public.follows where follower_id = $1 and state = 'accepted'),
     feed as (
       select p.id, p.author_id, p.body, p.conversation_id, p.in_reply_to_post_id, p.quoted_post_id, p.reply_scope, p.is_pinned, p.edit_count, p.edited_at, p.created_at, p.updated_at, p.deleted_at,
              a.username as author_username, a.display_name as author_display_name, av.storage_key as author_avatar_key, a.is_protected as author_protected,
              m.reply_count, m.repost_count, m.quote_count, m.like_count, m.bookmark_count, m.view_count,
              p.id as post_id, null::uuid as reposter_id, null::timestamptz as reposted_at, p.created_at as sort_at, 'p:' || p.id::text as item_key
         from public.posts p join public.profiles a on a.id = p.author_id left join public.media_assets av on av.id = a.avatar_asset_id join public.post_metrics m on m.post_id = p.id
        where p.deleted_at is null and (p.author_id in (select followee_id from followees) or p.author_id = $1) and ${visibleSql(v)} and ${notMutedSql(v)}
          and (p.in_reply_to_post_id is null or exists (select 1 from public.posts par where par.id = p.in_reply_to_post_id and (par.author_id in (select followee_id from followees) or par.author_id = $1)))
       union all
       select p.id, p.author_id, p.body, p.conversation_id, p.in_reply_to_post_id, p.quoted_post_id, p.reply_scope, p.is_pinned, p.edit_count, p.edited_at, p.created_at, p.updated_at, p.deleted_at,
              a.username, a.display_name, av.storage_key, a.is_protected,
              m.reply_count, m.repost_count, m.quote_count, m.like_count, m.bookmark_count, m.view_count,
              p.id, r.user_id, r.created_at, r.created_at, 'r:' || r.user_id::text || ':' || p.id::text
         from public.reposts r join public.posts p on p.id = r.post_id join public.profiles a on a.id = p.author_id left join public.media_assets av on av.id = a.avatar_asset_id join public.post_metrics m on m.post_id = p.id
        where r.user_id in (select followee_id from followees) and p.deleted_at is null and ${visibleSql(v)} and ${notMutedSql(v)}
     )
     select * from feed where ($2::timestamptz is null or (sort_at, item_key) < ($2, $3)) order by sort_at desc, item_key desc limit $4`,
    [v, c?.t ?? null, c?.k ?? '', limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const items = await hydrateTimeline(page, viewerId);
  return { items, next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].sort_at, k: page[page.length - 1].item_key }, env.cursorSecret) : null };
}

export async function listTimelineForYou(viewerId: string | null, cursor: string | null, limit: number) {
  const v = viewerId ?? NIL;
  const c = cursor ? decodeCursor<{ s: number; k: string }>(cursor, env.cursorSecret) : null;
  const rows = await many<PostDbRow & { post_id: string; score: number; item_key: string; reposter_id: null; reposted_at: null }>(
    `with scored as (
       select p.id, p.author_id, p.body, p.conversation_id, p.in_reply_to_post_id, p.quoted_post_id, p.reply_scope, p.is_pinned, p.edit_count, p.edited_at, p.created_at, p.updated_at, p.deleted_at,
              a.username as author_username, a.display_name as author_display_name, av.storage_key as author_avatar_key, a.is_protected as author_protected,
              m.reply_count, m.repost_count, m.quote_count, m.like_count, m.bookmark_count, m.view_count,
              p.id as post_id, p.id::text as item_key, null::uuid as reposter_id, null::timestamptz as reposted_at,
              round((((m.like_count * 2 + m.repost_count * 3 + m.quote_count * 2 + m.reply_count + 1)::float8
                 / power(extract(epoch from (now() - p.created_at)) / 3600 + 2, 1.15))
                 * case when p.author_id = $1 then 0.55
                        when exists (select 1 from public.follows f where f.follower_id = $1 and f.followee_id = p.author_id and f.state = 'accepted') then 1.9
                        else 1 end
                 * case when exists (select 1 from public.post_tags t join public.profile_interests i on i.user_id = $1 and i.topic::text = t.tag::text where t.post_id = p.id) then 1.35 else 1 end)::numeric, 6)::float8 as score
         from public.posts p join public.profiles a on a.id = p.author_id left join public.media_assets av on av.id = a.avatar_asset_id join public.post_metrics m on m.post_id = p.id
        where p.deleted_at is null and p.in_reply_to_post_id is null and p.created_at > now() - interval '21 days' and ${visibleSql(v)} and ${notMutedSql(v)}
     )
     select * from scored where ($2::float8 is null or (score, item_key) < ($2, $3::text)) order by score desc, item_key desc limit $4`,
    [v, c?.s ?? null, c?.k ?? '', limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const items = await hydrateTimeline(page, viewerId);
  return { items, next_cursor: hasMore ? encodeCursor({ s: page[page.length - 1].score, k: page[page.length - 1].item_key }, env.cursorSecret) : null };
}

export async function countNewPosts(viewerId: string | null, since: Date): Promise<number> {
  const v = viewerId ?? NIL;
  if (viewerId) {
    const row = await one<{ n: number }>(
      `select count(*)::int as n from public.posts p join public.profiles a on a.id = p.author_id
        where p.created_at > $2 and p.deleted_at is null and ${visibleSql(v)} and ${notMutedSql(v)}
          and (p.author_id in (select followee_id from public.follows where follower_id = $1 and state = 'accepted') or p.author_id = $1)`,
      [viewerId, since.toISOString()],
    );
    return Math.min(row?.n ?? 0, 999);
  }
  const row = await one<{ n: number }>(
    `select count(*)::int as n from public.posts p join public.profiles a on a.id = p.author_id
      where p.created_at > $2 and p.deleted_at is null and ${visibleSql(NIL)}`, [since.toISOString()]);
  return Math.min(row?.n ?? 0, 999);
}

// ── Tab profil ──────────────────────────────────────────────────────────
export type ProfileTab = 'posts' | 'replies' | 'reposts' | 'media' | 'likes';

export async function listUserPosts(username: string, tab: ProfileTab, viewerId: string | null, cursor: string | null, limit: number) {
  const target = await requireProfile(username);
  const v = viewerId ?? NIL;
  if (!(await canViewProfile(target, viewerId))) throw E.forbidden('Akun ini privat.', 'private_account');
  if (viewerId && viewerId !== target.id) {
    const blocked = await one('select 1 from public.blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)', [viewerId, target.id]);
    if (blocked) throw E.forbidden('Akun ini tidak tersedia untukmu.', 'blocked');
  }
  type Cur = { t: string; k: string };
  const c = cursor ? decodeCursor<Cur>(cursor, env.cursorSecret) : null;

  if (tab === 'reposts') {
    const rows = await many<PostDbRow & { post_id: string; reposter_id: string | null; reposted_at: string | null }>(
      `select p.id, p.author_id, p.body, p.conversation_id, p.in_reply_to_post_id, p.quoted_post_id, p.reply_scope, p.is_pinned, p.edit_count, p.edited_at, p.created_at, p.updated_at, p.deleted_at,
              a.username as author_username, a.display_name as author_display_name, av.storage_key as author_avatar_key, a.is_protected as author_protected,
              m.reply_count, m.repost_count, m.quote_count, m.like_count, m.bookmark_count, m.view_count,
              p.id as post_id, null::uuid as reposter_id, x.created_at as reposted_at, x.created_at as sort_at, 'r:' || p.id::text as item_key
         from (select post_id, created_at from public.reposts where user_id = $1
               union all select id as post_id, created_at from public.posts where author_id = $1 and quoted_post_id is not null and deleted_at is null) x
         join public.posts p on p.id = x.post_id
         join public.profiles a on a.id = p.author_id left join public.media_assets av on av.id = a.avatar_asset_id join public.post_metrics m on m.post_id = p.id
        where p.deleted_at is null and ${visibleSql(v)} and ($2::timestamptz is null or (x.created_at, 'r:' || p.id::text) < ($2, $3))
        order by x.created_at desc, p.id desc limit $4`,
      [target.id, c?.t ?? null, c?.k ?? '', limit + 1],
    );
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const items = await hydratePosts(page, viewerId);
    return { items, next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].sort_at, k: page[page.length - 1].item_key }, env.cursorSecret) : null };
  }

  if (tab === 'likes') {
    if (target.is_protected && viewerId !== target.id && !(viewerId && await one(`select 1 from public.follows where follower_id = $1 and followee_id = $2 and state = 'accepted'`, [viewerId, target.id]))) {
      throw E.forbidden('Likes disembunyikan untuk akun privat.', 'private_account');
    }
    const rows = await many<PostDbRow & { bm_at: string }>(
      `${POST_SELECT.replace('select p.id,', 'select lk.created_at as bm_at, p.id,')} join public.likes lk on lk.post_id = p.id and lk.user_id = $1
        where p.deleted_at is null and ${visibleSql(v)} and ($2::timestamptz is null or (lk.created_at, p.id) < ($2, $3::uuid))
        order by lk.created_at desc, p.id desc limit $4`,
      [target.id, c?.t ?? null, c?.k ?? NIL, limit + 1],
    );
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    return { items: await hydratePosts(page, viewerId), next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].bm_at, k: page[page.length - 1].id }, env.cursorSecret) : null };
  }

  let extraWhere = '';
  if (tab === 'replies') extraWhere = 'and p.in_reply_to_post_id is not null';
  else if (tab === 'media') extraWhere = 'and exists (select 1 from public.post_media pm where pm.post_id = p.id)';
  else extraWhere = '';
  const rows = await many<PostDbRow>(
    `${POST_SELECT} where p.author_id = $1 and p.deleted_at is null and ${visibleSql(v)} ${extraWhere}
        and ($2::timestamptz is null or (p.created_at, p.id) < ($2, $3::uuid))
      order by p.created_at desc, p.id desc limit $4`,
    [target.id, c?.t ?? null, c?.k ?? NIL, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  if (tab === 'posts' && !cursor) {
    // Pin tampil paling atas di halaman pertama.
    const pinned = await many<PostDbRow>(`${POST_SELECT} where p.author_id = $1 and p.is_pinned and p.deleted_at is null and ${visibleSql(v)}`, [target.id]);
    if (pinned.length) {
      const pinnedView = await hydratePosts(pinned, viewerId);
      const rest = page.filter((r) => r.id !== pinned[0].id);
      const restViews = await hydratePosts(rest, viewerId);
      return { items: [...pinnedView, ...restViews], next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].created_at, k: page[page.length - 1].id }, env.cursorSecret) : null };
    }
  }
  return { items: await hydratePosts(page, viewerId), next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].created_at, k: page[page.length - 1].id }, env.cursorSecret) : null };
}

// ── Bookmark ────────────────────────────────────────────────────────────
export async function listBookmarks(viewerId: string, cursor: string | null, limit: number) {
  const c = cursor ? decodeCursor<{ t: string; k: string }>(cursor, env.cursorSecret) : null;
  const rows = await many<PostDbRow & { bm_at: string }>(
    `${POST_SELECT} join public.bookmarks bm on bm.post_id = p.id and bm.user_id = $1
      where p.deleted_at is null and ${visibleSql(viewerId)} and ($2::timestamptz is null or (bm.created_at, p.id) < ($2, $3::uuid))
      order by bm.created_at desc, p.id desc limit $4`,
    [viewerId, c?.t ?? null, c?.k ?? NIL, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  return { items: await hydratePosts(page, viewerId), next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].bm_at, k: page[page.length - 1].id }, env.cursorSecret) : null };
}

// ── Buat / edit / hapus ─────────────────────────────────────────────────
function validateItems(items: PostItemInput[]): void {
  if (!Array.isArray(items) || items.length < 1) throw E.bad('Minimal satu post.');
  if (items.length > 25) throw E.bad('Thread maksimal 25 post.');
  items.forEach((it, i) => {
    const body = (it.body ?? '').trim();
    if (body.length > 280) throw E.bad(`Post ke-${i + 1} melebihi 280 karakter.`);
    const media = it.media_ids ?? [];
    if (media.length > 4) throw E.bad('Maksimal 4 media per post.');
    if (it.alt_texts && it.alt_texts.length > media.length) throw E.bad('Alt text melebihi jumlah media.');
    if (it.alt_texts?.some((a) => a.length > 1000)) throw E.bad('Alt text maksimal 1000 karakter.');
    if (it.poll) {
      if (i > 0) throw E.bad('Polling hanya boleh di post pertama.');
      if (media.length > 0) throw E.bad('Polling tidak bisa digabung dengan media.');
      const opts = it.poll.options.map((o) => o.trim()).filter(Boolean);
      if (opts.length < 2 || opts.length > 4) throw E.bad('Polling butuh 2–4 pilihan.');
      if (opts.some((o) => o.length > 25)) throw E.bad('Pilihan polling maksimal 25 karakter.');
      const d = it.poll.duration_minutes;
      if (!Number.isInteger(d) || d < 5 || d > 7 * 24 * 60) throw E.bad('Durasi polling 5 menit sampai 7 hari.');
    }
    if (!body && media.length === 0 && !it.poll && !(i === 0 && (it.quoted_post_id || it.in_reply_to_post_id))) {
      if (i === 0) throw E.bad('Post tidak boleh kosong.');
      throw E.bad(`Post ke-${i + 1} tidak boleh kosong.`);
    }
  });
}

async function attachExtras(client: PoolClient, postId: string, authorId: string, body: string): Promise<void> {
  const tags = extractHashtags(body);
  for (const tag of tags) await client.query('insert into public.post_tags (post_id, tag) values ($1, $2) on conflict do nothing', [postId, tag]);
  const mentions = extractMentions(body);
  if (mentions.length) {
    const users = await client.query<{ id: string }>('select id from public.profiles where username = any($1::citext[]) and deactivated_at is null', [mentions]);
    for (const u of users.rows) {
      if (u.id === authorId) continue;
      await client.query('insert into public.mentions (post_id, user_id) values ($1, $2) on conflict do nothing', [postId, u.id]);
      await client.query(`select public.notify($1, $2, 'mention', $3, 'mention:' || $3::text)`, [u.id, authorId, postId]);
    }
  }
}

export async function createPostThread(viewerId: string, items: PostItemInput[], idempotencyKey?: string | null): Promise<{ posts: PostView[] }> {
  validateItems(items);
  const key = idempotencyKey && idempotencyKey.length <= 200 ? idempotencyKey : null;

  const result = await tx(async (client) => {
    if (key) {
      const prev = await client.query<{ response: { post_ids: string[] } }>('select response from public.idempotency_keys where user_id = $1 and scope = $2 and key = $3', [viewerId, 'posts', key]);
      if (prev.rowCount) return { postIds: prev.rows[0].response.post_ids, replay: true };
    }
    const first = items[0];
    // Validasi target quote & reply sebelum insert.
    if (first.quoted_post_id) {
      const quoted = await client.query<{ id: string; deleted_at: string | null; author_id: string; is_protected: boolean }>(
        'select p.id, p.deleted_at, p.author_id, a.is_protected from public.posts p join public.profiles a on a.id = p.author_id where p.id = $1', [first.quoted_post_id]);
      if (!quoted.rowCount || quoted.rows[0].deleted_at) throw E.bad('Post yang dikutip sudah dihapus.');
      const qr = quoted.rows[0];
      if (qr.author_id === viewerId) throw E.bad('Tidak bisa mengutip post sendiri.');
      const blocked = await client.query('select 1 from public.blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)', [viewerId, qr.author_id]);
      if (blocked.rowCount) throw E.forbidden('Tidak bisa mengutip post akun ini.', 'blocked');
      if (qr.is_protected && !(await client.query(`select 1 from public.follows where follower_id = $1 and followee_id = $2 and state = 'accepted'`, [viewerId, qr.author_id])).rowCount) throw E.forbidden('Post ini privat.', 'private_account');
    }
    if (first.in_reply_to_post_id) {
      const parent = await client.query<{ id: string; deleted_at: string | null; author_id: string; reply_scope: string }>('select id, deleted_at, author_id, reply_scope from public.posts where id = $1', [first.in_reply_to_post_id]);
      if (!parent.rowCount || parent.rows[0].deleted_at) throw E.notFound('Post yang dibalas sudah tidak ada.');
      const blocked = await client.query('select 1 from public.blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)', [viewerId, parent.rows[0].author_id]);
      if (blocked.rowCount) throw E.forbidden('Balasan tidak bisa dikirim.', 'blocked');
      if (parent.rows[0].reply_scope === 'following' && parent.rows[0].author_id !== viewerId) {
        const can = await client.query(`select 1 from public.follows where follower_id = $1 and followee_id = $2 and state = 'accepted'`, [viewerId, parent.rows[0].author_id]);
        if (!can.rowCount) throw E.forbidden('Balasan dibatasi untuk akun yang diikuti.', 'reply_not_allowed');
      }
    }

    const postIds: string[] = [];
    let prevId: string | null = null;
    const allMediaIds = new Set<string>();
    for (const it of items) {
      for (const m of it.media_ids ?? []) { if (allMediaIds.has(m)) throw E.bad('Media yang sama dipakai dua kali.'); allMediaIds.add(m); }
    }
    if (allMediaIds.size) {
      const owned = await client.query<{ id: string }>(`select id from public.media_assets where id = any($1::uuid[]) and owner_id = $2 and deleted_at is null and status = 'ready'`, [[...allMediaIds], viewerId]);
      if (owned.rowCount !== allMediaIds.size) throw E.bad('Ada media yang tidak valid atau belum selesai diproses.');
    }
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const body = (it.body ?? '').trim();
      const parentId: string | null = i === 0 ? (it.in_reply_to_post_id ?? null) : prevId;
      const quotedId = i === 0 ? (it.quoted_post_id ?? null) : null;
      const ins: { rows: { id: string }[] } = await client.query<{ id: string }>(
        `insert into public.posts (author_id, body, in_reply_to_post_id, quoted_post_id, reply_scope) values ($1, $2, $3, $4, $5) returning id`,
        [viewerId, body, parentId, quotedId, it.reply_scope ?? 'anyone'],
      );
      const postId: string = ins.rows[0].id;
      postIds.push(postId);
      prevId = postId;
      for (let mi = 0; mi < (it.media_ids ?? []).length; mi++) {
        await client.query('insert into public.post_media (post_id, asset_id, position, alt_text) values ($1, $2, $3, $4)', [postId, it.media_ids![mi], mi, it.alt_texts?.[mi]?.trim() || null]);
      }
      if (it.poll) {
        const poll = await client.query<{ id: string }>(`insert into public.polls (post_id, ends_at) values ($1, now() + ($2 || ' minutes')::interval) returning id`, [postId, String(it.poll.duration_minutes)]);
        const opts = it.poll.options.map((o) => o.trim()).filter(Boolean);
        for (let oi = 0; oi < opts.length; oi++) await client.query('insert into public.poll_options (poll_id, label, position) values ($1, $2, $3)', [poll.rows[0].id, opts[oi], oi]);
      }
      await attachExtras(client, postId, viewerId, body);
    }
    if (key) {
      await client.query('insert into public.idempotency_keys (user_id, scope, key, response) values ($1, $2, $3, $4::jsonb) on conflict do nothing', [viewerId, 'posts', key, JSON.stringify({ post_ids: postIds })]);
      await client.query('delete from public.idempotency_keys where created_at < now() - interval \'24 hours\' and user_id = $1', [viewerId]);
    }
    return { postIds, replay: false };
  });

  const rows = await many<PostDbRow>(`${POST_SELECT} where p.id = any($1::uuid[])`, [result.postIds]);
  const map = new Map(rows.map((r) => [r.id, r]));
  const ordered = result.postIds.map((id) => map.get(id)).filter((r): r is PostDbRow => Boolean(r));
  return { posts: await hydratePosts(ordered, viewerId) };
}

export async function editPost(viewerId: string, postId: string, newBody: string): Promise<PostView> {
  const body = newBody.trim();
  if (!body) throw E.bad('Post tidak boleh kosong.');
  if (body.length > 280) throw E.bad('Post melebihi 280 karakter.');
  await tx(async (client) => {
    const res = await client.query('update public.posts set body = $1 where id = $2 and author_id = $3 and deleted_at is null returning id', [body, postId, viewerId]);
    if (!res.rowCount) throw E.notFound('Post tidak ditemukan.');
    await client.query('delete from public.post_tags where post_id = $1', [postId]);
    await client.query('delete from public.mentions where post_id = $1', [postId]);
    await attachExtras(client, postId, viewerId, body);
  });
  return getPostById(postId, viewerId);
}

export async function deletePost(viewerId: string, postId: string): Promise<void> {
  const res = await q('update public.posts set deleted_at = now(), is_pinned = false where id = $1 and author_id = $2 and deleted_at is null returning id', [postId, viewerId]);
  if (!res.rowCount) throw E.notFound('Post tidak ditemukan.');
}

export async function pinPost(viewerId: string, postId: string): Promise<void> {
  await tx(async (client) => {
    const own = await client.query<{ id: string; in_reply_to_post_id: string | null }>('select id, in_reply_to_post_id from public.posts where id = $1 and author_id = $2 and deleted_at is null', [postId, viewerId]);
    if (!own.rowCount) throw E.notFound('Post tidak ditemukan.');
    if (own.rows[0].in_reply_to_post_id) throw E.bad('Balasan tidak bisa disematkan.');
    await client.query('update public.posts set is_pinned = false where author_id = $1 and is_pinned', [viewerId]);
    await client.query('update public.posts set is_pinned = true where id = $1', [postId]);
  });
}

export async function unpinPost(viewerId: string, postId: string): Promise<void> {
  const res = await q('update public.posts set is_pinned = false where id = $1 and author_id = $2 and is_pinned returning id', [postId, viewerId]);
  if (!res.rowCount) throw E.notFound('Post tidak ditemukan.');
}

// ── Aksi: like / repost / bookmark ──────────────────────────────────────
async function assertInteractable(postId: string, viewerId: string): Promise<void> {
  const v = viewerId;
  const row = await one<{ id: string }>(`${POST_SELECT} where p.id = $1 and p.deleted_at is null and ${visibleSql(v)}`, [postId]);
  if (!row) throw E.notFound('Post tidak ditemukan.');
}

export async function setLike(postId: string, viewerId: string, on: boolean): Promise<{ liked: boolean; like_count: number }> {
  await assertInteractable(postId, viewerId);
  if (on) await q('insert into public.likes (user_id, post_id) values ($1, $2) on conflict do nothing', [viewerId, postId]);
  else await q('delete from public.likes where user_id = $1 and post_id = $2', [viewerId, postId]);
  const m = await one<{ like_count: number }>('select like_count from public.post_metrics where post_id = $1', [postId]);
  return { liked: on, like_count: m?.like_count ?? 0 };
}

export async function setRepost(postId: string, viewerId: string, on: boolean): Promise<{ reposted: boolean; repost_count: number }> {
  await assertInteractable(postId, viewerId);
  if (on) {
    const own = await one<{ author_id: string }>('select author_id from public.posts where id = $1', [postId]);
    if (own?.author_id === viewerId) throw E.bad('Tidak bisa me-repost post sendiri.');
    await q('insert into public.reposts (user_id, post_id) values ($1, $2) on conflict do nothing', [viewerId, postId]);
  } else await q('delete from public.reposts where user_id = $1 and post_id = $2', [viewerId, postId]);
  const m = await one<{ repost_count: number }>('select repost_count from public.post_metrics where post_id = $1', [postId]);
  return { reposted: on, repost_count: m?.repost_count ?? 0 };
}

export async function setBookmark(postId: string, viewerId: string, on: boolean): Promise<{ bookmarked: boolean }> {
  await assertInteractable(postId, viewerId);
  if (on) await q('insert into public.bookmarks (user_id, post_id) values ($1, $2) on conflict do nothing', [viewerId, postId]);
  else await q('delete from public.bookmarks where user_id = $1 and post_id = $2', [viewerId, postId]);
  return { bookmarked: on };
}

export async function clearBookmarks(viewerId: string): Promise<void> {
  await q('delete from public.bookmarks where user_id = $1', [viewerId]);
}

export async function recordView(postId: string, viewerKey: string): Promise<void> {
  const post = await one('select 1 from public.posts where id = $1 and deleted_at is null', [postId]);
  if (!post) return;
  await q('insert into public.post_views (post_id, viewer_key) values ($1, $2) on conflict do nothing', [postId, viewerKey]);
}

export async function votePoll(postId: string, optionId: string, viewerId: string): Promise<PollView | null> {
  await assertInteractable(postId, viewerId);
  const poll = await one<{ id: string }>('select id from public.polls where post_id = $1', [postId]);
  if (!poll) throw E.notFound('Polling tidak ditemukan.');
  const opt = await one<{ id: string }>('select id from public.poll_options where id = $1 and poll_id = $2', [optionId, poll.id]);
  if (!opt) throw E.bad('Pilihan polling tidak valid.');
  await q('insert into public.poll_votes (poll_id, option_id, user_id) values ($1, $2, $3)', [poll.id, optionId, viewerId]);
  const post = await getPostById(postId, viewerId);
  return post.poll;
}

export { findProfile, encodeCursor };
