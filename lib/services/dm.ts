import type { PoolClient } from 'pg';
import { many, one, q, tx } from '../db';
import { env } from '../env';
import { E } from '../http';
import { decodeCursor, encodeCursor } from '../token';
import { assetUrls, type MediaAssetRow } from './media';
import { NIL, toUser, type UserSummary } from './users';

export interface ConversationRow { id: string; kind: 'direct' | 'group'; dm_key: string | null; created_by: string | null; created_at: string; last_message_at: string | null }
export interface ParticipantRow { conversation_id: string; user_id: string; role: string; request_state: 'inbox' | 'request' | 'hidden'; unread_count: number; last_read_message_id: string | null; last_message_at: string | null; joined_at: string; username: string; display_name: string; avatar_key: string | null; is_protected: boolean }

export function directKey(a: string, b: string): string {
  return [a, b].sort().join(':');
}

export async function isParticipant(convId: string, userId: string): Promise<{ request_state: 'inbox' | 'request' | 'hidden'; role: string } | null> {
  return one('select request_state, role from public.conversation_participants where conversation_id = $1 and user_id = $2', [convId, userId]);
}

async function loadParticipants(convId: string, db?: PoolClient): Promise<ParticipantRow[]> {
  const sql = `select cp.conversation_id, cp.user_id, cp.role, cp.request_state, cp.unread_count, cp.last_read_message_id, cp.last_message_at, cp.joined_at,
                      p.username, p.display_name, av.storage_key as avatar_key, p.is_protected
                 from public.conversation_participants cp join public.profiles p on p.id = cp.user_id
                 left join public.media_assets av on av.id = p.avatar_asset_id
                where cp.conversation_id = $1 order by cp.joined_at, cp.user_id`;
  const res = db ? await db.query<ParticipantRow>(sql, [convId]) : { rows: await many<ParticipantRow>(sql, [convId]) };
  return res.rows;
}

function participantUser(p: ParticipantRow): UserSummary {
  return toUser({ id: p.user_id, username: p.username, display_name: p.display_name, avatar_key: p.avatar_key, is_protected: p.is_protected });
}

export async function getConversationView(convId: string, viewerId: string) {
  const conv = await one<ConversationRow>('select * from public.conversations where id = $1', [convId]);
  if (!conv) throw E.notFound('Percakapan tidak ditemukan.');
  const parts = await loadParticipants(convId);
  const me = parts.find((p) => p.user_id === viewerId);
  if (!me || me.request_state === 'hidden') throw E.notFound('Percakapan tidak ditemukan.');
  return {
    conversation: {
      id: conv.id, kind: conv.kind, created_at: conv.created_at, last_message_at: conv.last_message_at, request_state: me.request_state,
      unread_count: me.unread_count, participants: parts.filter((p) => p.user_id !== viewerId).map((p) => ({ ...participantUser(p), request_state: p.request_state })),
    },
    participants: parts.map((p) => ({ ...participantUser(p), role: p.role, request_state: p.request_state })),
  };
}

export type DmPolicy = 'everyone' | 'followers' | 'none';

// Aturan DM untuk percakapan direct antara viewer dan satu lawan bicara.
async function directPolicyState(viewerId: string, otherId: string): Promise<'inbox' | 'request'> {
  const other = await one<{ dm_policy: DmPolicy }>('select dm_policy from public.profiles where id = $1', [otherId]);
  if (!other) throw E.notFound('Akun tidak ditemukan.');
  const blocked = await one('select 1 from public.blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)', [viewerId, otherId]);
  if (blocked) throw E.forbidden('Tidak bisa mengirim pesan ke akun ini.', 'blocked');
  if (other.dm_policy === 'none') throw E.forbidden('Akun ini tidak menerima pesan langsung.', 'dm_not_allowed');
  if (other.dm_policy === 'followers') {
    const follows = await one(`select 1 from public.follows where follower_id = $1 and followee_id = $2 and state = 'accepted'`, [otherId, viewerId]);
    return follows ? 'inbox' : 'request';
  }
  return 'inbox';
}

export async function createOrGetConversation(viewerId: string, usernames: string[]) {
  const clean = [...new Set(usernames.map((u) => u.trim()).filter(Boolean))];
  if (!clean.length) throw E.bad('Pilih minimal satu akun.');
  if (clean.length > 8) throw E.bad('Maksimal 8 akun lain.');
  const found = await many<{ id: string; username: string; dm_policy: DmPolicy; is_protected: boolean }>(
    'select id, username, dm_policy, is_protected from public.profiles where username = any($1::citext[]) and deactivated_at is null', [clean]);
  if (found.length !== clean.length) throw E.notFound('Ada akun yang tidak ditemukan.');
  if (found.some((f) => f.id === viewerId)) throw E.bad('Tidak bisa memulai percakapan dengan diri sendiri.');
  if (clean.length === 1) {
    const other = found[0];
    const key = directKey(viewerId, other.id);
    const result = await tx(async (client) => {
      let conv = (await client.query<ConversationRow>('select * from public.conversations where dm_key = $1', [key])).rows[0];
      if (!conv) {
        const state = await directPolicyState(viewerId, other.id);
        const ins = await client.query<ConversationRow>('insert into public.conversations (kind, dm_key, created_by) values (\'direct\', $1, $2) returning *', [key, viewerId]);
        conv = ins.rows[0];
        await client.query(`insert into public.conversation_participants (conversation_id, user_id, role, request_state) values ($1, $2, 'owner', 'inbox') on conflict do nothing`, [conv.id, viewerId]);
        await client.query(`insert into public.conversation_participants (conversation_id, user_id, role, request_state) values ($1, $2, 'member', $3) on conflict do nothing`, [conv.id, other.id, state]);
      } else {
        // buka kembali percakapan yang disembunyikan untuk viewer
        await client.query(`update public.conversation_participants set request_state = 'inbox' where conversation_id = $1 and user_id = $2 and request_state = 'hidden'`, [conv.id, viewerId]);
      }
      const mine = await client.query<{ request_state: string }>('select request_state from public.conversation_participants where conversation_id = $1 and user_id = $2', [conv.id, viewerId]);
      return { conversation: conv, request_state: mine.rows[0]?.request_state ?? 'inbox' };
    });
    const view = await getConversationView(result.conversation.id, viewerId);
    return { conversation: view.conversation, request_state: result.request_state, created: false };
  }
  // Grup
  for (const f of found) {
    const blocked = await one('select 1 from public.blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)', [viewerId, f.id]);
    if (blocked) throw E.forbidden('Tidak bisa menambahkan akun ini.', 'blocked');
    if (f.dm_policy === 'none') throw E.forbidden('Salah satu akun tidak menerima pesan langsung.', 'dm_not_allowed');
  }
  const conv = await tx(async (client) => {
    const ins = await client.query<ConversationRow>(`insert into public.conversations (kind, dm_key, created_by) values ('group', null, $1) returning *`, [viewerId]);
    const c = ins.rows[0];
    await client.query(`insert into public.conversation_participants (conversation_id, user_id, role, request_state) values ($1, $2, 'owner', 'inbox')`, [c.id, viewerId]);
    for (const f of found) await client.query(`insert into public.conversation_participants (conversation_id, user_id, role, request_state) values ($1, $2, 'member', 'inbox')`, [c.id, f.id]);
    return c;
  });
  const view = await getConversationView(conv.id, viewerId);
  return { conversation: view.conversation, request_state: 'inbox', created: true };
}

export async function listConversations(viewerId: string, tab: 'inbox' | 'requests', cursor: string | null, limit: number) {
  const state = tab === 'requests' ? 'request' : 'inbox';
  const c = cursor ? decodeCursor<{ t: string | null; id: string }>(cursor, env.cursorSecret) : null;
  const rows = await many<ParticipantRow & { kind: string; last_message_at_conv: string | null; last_body: string | null; last_sender_id: string | null; last_msg_at: string | null; last_deleted: string | null; last_media: string | null }>(
    `select cp.conversation_id, cp.user_id, cp.role, cp.request_state, cp.unread_count, cp.last_read_message_id, cp.last_message_at, cp.joined_at,
            p.username, p.display_name, av.storage_key as avatar_key, p.is_protected,
            conv.kind, conv.last_message_at as last_message_at_conv, lm.body as last_body, lm.sender_id as last_sender_id, lm.created_at as last_msg_at, lm.deleted_at as last_deleted, lm.media_asset_id as last_media
       from public.conversation_participants cp
       join public.conversations conv on conv.id = cp.conversation_id
       join public.profiles p on p.id = cp.user_id
       left join public.media_assets av on av.id = p.avatar_asset_id
       left join lateral (select m.* from public.direct_messages m where m.conversation_id = cp.conversation_id order by m.created_at desc, m.id desc limit 1) lm on true
      where cp.user_id = $1 and cp.request_state = $2
        and ($3::timestamptz is null or (conv.last_message_at, conv.id) < ($3, $4::uuid))
      order by conv.last_message_at desc nulls last, conv.id desc limit $5`,
    [viewerId, state, c?.t ?? null, c?.id ?? NIL, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const convIds = page.map((r) => r.conversation_id);
  const allParts = convIds.length
    ? await many<ParticipantRow>(
        `select cp.conversation_id, cp.user_id, cp.role, cp.request_state, cp.unread_count, cp.last_read_message_id, cp.last_message_at, cp.joined_at,
                p.username, p.display_name, av.storage_key as avatar_key, p.is_protected
           from public.conversation_participants cp join public.profiles p on p.id = cp.user_id left join public.media_assets av on av.id = p.avatar_asset_id
          where cp.conversation_id = any($1::uuid[]) and cp.request_state <> 'hidden'`, [convIds])
    : [];
  const items = page.map((r) => {
    const others = allParts.filter((p) => p.conversation_id === r.conversation_id && p.user_id !== viewerId);
    // baris terakhir bisa milik peserta lain; cari peserta "utama" untuk direct lewat semua peserta
    const other = others[0];
    return {
      id: r.conversation_id, kind: r.kind as 'direct' | 'group', request_state: r.request_state, unread_count: r.unread_count,
      last_message_at: r.last_message_at_conv, last_message: r.last_msg_at ? { body: r.last_deleted ? '' : (r.last_body ?? ''), deleted: Boolean(r.last_deleted), has_media: Boolean(r.last_media), sender_id: r.last_sender_id, created_at: r.last_msg_at } : null,
      participants: others.map((p) => participantUser(p)),
      title: r.kind === 'group' ? others.map((p) => p.display_name).join(', ') : (other ? other.display_name : 'Percakapan'),
      avatar_url: r.kind === 'group' ? null : (other ? participantUser(other).avatar_url : null),
    };
  });
  const last = page[page.length - 1];
  return { items, next_cursor: hasMore && last ? encodeCursor({ t: last.last_message_at_conv, id: last.conversation_id }, env.cursorSecret) : null };
}

export async function unreadDmCounts(viewerId: string): Promise<{ unread: number; requests: number }> {
  const row = await one<{ unread: number; requests: number }>(
    `select coalesce(sum(unread_count) filter (where request_state = 'inbox'), 0)::int as unread,
            count(*) filter (where request_state = 'request')::int as requests
       from public.conversation_participants where user_id = $1`, [viewerId]);
  return row ?? { unread: 0, requests: 0 };
}

export interface MessageView { id: string; conversation_id: string; sender: UserSummary; body: string; media: { id: string; kind: string; url: string | null; thumb_url: string | null; width: number | null; height: number | null; blur_hash: string | null } | null; created_at: string; edited_at: string | null; deleted: boolean }

async function hydrateMessages(rows: MessageRow[], viewerId: string): Promise<MessageView[]> {
  if (!rows.length) return [];
  const senderIds = [...new Set(rows.map((r) => r.sender_id))];
  const senders = await many<{ id: string; username: string; display_name: string; is_protected: boolean; avatar_key: string | null }>(
    `select p.id, p.username, p.display_name, p.is_protected, av.storage_key as avatar_key from public.profiles p left join public.media_assets av on av.id = p.avatar_asset_id where p.id = any($1::uuid[])`, [senderIds]);
  const smap = new Map(senders.map((s) => [s.id, s]));
  const mediaIds = [...new Set(rows.map((r) => r.media_asset_id).filter((x): x is string => Boolean(x)))];
  const media = mediaIds.length ? await many<MediaAssetRow>('select * from public.media_assets where id = any($1::uuid[])', [mediaIds]) : [];
  const mediaMap = new Map(media.map((m) => [m.id, m]));
  return rows.map((r) => {
    const m = r.media_asset_id ? mediaMap.get(r.media_asset_id) : undefined;
    const urls = m ? assetUrls(m) : null;
    return {
      id: r.id, conversation_id: r.conversation_id, body: r.deleted_at ? '' : r.body, created_at: r.created_at, edited_at: r.edited_at, deleted: Boolean(r.deleted_at),
      sender: toUser(smap.get(r.sender_id) ?? { id: r.sender_id, username: 'unknown', display_name: 'Pengguna', avatar_key: null, is_protected: false }),
      media: m && m.status === 'ready' ? { id: m.id, kind: m.kind, url: urls?.url ?? null, thumb_url: urls?.thumb ?? null, width: m.width, height: m.height, blur_hash: m.blur_hash } : null,
    };
  });
}

interface MessageRow { id: string; conversation_id: string; sender_id: string; body: string; media_asset_id: string | null; client_nonce: string | null; created_at: string; edited_at: string | null; deleted_at: string | null }

const MSG_SELECT = `select m.id, m.conversation_id, m.sender_id, m.body, m.media_asset_id, m.client_nonce, m.created_at, m.edited_at, m.deleted_at,
       p.username, p.display_name, av.storage_key as avatar_key, p.is_protected
  from public.direct_messages m join public.profiles p on p.id = m.sender_id left join public.media_assets av on av.id = p.avatar_asset_id`;

export async function listMessages(convId: string, viewerId: string, opts: { before?: string | null; after?: string | null; limit: number }) {
  const part = await isParticipant(convId, viewerId);
  if (!part || part.request_state === 'hidden') throw E.notFound('Percakapan tidak ditemukan.');
  let rows: MessageRow[];
  if (opts.after) {
    const anchor = await one<MessageRow>('select * from public.direct_messages where id = $1 and conversation_id = $2', [opts.after, convId]);
    if (!anchor) throw E.notFound('Pesan tidak ditemukan.');
    rows = await many<MessageRow>(`${MSG_SELECT} where m.conversation_id = $1 and (m.created_at, m.id) > ($2, $3::uuid) order by m.created_at asc, m.id asc limit $4`, [convId, anchor.created_at, anchor.id, opts.limit]);
    return { items: await hydrateMessages(rows, viewerId), next_cursor: null };
  }
  type Cur = { t: string; id: string };
  const c = opts.before ? decodeCursor<Cur>(opts.before, env.cursorSecret) : null;
  rows = await many<MessageRow>(
    `${MSG_SELECT} where m.conversation_id = $1 and ($2::timestamptz is null or (m.created_at, m.id) < ($2, $3::uuid)) order by m.created_at desc, m.id desc limit $4`,
    [convId, c?.t ?? null, c?.id ?? NIL, opts.limit + 1],
  );
  const hasMore = rows.length > opts.limit;
  const page = rows.slice(0, opts.limit).reverse();
  const oldest = page[0];
  return { items: await hydrateMessages(page, viewerId), next_cursor: hasMore && oldest ? encodeCursor({ t: oldest.created_at, id: oldest.id }, env.cursorSecret) : null };
}

export async function sendMessage(convId: string, viewerId: string, input: { body: string; client_nonce?: string | null; media_asset_id?: string | null }): Promise<{ message: MessageView; duplicate: boolean }> {
  const body = (input.body ?? '').trim();
  if (body.length > 1000) throw E.bad('Pesan maksimal 1000 karakter.');
  if (!body && !input.media_asset_id) throw E.bad('Pesan tidak boleh kosong.');
  const part = await isParticipant(convId, viewerId);
  if (!part || part.request_state === 'hidden') throw E.notFound('Percakapan tidak ditemukan.');
  const conv = await one<ConversationRow>('select * from public.conversations where id = $1', [convId]);
  if (!conv) throw E.notFound('Percakapan tidak ditemukan.');
  const parts = await loadParticipants(convId);
  const others = parts.filter((p) => p.user_id !== viewerId && p.request_state !== 'hidden');
  if (conv.kind === 'direct' && others.length) {
    const blocked = await one('select 1 from public.blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)', [viewerId, others[0].user_id]);
    if (blocked) throw E.forbidden('Tidak bisa mengirim pesan.', 'blocked');
  }
  if (input.media_asset_id) {
    const asset = await one<MediaAssetRow>('select * from public.media_assets where id = $1', [input.media_asset_id]);
    if (!asset || asset.owner_id !== viewerId || asset.status !== 'ready' || asset.deleted_at) throw E.bad('Media tidak valid atau belum siap.');
  }
  const inserted = await tx(async (client) => {
    // Balas message request → otomatis jadi inbox untuk pengirim.
    await client.query(`update public.conversation_participants set request_state = 'inbox' where conversation_id = $1 and user_id = $2 and request_state = 'request'`, [convId, viewerId]);
    const ins = await client.query<MessageRow>(
      `insert into public.direct_messages (conversation_id, sender_id, body, media_asset_id, client_nonce) values ($1, $2, $3, $4, coalesce($5::uuid, gen_random_uuid()))
       on conflict (conversation_id, sender_id, client_nonce) do nothing returning *`,
      [convId, viewerId, body, input.media_asset_id ?? null, input.client_nonce ?? null],
    );
    if (ins.rowCount) return { row: ins.rows[0], duplicate: false };
    const existing = await client.query<MessageRow>('select * from public.direct_messages where conversation_id = $1 and sender_id = $2 and client_nonce = $3', [convId, viewerId, input.client_nonce]);
    return { row: existing.rows[0], duplicate: true };
  });
  const full = await many<MessageRow>(`${MSG_SELECT} where m.id = $1`, [inserted.row.id]);
  const [message] = await hydrateMessages(full, viewerId);
  return { message, duplicate: inserted.duplicate };
}

export async function deleteMessage(messageId: string, viewerId: string): Promise<void> {
  const msg = await one<MessageRow>('select * from public.direct_messages where id = $1', [messageId]);
  if (!msg || msg.sender_id !== viewerId) throw E.notFound('Pesan tidak ditemukan.');
  await q('update public.direct_messages set deleted_at = now() where id = $1 and deleted_at is null', [messageId]);
}

export async function markConversationRead(convId: string, viewerId: string, lastMessageId: string): Promise<{ unread_count: number }> {
  const part = await isParticipant(convId, viewerId);
  if (!part || part.request_state === 'hidden') throw E.notFound('Percakapan tidak ditemukan.');
  const msg = await one<MessageRow>('select * from public.direct_messages where id = $1 and conversation_id = $2', [lastMessageId, convId]);
  if (!msg) throw E.notFound('Pesan tidak ditemukan.');
  const cp = await one<{ last_read_message_id: string | null }>('select last_read_message_id from public.conversation_participants where conversation_id = $1 and user_id = $2', [convId, viewerId]);
  let advance = true;
  if (cp?.last_read_message_id) {
    const prev = await one<MessageRow>('select * from public.direct_messages where id = $1', [cp.last_read_message_id]);
    if (prev && (prev.created_at > msg.created_at || (prev.created_at === msg.created_at && prev.id >= msg.id))) advance = false;
  }
  if (advance) await q('update public.conversation_participants set last_read_message_id = $1 where conversation_id = $2 and user_id = $3', [lastMessageId, convId, viewerId]);
  return { unread_count: 0 };
}

export async function acceptRequest(convId: string, viewerId: string): Promise<void> {
  const part = await isParticipant(convId, viewerId);
  if (!part || part.request_state === 'hidden') throw E.notFound('Permintaan tidak ditemukan.');
  await q(`update public.conversation_participants set request_state = 'inbox' where conversation_id = $1 and user_id = $2 and request_state = 'request'`, [convId, viewerId]);
}

export async function hideConversation(convId: string, viewerId: string): Promise<void> {
  const part = await isParticipant(convId, viewerId);
  if (!part || part.request_state === 'hidden') throw E.notFound('Percakapan tidak ditemukan.');
  await q(`update public.conversation_participants set request_state = 'hidden', unread_count = 0 where conversation_id = $1 and user_id = $2`, [convId, viewerId]);
}

export async function searchMessages(convId: string, viewerId: string, queryText: string, cursor: string | null, limit: number) {
  const part = await isParticipant(convId, viewerId);
  if (!part || part.request_state === 'hidden') throw E.notFound('Percakapan tidak ditemukan.');
  const term = queryText.trim();
  if (!term) throw E.bad('Kata kunci pencarian kosong.');
  const escaped = term.replace(/[\\%_]/g, (m) => '\\' + m);
  type Cur = { t: string; id: string };
  const c = cursor ? decodeCursor<Cur>(cursor, env.cursorSecret) : null;
  const rows = await many<MessageRow>(
    `${MSG_SELECT} where m.conversation_id = $1 and m.deleted_at is null and m.body ilike '%' || $2 || '%' escape '\\'
        and ($3::timestamptz is null or (m.created_at, m.id) < ($3, $4::uuid))
      order by m.created_at desc, m.id desc limit $5`,
    [convId, escaped, c?.t ?? null, c?.id ?? NIL, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  return { items: await hydrateMessages(page, viewerId), next_cursor: hasMore ? encodeCursor({ t: page[page.length - 1].created_at, id: page[page.length - 1].id }, env.cursorSecret) : null };
}
