import { many, one, q } from '../db';
import { env } from '../env';
import { E } from '../http';
import { decodeCursor, encodeCursor } from '../token';
import { TOPICS, TOPIC_TAGS, type Topic } from '../constants';
import { hydratePosts, notMutedSql, visibleSql, type PostDbRow } from './posts';
import { NIL, toUser, type UserSummary } from './users';

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (m) => '\\' + m);
}

export type SearchTab = 'top' | 'latest' | 'media' | 'people';

export async function searchPosts(opts: { q: string; tab: 'top' | 'latest' | 'media'; cursor: string | null; limit: number; viewerId: string | null; from?: string | null; to?: string | null; minLikes?: number | null; exclude?: string | null }) {
  const v = opts.viewerId ?? NIL;
  const term = opts.q.trim();
  if (!term) throw E.bad('Kata kunci pencarian kosong.');
  const pat = '%' + escapeLike(term) + '%';
  const params: unknown[] = [v, pat, opts.from || null, opts.to || null, opts.minLikes ?? null];
  const filters = `p.deleted_at is null and ${visibleSql(v)} and ${notMutedSql(v)}
    and (p.body ilike $2 escape '\\' or exists (select 1 from public.post_tags t where t.post_id = p.id and t.tag ilike $2 escape '\\'))
    and ($3::timestamptz is null or p.created_at >= $3) and ($4::timestamptz is null or p.created_at < ($4::timestamptz + interval '1 day'))
    and ($5::int is null or m.like_count >= $5)`;
  const neg = opts.exclude?.trim() ? opts.exclude.trim() : null;

  if (opts.tab === 'top') {
    type Cur = { s: number; id: string };
    const c = opts.cursor ? decodeCursor<Cur>(opts.cursor, env.cursorSecret) : null;
    const rows = await many<PostDbRow & { score: number }>(
      `select * from (
         select p.*, a.username as author_username, a.display_name as author_display_name, av.storage_key as author_avatar_key, a.is_protected as author_protected,
                m.reply_count, m.repost_count, m.quote_count, m.like_count, m.bookmark_count, m.view_count,
                (m.like_count * 2 + m.repost_count * 3 + m.quote_count * 2 + m.reply_count)::float8 as score
           from public.posts p join public.profiles a on a.id = p.author_id left join public.media_assets av on av.id = a.avatar_asset_id join public.post_metrics m on m.post_id = p.id
          where ${filters} ${neg ? "and p.body not ilike '%' || $6 || '%' escape '\\'" : ''}
       ) s
       where ($7::float8 is null or (s.score, s.id::text) < ($7, $8::text))
       order by s.score desc, s.id::text desc limit $9`,
      [...params, ...(neg ? [escapeLike(neg)] : [null]), c?.s ?? null, c?.id ?? '', opts.limit + 1],
    );
    const hasMore = rows.length > opts.limit;
    const page = rows.slice(0, opts.limit);
    return { items: await hydratePosts(page, opts.viewerId), next_cursor: hasMore ? encodeCursor({ s: page[page.length - 1].score, id: page[page.length - 1].id }, env.cursorSecret) : null };
  }

  type Cur = { t: string; id: string };
  const c = opts.cursor ? decodeCursor<Cur>(opts.cursor, env.cursorSecret) : null;
  const mediaFilter = opts.tab === 'media' ? 'and exists (select 1 from public.post_media pm where pm.post_id = p.id)' : '';
  const rows = await many<PostDbRow>(
    `select p.id, p.author_id, p.body, p.conversation_id, p.in_reply_to_post_id, p.quoted_post_id, p.reply_scope, p.is_pinned, p.edit_count, p.edited_at, p.created_at, p.updated_at, p.deleted_at,
            a.username as author_username, a.display_name as author_display_name, av.storage_key as author_avatar_key, a.is_protected as author_protected,
            m.reply_count, m.repost_count, m.quote_count, m.like_count, m.bookmark_count, m.view_count
       from public.posts p join public.profiles a on a.id = p.author_id left join public.media_assets av on av.id = a.avatar_asset_id join public.post_metrics m on m.post_id = p.id
      where ${filters} ${mediaFilter} ${neg ? "and p.body not ilike '%' || $6 || '%' escape '\\'" : ''}
        and ($7::timestamptz is null or (p.created_at, p.id) < ($7, $8::uuid))
      order by p.created_at desc, p.id desc limit $9`,
    [...params, ...(neg ? [escapeLike(neg)] : [null]), c?.t ?? null, c?.id ?? NIL, opts.limit + 1],
  );
  const hasMore = rows.length > opts.limit;
  const page = rows.slice(0, opts.limit);
  return { items: await hydratePosts(page, opts.viewerId), next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].created_at, id: page[page.length - 1].id }, env.cursorSecret) : null };
}

export interface UserSearchItem extends UserSummary { followed_by_viewer: boolean; follower_count: number }

export async function searchUsers(opts: { q: string; cursor: string | null; limit: number; viewerId: string | null }) {
  const term = opts.q.trim().replace(/^@/, '');
  if (!term) throw E.bad('Kata kunci pencarian kosong.');
  const v = opts.viewerId ?? NIL;
  const pat = escapeLike(term);
  type Cur = { o: number };
  const c: Cur | null = opts.cursor ? decodeCursor<Cur>(opts.cursor, env.cursorSecret) : null;
  const offset = c?.o ?? 0;
  const rows = await many<{ id: string; username: string; display_name: string; avatar_key: string | null; is_protected: boolean; follower_count: number; sim: number }>(
    `select p.id, p.username, p.display_name, av.storage_key as avatar_key, p.is_protected, p.follower_count,
            greatest(similarity(p.username::text, $2), similarity(p.display_name, $2),
              case when p.username ilike $3 || '%' escape '\\' then 0.85 else 0 end,
              case when p.display_name ilike '%' || $3 || '%' escape '\\' then 0.6 else 0 end) as sim
       from public.profiles p left join public.media_assets av on av.id = p.avatar_asset_id
      where p.deactivated_at is null
        and not exists (select 1 from public.blocks b where (b.blocker_id = $4 and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = $4))
        and (p.username ilike '%' || $3 || '%' escape '\\' or p.display_name ilike '%' || $3 || '%' escape '\\' or p.username % $2)
      order by sim desc, p.follower_count desc, p.id
      limit $5 offset $6`,
    [v, term, pat, v, opts.limit + 1, offset],
  );
  const hasMore = rows.length > opts.limit;
  const page = rows.slice(0, opts.limit);
  const followed = opts.viewerId && page.length
    ? new Set((await many<{ followee_id: string }>(`select followee_id from public.follows where follower_id = $1 and state in ('accepted','pending') and followee_id = any($2::uuid[])`, [opts.viewerId, page.map((r) => r.id)])).map((r) => r.followee_id))
    : new Set<string>();
  return {
    items: page.map((r) => ({ ...toUser(r), follower_count: r.follower_count, followed_by_viewer: followed.has(r.id) })) as UserSearchItem[],
    next_cursor: hasMore ? encodeCursor({ o: offset + opts.limit }, env.cursorSecret) : null,
  };
}

export async function suggest(viewerId: string | null, qText: string) {
  const term = qText.trim().replace(/^#/, '').replace(/^@/, '');
  if (!term) return { users: [] as UserSummary[], hashtags: [] as { tag: string; count: number }[], saved: [] as { id: string; query: string }[] };
  const pat = escapeLike(term);
  const v = viewerId ?? NIL;
  const [users, tags, saved] = await Promise.all([
    many<{ id: string; username: string; display_name: string; avatar_key: string | null; is_protected: boolean }>(
      `select p.id, p.username, p.display_name, av.storage_key as avatar_key, p.is_protected from public.profiles p left join public.media_assets av on av.id = p.avatar_asset_id
        where p.deactivated_at is null and (p.username ilike $1 || '%' escape '\\' or p.display_name ilike '%' || $1 || '%' escape '\\' or p.username % $2)
          and not exists (select 1 from public.blocks b where (b.blocker_id = $3 and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = $3))
        order by (p.username ilike $1 || '%' escape '\\') desc, p.follower_count desc limit 6`, [pat, term, v]),
    many<{ tag: string; count: number }>(
      `select t.tag, count(*)::int as count from public.post_tags t join public.posts p on p.id = t.post_id
        where t.tag ilike $1 || '%' escape '\\' and p.deleted_at is null and p.created_at > now() - interval '30 days'
        group by t.tag order by count desc, t.tag limit 6`, [pat]),
    viewerId
      ? many<{ id: string; query: string }>('select id, query from public.saved_searches where user_id = $1 and query ilike $2 || \'%\' escape \'\\\' order by created_at desc limit 4', [viewerId, pat])
      : Promise.resolve([] as { id: string; query: string }[]),
  ]);
  return { users: users.map(toUser), hashtags: tags, saved };
}

export async function trends(viewerId: string | null, category: string | null) {
  let tags: string[] | null = null;
  if (category && category !== 'all') {
    if (!(TOPICS as readonly string[]).includes(category)) throw E.bad('Kategori tren tidak dikenal.');
    tags = TOPIC_TAGS[category as Topic];
  }
  const rows = await many<{ tag: string; post_count: number }>(
    `select t.tag, count(*)::int as post_count
       from public.post_tags t join public.posts p on p.id = t.post_id join public.profiles a on a.id = p.author_id
      where p.deleted_at is null and p.created_at > now() - interval '7 days'
        and not exists (select 1 from public.blocks b where (b.blocker_id = $1 and b.blocked_id = p.author_id) or (b.blocker_id = p.author_id and b.blocked_id = $1))
        ${tags ? 'and lower(t.tag) = any($2::text[])' : ''}
      group by t.tag order by count(*) desc, t.tag limit 20`,
    tags ? [viewerId ?? NIL, tags.map((t) => t.toLowerCase())] : [viewerId ?? NIL],
  );
  return rows;
}

export async function listSavedSearches(viewerId: string) {
  return many<{ id: string; query: string; created_at: string }>('select id, query, created_at from public.saved_searches where user_id = $1 order by created_at desc limit 50', [viewerId]);
}

export async function addSavedSearch(viewerId: string, queryText: string) {
  const t = queryText.trim();
  if (!t) throw E.bad('Kata kunci kosong.');
  if (t.length > 200) throw E.bad('Kata kunci maksimal 200 karakter.');
  const row = await one<{ id: string; query: string; created_at: string }>(
    `insert into public.saved_searches (user_id, query) values ($1, $2) on conflict (user_id, query) do update set created_at = now() returning id, query, created_at`, [viewerId, t]);
  return row;
}

export async function deleteSavedSearch(viewerId: string, id: string): Promise<void> {
  const res = await q('delete from public.saved_searches where id = $1 and user_id = $2', [id, viewerId]);
  if (!res.rowCount) throw E.notFound('Pencarian tersimpan tidak ditemukan.');
}

export async function listHashtagPosts(tag: string, tab: 'top' | 'latest' | 'media', viewerId: string | null, cursor: string | null, limit: number) {
  const clean = tag.replace(/^#/, '').trim();
  if (!clean) throw E.bad('Tagar kosong.');
  const v = viewerId ?? NIL;
  const mediaFilter = tab === 'media' ? 'and exists (select 1 from public.post_media pm where pm.post_id = p.id)' : '';
  const baseFrom = `from public.post_tags t join public.posts p on p.id = t.post_id join public.profiles a on a.id = p.author_id
       left join public.media_assets av on av.id = a.avatar_asset_id join public.post_metrics m on m.post_id = p.id
      where lower(t.tag) = lower($1) and p.deleted_at is null ${mediaFilter} and ${visibleSql(v)} and ${notMutedSql(v)}`;
  const cols = `p.id, p.author_id, p.body, p.conversation_id, p.in_reply_to_post_id, p.quoted_post_id, p.reply_scope, p.is_pinned, p.edit_count, p.edited_at, p.created_at, p.updated_at, p.deleted_at,
            a.username as author_username, a.display_name as author_display_name, av.storage_key as author_avatar_key, a.is_protected as author_protected,
            m.reply_count, m.repost_count, m.quote_count, m.like_count, m.bookmark_count, m.view_count`;
  if (tab === 'top') {
    type Cur = { s: number; id: string };
    const c = cursor ? decodeCursor<Cur>(cursor, env.cursorSecret) : null;
    const rows = await many<PostDbRow & { score: number }>(
      `select * from (select ${cols}, (m.like_count * 2 + m.repost_count * 3 + m.quote_count * 2 + m.reply_count)::float8 as score ${baseFrom}) s
        where ($2::float8 is null or (s.score, s.id::text) < ($2, $3::text))
        order by s.score desc, s.id::text desc limit $4`,
      [clean, c?.s ?? null, c?.id ?? '', limit + 1],
    );
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    return { items: await hydratePosts(page, viewerId), next_cursor: hasMore && page.length ? encodeCursor({ s: page[page.length - 1].score, id: page[page.length - 1].id }, env.cursorSecret) : null, tag: clean };
  }
  type Cur = { t: string; id: string };
  const c = cursor ? decodeCursor<Cur>(cursor, env.cursorSecret) : null;
  const rows = await many<PostDbRow>(
    `select ${cols} ${baseFrom} and ($2::timestamptz is null or (p.created_at, p.id) < ($2, $3::uuid)) order by p.created_at desc, p.id desc limit $4`,
    [clean, c?.t ?? null, c?.id ?? NIL, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  return { items: await hydratePosts(page, viewerId), next_cursor: hasMore && page.length ? encodeCursor({ t: page[page.length - 1].created_at, id: page[page.length - 1].id }, env.cursorSecret) : null, tag: clean };
}
