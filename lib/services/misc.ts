import { many, one, q, tx } from '../db';
import { E } from '../http';
import { decodeCursor, encodeCursor } from '../token';
import { env } from '../env';
import { mediaUrl } from './media';
import { NIL, toUser, type UserSummary } from './users';
import { hydratePosts, POST_SELECT, visibleSql, notMutedSql, type PostDbRow } from './posts';

// ── Daftar pengguna (followers/following/mutes/blocks/follow-requests) ───

function userSummarySelect(alias = 'u'): string {
  return `${alias}.id, ${alias}.username, ${alias}.display_name, ${alias}.is_protected, av.storage_key as avatar_key`;
}

function mapUser(r: { id: string; username: string; display_name: string; is_protected: boolean; avatar_key: string | null }): UserSummary {
  return toUser(r);
}

export async function listFollowGraph(kind: 'followers' | 'following', username: string, cursor: string | null, limit: number, searchQ?: string | null) {
  const target = await one<{ id: string }>(`select id from public.profiles where username = $1 and deactivated_at is null`, [username]);
  if (!target) throw E.notFound('Akun tidak ditemukan.');
  type C = { t: string; id: string };
  const c = decodeCursor<C>(cursor, env.cursorSecret);
  const qLike = searchQ ? `%${searchQ.replace(/[%_\\]/g, (m) => '\\' + m)}%` : null;
  const joinCol = kind === 'followers' ? 'f.follower_id' : 'f.followee_id';
  const whereCol = kind === 'followers' ? 'f.followee_id' : 'f.follower_id';
  const rows = await many<{ id: string; username: string; display_name: string; is_protected: boolean; avatar_key: string | null; accepted_at: string }>(
    `select ${userSummarySelect('u')}, f.accepted_at from public.follows f join public.profiles u on u.id = ${joinCol}
       left join public.media_assets av on av.id = u.avatar_asset_id
      where ${whereCol} = $1 and f.state = 'accepted' and u.deactivated_at is null
        and ($4::text is null or u.username ilike $4 or u.display_name ilike $4)
        and ($2::timestamptz is null or (f.accepted_at, u.id::text) < ($2, $3::text))
      order by f.accepted_at desc, u.id::text desc limit $5`,
    [target.id, c?.t ?? null, c?.id ?? '', qLike, limit + 1],
  );
  const more = rows.length > limit; const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return { items: page.map(mapUser), next_cursor: more && last ? encodeCursor({ t: new Date(last.accepted_at).toISOString(), id: last.id }, env.cursorSecret) : null };
}

export async function listMutes(viewerId: string, cursor: string | null, limit: number) {
  type C = { t: string; id: string };
  const c = decodeCursor<C>(cursor, env.cursorSecret);
  const rows = await many<{ id: string; username: string; display_name: string; is_protected: boolean; avatar_key: string | null; created_at: string; expires_at: string | null }>(
    `select ${userSummarySelect('u')}, m.created_at, m.expires_at from public.mutes m join public.profiles u on u.id = m.muted_id
       left join public.media_assets av on av.id = u.avatar_asset_id
      where m.muter_id = $1 and (m.expires_at is null or m.expires_at > now())
        and ($2::timestamptz is null or (m.created_at, u.id::text) < ($2, $3::text))
      order by m.created_at desc, u.id::text desc limit $4`,
    [viewerId, c?.t ?? null, c?.id ?? '', limit + 1],
  );
  return pageUsers(rows.map((r) => ({ ...mapUser(r), expires_at: r.expires_at })), rows, limit);
}

export async function listBlocks(viewerId: string, cursor: string | null, limit: number) {
  type C = { t: string; id: string };
  const c = decodeCursor<C>(cursor, env.cursorSecret);
  const rows = await many<{ id: string; username: string; display_name: string; is_protected: boolean; avatar_key: string | null; created_at: string }>(
    `select ${userSummarySelect('u')}, b.created_at from public.blocks b join public.profiles u on u.id = b.blocked_id
       left join public.media_assets av on av.id = u.avatar_asset_id
      where b.blocker_id = $1 and ($2::timestamptz is null or (b.created_at, u.id::text) < ($2, $3::text))
      order by b.created_at desc, u.id::text desc limit $4`,
    [viewerId, c?.t ?? null, c?.id ?? '', limit + 1],
  );
  return pageUsers(rows.map((r) => mapUser(r)), rows, limit);
}

function pageUsers<T extends { created_at?: string }>(items: (UserSummary & { expires_at?: string | null })[], rows: T[], limit: number) {
  const more = rows.length > limit; const page = items.slice(0, limit);
  const lastRow = rows[Math.min(limit, rows.length) - 1];
  return { items: page, next_cursor: more && lastRow?.created_at ? encodeCursor({ t: new Date(lastRow.created_at).toISOString(), id: page[page.length - 1].id }, env.cursorSecret) : null };
}

export async function listFollowRequests(viewerId: string, cursor: string | null, limit: number) {
  type C = { t: string; id: string };
  const c = decodeCursor<C>(cursor, env.cursorSecret);
  const rows = await many<{ id: string; username: string; display_name: string; is_protected: boolean; avatar_key: string | null; created_at: string }>(
    `select ${userSummarySelect('u')}, f.created_at from public.follows f join public.profiles u on u.id = f.follower_id
       left join public.media_assets av on av.id = u.avatar_asset_id
      where f.followee_id = $1 and f.state = 'pending'
        and ($2::timestamptz is null or (f.created_at, u.id::text) < ($2, $3::text))
      order by f.created_at desc, u.id::text desc limit $4`,
    [viewerId, c?.t ?? null, c?.id ?? '', limit + 1],
  );
  const more = rows.length > limit; const page = rows.slice(0, limit); const last = page[page.length - 1] as (typeof rows)[number] | undefined;
  return { items: page.map((r) => ({ user: mapUser(r), requested_at: r.created_at })), next_cursor: more && last ? encodeCursor({ t: new Date(last.created_at).toISOString(), id: last.id }, env.cursorSecret) : null };
}

export async function acceptFollowRequest(viewerId: string, username: string) {
  const target = await one<{ id: string }>('select id from public.profiles where username = $1', [username]);
  if (!target) throw E.notFound('Akun tidak ditemukan.');
  const res = await q(`update public.follows set state = 'accepted', accepted_at = now() where follower_id = $1 and followee_id = $2 and state = 'pending'`, [target.id, viewerId]);
  if (!res.rowCount) throw E.notFound('Permintaan follow tidak ditemukan.');
  return { state: 'accepted' as const };
}

export async function rejectFollowRequest(viewerId: string, username: string) {
  const target = await one<{ id: string }>('select id from public.profiles where username = $1', [username]);
  if (!target) throw E.notFound('Akun tidak ditemukan.');
  await q(`delete from public.follows where follower_id = $1 and followee_id = $2 and state = 'pending'`, [target.id, viewerId]);
}

export async function suggestionsUsers(viewerId: string | null, limit: number) {
  const v = viewerId ?? NIL;
  const rows = await many<{ id: string; username: string; display_name: string; bio: string; is_protected: boolean; avatar_key: string | null; follower_count: number; mutual: number; topic_match: number }>(
    `select p.id, p.username, p.display_name, p.bio, p.is_protected, av.storage_key as avatar_key, p.follower_count,
            (select count(*) from public.follows f1 join public.follows f2 on f2.followee_id = f1.follower_id
              where f1.follower_id = $1 and f2.followee_id = p.id and f2.follower_id = f1.followee_id and f2.state = 'accepted')::int as mutual,
            (select count(*) from public.profile_interests i1 join public.profile_interests i2 on i2.topic = i1.topic and i2.user_id = p.id where i1.user_id = $1)::int as topic_match
       from public.profiles p left join public.media_assets av on av.id = p.avatar_asset_id
      where p.id <> $1 and p.deactivated_at is null and p.is_suspended = false
        and not exists (select 1 from public.follows f where f.follower_id = $1 and f.followee_id = p.id)
        and not exists (select 1 from public.blocks b where (b.blocker_id = $1 and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = $1))
      order by mutual desc, topic_match desc, p.follower_count desc, p.created_at desc limit $2`,
    [v, limit],
  );
  return { items: rows.map((r) => ({ ...toUser(r), bio: r.bio, follower_count: r.follower_count, mutual_count: r.mutual, topic_match: r.topic_match })) };
}

// ── List ────────────────────────────────────────────────────────────────

export interface ListRow { id: string; owner_id: string; name: string; description: string; is_private: boolean; created_at: string; updated_at: string; owner_username?: string; member_count?: number; subscriber_count?: number; subscribed?: boolean; is_owner?: boolean }

async function listView(listId: string, viewerId: string | null) {
  const row = await one<ListRow & { owner_username: string; member_count: number; subscriber_count: number; subscribed: boolean }>(
    `select l.*, o.username as owner_username,
            (select count(*) from public.list_members m where m.list_id = l.id)::int as member_count,
            (select count(*) from public.list_subscribers s where s.list_id = l.id)::int as subscriber_count,
            exists(select 1 from public.list_subscribers s where s.list_id = l.id and s.user_id = $2) as subscribed
       from public.lists l join public.profiles o on o.id = l.owner_id where l.id = $1`, [listId, viewerId ?? NIL]);
  if (!row) throw E.notFound('List tidak ditemukan.');
  return { ...row, is_owner: viewerId === row.owner_id };
}

export async function listLists(viewerId: string) {
  const rows = await many<ListRow & { owner_username: string; member_count: number; subscriber_count: number; is_owner: boolean; subscribed: boolean }>(
    `select l.*, o.username as owner_username,
            (select count(*) from public.list_members m where m.list_id = l.id)::int as member_count,
            (select count(*) from public.list_subscribers s where s.list_id = l.id)::int as subscriber_count,
            (l.owner_id = $1) as is_owner,
            exists(select 1 from public.list_subscribers s where s.list_id = l.id and s.user_id = $1) as subscribed
       from public.lists l join public.profiles o on o.id = l.owner_id
      where l.owner_id = $1 or exists(select 1 from public.list_subscribers s where s.list_id = l.id and s.user_id = $1)
      order by l.updated_at desc limit 100`, [viewerId]);
  return { items: rows };
}

export async function createList(viewerId: string, input: { name: string; description?: string; is_private?: boolean }) {
  const name = String(input.name ?? '').trim();
  if (name.length < 1 || name.length > 50) throw E.bad('Nama list 1–50 karakter.');
  const description = String(input.description ?? '').trim();
  if (description.length > 100) throw E.bad('Deskripsi list maksimal 100 karakter.');
  const dup = await one('select 1 from public.lists where owner_id = $1 and lower(name) = lower($2)', [viewerId, name]);
  if (dup) throw E.conflict('list_exists', 'Kamu sudah punya list dengan nama itu.');
  const row = await one<{ id: string }>(`insert into public.lists (owner_id, name, description, is_private) values ($1, $2, $3, $4) returning id`, [viewerId, name, description, input.is_private !== false]);
  await q('insert into public.list_subscribers (list_id, user_id) values ($1, $2) on conflict do nothing', [row!.id, viewerId]);
  return { list: await listView(row!.id, viewerId) };
}

async function requireOwnedList(listId: string, viewerId: string) {
  const l = await one<{ id: string; owner_id: string }>('select id, owner_id from public.lists where id = $1', [listId]);
  if (!l) throw E.notFound('List tidak ditemukan.');
  if (l.owner_id !== viewerId) throw E.forbidden('Hanya pemilik list yang bisa mengubah ini.', 'not_list_owner');
  return l;
}

export async function getList(listId: string, viewerId: string | null, cursor: string | null, limit: number) {
  const l = await listView(listId, viewerId);
  if (l.is_private && !l.is_owner && !l.subscribed) throw E.notFound('List tidak ditemukan.');
  const members = await many<{ id: string; username: string; display_name: string; is_protected: boolean; avatar_key: string | null }>(
    `select ${userSummarySelect('u')} from public.list_members m join public.profiles u on u.id = m.user_id
       left join public.media_assets av on av.id = u.avatar_asset_id where m.list_id = $1 order by m.added_at desc limit 200`, [listId]);
  type C = { t: string; id: string };
  const c = decodeCursor<C>(cursor, env.cursorSecret);
  const v = viewerId ?? NIL;
  const rows = await many<PostDbRow>(
    `select p.id, p.author_id, p.body, p.conversation_id, p.in_reply_to_post_id, p.quoted_post_id, p.reply_scope, p.is_pinned, p.edit_count, p.edited_at, p.created_at, p.updated_at, p.deleted_at,
            a.username as author_username, a.display_name as author_display_name, av.storage_key as author_avatar_key, a.is_protected as author_protected,
            m.reply_count, m.repost_count, m.quote_count, m.like_count, m.bookmark_count, m.view_count
       from public.posts p join public.profiles a on a.id = p.author_id
       left join public.media_assets av on av.id = a.avatar_asset_id join public.post_metrics m on m.post_id = p.id
      where p.author_id in (select user_id from public.list_members where list_id = $1)
        and p.deleted_at is null and p.in_reply_to_post_id is null and ${visibleSql(v)} and ${notMutedSql(v)}
        and ($2::timestamptz is null or (p.created_at, p.id) < ($2, $3::uuid))
      order by p.created_at desc, p.id desc limit $4`,
    [listId, c?.t ?? null, c?.id ?? NIL, limit + 1],
  );
  const more = rows.length > limit; const page = rows.slice(0, limit); const last = page[page.length - 1];
  return { list: l, members: members.map(mapUser), items: await hydratePosts(page, viewerId), next_cursor: more && last ? encodeCursor({ t: last.created_at, id: last.id }, env.cursorSecret) : null };
}

export async function updateList(listId: string, viewerId: string, input: { name?: string; description?: string; is_private?: boolean }) {
  await requireOwnedList(listId, viewerId);
  const sets: string[] = []; const params: unknown[] = [];
  if (input.name !== undefined) { const n = String(input.name).trim(); if (n.length < 1 || n.length > 50) throw E.bad('Nama list 1–50 karakter.'); params.push(n); sets.push(`name = $${params.length}`); }
  if (input.description !== undefined) { const d = String(input.description).trim(); if (d.length > 100) throw E.bad('Deskripsi maksimal 100 karakter.'); params.push(d); sets.push(`description = $${params.length}`); }
  if (input.is_private !== undefined) { params.push(Boolean(input.is_private)); sets.push(`is_private = $${params.length}`); }
  if (sets.length) { params.push(listId); await q(`update public.lists set ${sets.join(', ')}, updated_at = now() where id = $${params.length}`, params); }
  return { list: await listView(listId, viewerId) };
}

export async function deleteList(listId: string, viewerId: string) {
  await requireOwnedList(listId, viewerId);
  await q('delete from public.lists where id = $1', [listId]);
}

export async function addListMember(listId: string, viewerId: string, username: string) {
  await requireOwnedList(listId, viewerId);
  const u = await one<{ id: string }>('select id from public.profiles where username = $1 and deactivated_at is null', [username]);
  if (!u) throw E.notFound('Akun tidak ditemukan.');
  if (u.id === viewerId) throw E.bad('Tidak perlu menambahkan diri sendiri; list selalu memuat pemiliknya.');
  await q('insert into public.list_members (list_id, user_id) values ($1, $2) on conflict do nothing', [listId, u.id]);
  await q('update public.lists set updated_at = now() where id = $1', [listId]);
}

export async function removeListMember(listId: string, viewerId: string, username: string) {
  await requireOwnedList(listId, viewerId);
  const u = await one<{ id: string }>('select id from public.profiles where username = $1', [username]);
  if (!u) throw E.notFound('Akun tidak ditemukan.');
  await q('delete from public.list_members where list_id = $1 and user_id = $2', [listId, u.id]);
}

export async function subscribeList(listId: string, viewerId: string) {
  const l = await one<{ is_private: boolean; owner_id: string }>('select is_private, owner_id from public.lists where id = $1', [listId]);
  if (!l) throw E.notFound('List tidak ditemukan.');
  if (l.is_private && l.owner_id !== viewerId) throw E.forbidden('List ini privat.', 'list_private');
  await q('insert into public.list_subscribers (list_id, user_id) values ($1, $2) on conflict do nothing', [listId, viewerId]);
}

export async function unsubscribeList(listId: string, viewerId: string) {
  const l = await one<{ owner_id: string }>('select owner_id from public.lists where id = $1', [listId]);
  if (!l) throw E.notFound('List tidak ditemukan.');
  if (l.owner_id === viewerId) throw E.bad('Pemilik list selalu ikut; hapus list kalau tidak dipakai.');
  await q('delete from public.list_subscribers where list_id = $1 and user_id = $2', [listId, viewerId]);
}

// ── Draft ───────────────────────────────────────────────────────────────

export interface DraftRow { id: string; user_id: string; items: unknown[]; reply_to_post_id: string | null; created_at: string; updated_at: string }

function validateDraftItems(items: unknown): Record<string, unknown>[] {
  if (!Array.isArray(items) || items.length < 1 || items.length > 25) throw E.bad('Draft butuh 1–25 item.');
  return items.map((raw, i) => {
    if (!raw || typeof raw !== 'object') throw E.bad(`Item #${i + 1} tidak valid.`);
    const it = raw as Record<string, unknown>;
    const body = String(it.body ?? '').trim();
    if (body.length > 280) throw E.bad(`Item #${i + 1} melebihi 280 karakter.`);
    if (!body && !Array.isArray(it.media_ids) || (!body && Array.isArray(it.media_ids) && it.media_ids.length === 0)) throw E.bad(`Item #${i + 1} kosong.`);
    return {
      body,
      media_ids: Array.isArray(it.media_ids) ? it.media_ids.slice(0, 4).map(String) : [],
      alt_texts: Array.isArray(it.alt_texts) ? it.alt_texts.slice(0, 4).map(String) : [],
      poll: it.poll ?? null, quoted_post_id: it.quoted_post_id ?? null, in_reply_to_post_id: it.in_reply_to_post_id ?? null, reply_scope: it.reply_scope ?? null,
    };
  });
}

export async function listDrafts(viewerId: string, cursor: string | null, limit: number) {
  type C = { t: string; id: string };
  const c = decodeCursor<C>(cursor, env.cursorSecret);
  const rows = await many<DraftRow>(`select * from public.drafts where user_id = $1 and ($2::timestamptz is null or (updated_at, id) < ($2, $3::uuid)) order by updated_at desc, id desc limit $4`, [viewerId, c?.t ?? null, c?.id ?? NIL, limit + 1]);
  const more = rows.length > limit; const page = rows.slice(0, limit); const last = page[page.length - 1];
  return { items: page, next_cursor: more && last ? encodeCursor({ t: last.updated_at, id: last.id }, env.cursorSecret) : null };
}

export async function createDraft(viewerId: string, input: { items: unknown; reply_to_post_id?: string | null }) {
  const items = validateDraftItems(input.items);
  const row = await one<DraftRow>(`insert into public.drafts (user_id, items, reply_to_post_id) values ($1, $2::jsonb, $3) returning *`, [viewerId, JSON.stringify(items), input.reply_to_post_id ?? null]);
  return { draft: row };
}

export async function updateDraft(viewerId: string, draftId: string, input: { items: unknown }) {
  const items = validateDraftItems(input.items);
  const row = await one<DraftRow>(`update public.drafts set items = $1::jsonb, updated_at = now() where id = $2 and user_id = $3 returning *`, [JSON.stringify(items), draftId, viewerId]);
  if (!row) throw E.notFound('Draft tidak ditemukan.');
  return { draft: row };
}

export async function deleteDraft(viewerId: string, draftId: string) {
  await q('delete from public.drafts where id = $1 and user_id = $2', [draftId, viewerId]);
}

// ── Laporan & moderasi ──────────────────────────────────────────────────

const REPORT_REASONS = ['spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'impersonation', 'misinformation', 'other'];

export async function createReport(viewerId: string, input: { target_type: string; target_id: string; reason: string; note?: string }) {
  if (!['post', 'user', 'message'].includes(input.target_type)) throw E.bad('Jenis target tidak dikenal.');
  if (!REPORT_REASONS.includes(input.reason)) throw E.bad('Alasan laporan tidak dikenal.');
  const note = input.note ? String(input.note).trim().slice(0, 500) : null;
  let targetOk = false;
  if (input.target_type === 'post') targetOk = Boolean(await one('select 1 from public.posts where id = $1', [input.target_id]));
  else if (input.target_type === 'user') targetOk = Boolean(await one('select 1 from public.profiles where id = $1', [input.target_id]));
  else targetOk = Boolean(await one('select 1 from public.direct_messages where id = $1', [input.target_id]));
  if (!targetOk) throw E.notFound('Yang dilaporkan tidak ditemukan.');
  const existing = await one('select id from public.reports where reporter_id = $1 and target_type = $2 and target_id = $3', [viewerId, input.target_type, input.target_id]);
  if (existing) return { report: existing, already_reported: true };
  const row = await one<{ id: string; status: string; created_at: string }>(
    `insert into public.reports (reporter_id, target_type, target_id, reason, note) values ($1, $2, $3, $4, $5) returning id, status, created_at`,
    [viewerId, input.target_type, input.target_id, input.reason, note]);
  return { report: row, already_reported: false };
}

export async function adminListReports(status: string | null, cursor: string | null, limit: number) {
  type C = { t: string; id: string };
  const c = decodeCursor<C>(cursor, env.cursorSecret);
  const rows = await many<{
    id: string; reporter_id: string; reporter_username: string; target_type: string; target_id: string; reason: string; note: string | null;
    status: string; reviewed_by: string | null; reviewed_at: string | null; created_at: string; target_preview: string | null; target_username: string | null;
  }>(
    `select r.*, rp.username as reporter_username,
            case r.target_type when 'post' then (select left(p.body, 200) from public.posts p where p.id = r.target_id)
                               when 'message' then (select left(m.body, 200) from public.direct_messages m where m.id = r.target_id)
                               when 'user' then (select p.bio from public.profiles p where p.id = r.target_id) end as target_preview,
            case r.target_type when 'post' then (select p.username from public.posts p join public.profiles pr on pr.id = p.author_id where p.id = r.target_id)
                               when 'message' then (select pr.username from public.direct_messages m join public.profiles pr on pr.id = m.sender_id where m.id = r.target_id)
                               when 'user' then (select p.username from public.profiles p where p.id = r.target_id) end as target_username
       from public.reports r join public.profiles rp on rp.id = r.reporter_id
      where ($1::text is null or r.status = $1) and ($2::timestamptz is null or (r.created_at, r.id) < ($2, $3::uuid))
      order by r.created_at desc, r.id desc limit $4`,
    [status || null, c?.t ?? null, c?.id ?? NIL, limit + 1]);
  const more = rows.length > limit; const page = rows.slice(0, limit); const last = page[page.length - 1];
  return { items: page, next_cursor: more && last ? encodeCursor({ t: last.created_at, id: last.id }, env.cursorSecret) : null };
}

export async function adminUpdateReport(adminId: string, reportId: string, input: { status: string; action?: string | null }) {
  if (!['open', 'reviewing', 'actioned', 'dismissed'].includes(input.status)) throw E.bad('Status laporan tidak dikenal.');
  const report = await one<{ id: string; target_type: string; target_id: string }>('select id, target_type, target_id from public.reports where id = $1', [reportId]);
  if (!report) throw E.notFound('Laporan tidak ditemukan.');
  const action = input.action || null;
  if (action) {
    if (action === 'soft_delete_post') {
      if (report.target_type !== 'post') throw E.bad('Aksi ini hanya untuk laporan post.');
      await q(`update public.posts set deleted_at = coalesce(deleted_at, now()) where id = $1`, [report.target_id]);
      await q('delete from public.direct_messages set deleted_at = coalesce(deleted_at, now()) where id = $1 and $2 = \'message\'', [report.target_id, report.target_type]);
    } else if (action === 'suspend_user') {
      const userId = report.target_type === 'user' ? report.target_id
        : report.target_type === 'post' ? (await one<{ author_id: string }>('select author_id from public.posts where id = $1', [report.target_id]))?.author_id
        : (await one<{ sender_id: string }>('select sender_id from public.direct_messages where id = $1', [report.target_id]))?.sender_id;
      if (!userId) throw E.notFound('Pengguna target tidak ditemukan.');
      await q('update public.profiles set is_suspended = true where id = $1', [userId]);
      await q('delete from public.sessions where user_id = $1', [userId]);
    } else if (action === 'dismiss') {
      // Hanya menandai selesai tanpa aksi.
    } else throw E.bad('Aksi moderasi tidak dikenal.');
  }
  const row = await one('update public.reports set status = $1, reviewed_by = $2, reviewed_at = now() where id = $3 returning *', [input.status, adminId, reportId]);
  return { report: row };
}

export async function adminSetSuspended(username: string, suspended: boolean, reason?: string) {
  const p = await one<{ id: string; role: string }>('select id, role from public.profiles where username = $1', [username]);
  if (!p) throw E.notFound('Akun tidak ditemukan.');
  if (p.role === 'admin' && suspended) throw E.forbidden('Admin tidak bisa ditangguhkan lewat sini.', 'admin_protected');
  await q('update public.profiles set is_suspended = $1 where id = $2', [suspended, p.id]);
  if (suspended) await q('delete from public.sessions where user_id = $1', [p.id]);
  if (suspended && reason) console.log(`[mod] suspend @${username}: ${reason.slice(0, 200)}`);
  return { suspended };
}

// ── Push ────────────────────────────────────────────────────────────────

export async function pushConfig() {
  return { vapid_public_key: env.vapid.publicKey || null, enabled: Boolean(env.vapid.publicKey && env.vapid.privateKey) };
}

export async function savePushSubscription(viewerId: string, input: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent: string | null) {
  const endpoint = String(input.endpoint ?? '').trim();
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 2048) throw E.bad('Endpoint push tidak valid.');
  const p256dh = String(input.keys?.p256dh ?? ''); const auth = String(input.keys?.auth ?? '');
  if (!p256dh || !auth) throw E.bad('Kunci subscription tidak lengkap.');
  const row = await one<{ id: string }>(
    `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) values ($1, $2, $3, $4, $5)
     on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent
     returning id`, [viewerId, endpoint, p256dh, auth, (userAgent || '').slice(0, 300) || null]);
  return { id: row!.id };
}

export async function removePushSubscription(viewerId: string, endpoint: string) {
  await q('delete from public.push_subscriptions where user_id = $1 and endpoint = $2', [viewerId, endpoint]);
}

export async function enqueuePushJobs(userId: string, kind: 'notification' | 'dm', refId: string) {
  await q('insert into public.push_jobs (user_id, kind, ref_id) values ($1, $2, $3)', [userId, kind, refId]);
}

// ── Sistem: health, cron ────────────────────────────────────────────────

export async function health() {
  const row = await one<{ now: string }>('select now() as now');
  return { ok: true, db: Boolean(row?.now), version: process.env.npm_package_version || '0.1.0', time: row?.now };
}

export async function cronReconcile() {
  await q('select public.reconcile_counters()');
  return { ok: true };
}

export async function cronPrune() {
  const deleted: Record<string, number> = {};
  deleted.rate_limits = (await q(`delete from public.rate_limits where window_start < now() - interval '1 day'`)).rowCount ?? 0;
  deleted.post_views = (await q(`delete from public.post_views where created_at < now() - interval '30 hours'`)).rowCount ?? 0;
  deleted.verification_codes = (await q(`delete from public.verification_codes where expires_at < now() - interval '1 day'`)).rowCount ?? 0;
  deleted.idempotency_keys = (await q(`delete from public.idempotency_keys where created_at < now() - interval '1 day'`)).rowCount ?? 0;
  deleted.push_jobs = (await q(`delete from public.push_jobs where sent_at is not null and sent_at < now() - interval '7 days'`)).rowCount ?? 0;
  const orphanRows = await many<{ id: string }>(
    `select a.id from public.media_assets a
      where a.deleted_at is null and a.status <> 'uploading' and a.created_at < now() - interval '24 hours'
        and not exists (select 1 from public.post_media pm where pm.media_id = a.id)
        and not exists (select 1 from public.direct_messages dm where dm.media_asset_id = a.id)
        and not exists (select 1 from public.profiles p where p.avatar_asset_id = a.id or p.cover_asset_id = a.id)
        and not exists (select 1 from public.profile_avatar_history h where h.media_asset_id = a.id)
      limit 200`).catch(async () => many<{ id: string }>(
    `select a.id from public.media_assets a
      where a.deleted_at is null and a.status <> 'uploading' and a.created_at < now() - interval '24 hours'
        and not exists (select 1 from public.post_media pm where pm.media_id = a.id)
        and not exists (select 1 from public.direct_messages dm where dm.media_asset_id = a.id)
        and not exists (select 1 from public.profiles p where p.avatar_asset_id = a.id or p.cover_asset_id = a.id)
      limit 200`));
  let orphanMedia = 0;
  for (const r of orphanRows) {
    const res = await q(`update public.media_assets set deleted_at = now() where id = $1 and deleted_at is null`, [r.id]);
    orphanMedia += res.rowCount ?? 0;
  }
  deleted.media_assets = orphanMedia;
  return { ok: true, deleted };
}

// State viewer terhadap satu post (tombol like/repost/bookmark).
export async function getViewerPostState(postId: string, viewerId: string | null) {
  if (!viewerId) return { liked: false, reposted: false, bookmarked: false };
  const [l, r, b] = await Promise.all([
    one('select 1 from public.likes where post_id = $1 and user_id = $2', [postId, viewerId]),
    one('select 1 from public.reposts where post_id = $1 and user_id = $2', [postId, viewerId]),
    one('select 1 from public.bookmarks where post_id = $1 and user_id = $2', [postId, viewerId]),
  ]);
  return { liked: Boolean(l), reposted: Boolean(r), bookmarked: Boolean(b) };
}

// Daftar yang like / repost, cursor {t, u}.
export async function listEngagers(postId: string, kind: 'likes' | 'reposts', viewerId: string | null, cursor: string | null, limit: number) {
  const post = await one<{ id: string }>('select id from public.posts where id = $1 and deleted_at is null', [postId]);
  if (!post) throw E.notFound();
  type Cur = { t: string; u: string };
  const c = cursor ? decodeCursor<Cur>(cursor, env.cursorSecret) : null;
  const table = kind === 'likes' ? 'public.likes' : 'public.reposts';
  const rows = await many<{ user_id: string; created_at: string; username: string; display_name: string; is_protected: boolean; avatar_key: string | null }>(
    `select e.user_id, e.created_at, p.username, p.display_name, p.is_protected, av.storage_key as avatar_key
       from ${table} e join public.profiles p on p.id = e.user_id
       left join public.media_assets av on av.id = p.avatar_asset_id
      where e.post_id = $1
        and not exists (select 1 from public.blocks bl where (bl.blocker_id = $2 and bl.blocked_id = e.user_id) or (bl.blocker_id = e.user_id and bl.blocked_id = $2))
        and ($3::timestamptz is null or (e.created_at, e.user_id) < ($3, $4::uuid))
      order by e.created_at desc, e.user_id desc limit $5`,
    [postId, viewerId ?? NIL, c?.t ?? null, c?.u ?? NIL, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({ user: toUser({ id: r.user_id, username: r.username, display_name: r.display_name, avatar_key: r.avatar_key, is_protected: r.is_protected }), at: r.created_at })),
    next_cursor: hasMore && last ? encodeCursor({ t: last.created_at, u: last.user_id }, env.cursorSecret) : null,
  };
}

export { mediaUrl };
