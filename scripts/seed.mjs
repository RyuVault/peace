// Seed data demo Peace: akun, follow, post, balasan, like, bookmark, polling.
// Idempoten: kalau profil demo sudah ada, seed dilewati kecuali `--force`.
import pg from 'pg';
import { randomBytes, scrypt as _scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { resolveDatabaseUrl, runMigrations } from './migrate.mjs';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scrypt = promisify(_scrypt);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PASSWORD = 'peace1234';
async function hash(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
}

const USERS = [
  { username: 'ryo', name: 'Ryo', bio: 'Membangun Peace, ruang obrolan yang tenang.', location: 'Jakarta', website: 'https://peace.local', role: 'admin', topics: ['tech', 'gaming', 'music'] },
  { username: 'maya', name: 'Maya Kusuma', bio: 'Desain produk & kopi. Suka warna hijau.', location: 'Bandung', topics: ['art', 'tech', 'food'] },
  { username: 'bima', name: 'Bima Pratama', bio: 'Ngoding, ngopi, ngobrol soal AI.', location: 'Yogyakarta', topics: ['tech', 'science'] },
  { username: 'sari', name: 'Sari Wulandari', bio: 'Fotografi jalanan & cerita perjalanan.', location: 'Denpasar', topics: ['travel', 'art'] },
  { username: 'dewi', name: 'Dewi Lestari', bio: 'Musik, film, dan buku.', location: 'Jakarta', topics: ['music', 'entertainment', 'art'] },
  { username: 'arif', name: 'Arif Hidayat', bio: 'Sepak bola dan sepak bola.', location: 'Surabaya', topics: ['sports', 'news'] },
  { username: 'nadia', name: 'Nadia Putri', bio: 'Masak santai, resep sederhana.', location: 'Malang', topics: ['food', 'travel'] },
];

const POSTS = [
  ['ryo', 'Selamat datang di Peace 🌿 Ruang kecil untuk ngobrol tanpa ribut. Coba post pertamamu pakai #Peace #tech'],
  ['maya', 'Palet Material You itu enak banget buat eksperimen warna. Seed jade + dark mode = tenang. #art #design'],
  ['bima', 'Baru selesai refactor API pakai Next.js 16 App Router. Route handler + zod + transaksi. #tech #coding'],
  ['sari', 'Sunset di Pantai Sanur tadi sore benar-benar bersih. #travel #photography'],
  ['dewi', 'Lagi dengerin album lama dan sadar aransemennya masih juara. Ada rekomendasi album minggu ini? #music'],
  ['arif', 'Liga seru malam ini! Tim tamu main rapi banget. #sports'],
  ['nadia', 'Resep cepat hari ini: nasi goreng kecap, 10 menit jadi. #food'],
  ['ryo', 'Rencana Peace minggu ini: DM, notifikasi, dan pencarian yang lebih pintar. Mau fitur apa dulu? #tech'],
  ['maya', 'Tips kecil: pakai 8dp grid buat spacing, semuanya langsung terasa rapi. #design #art'],
  ['bima', 'AI lokal makin ringan, sekarang bisa jalan di laptop biasa. #tech #science'],
  ['sari', 'Tiga hari di Bali, tiga hal: pagi sepi, siang angin, malam hangat. #travel'],
  ['dewi', 'Playlist kerja hari ini: jazz, lo-fi, sedikit synth. #music'],
  ['arif', 'Latihan pagi sebelum kerja ternyata bikin mood lebih baik. #sports'],
  ['nadia', 'Kopi tubruk + roti bakar = kombinasi yang tidak pernah salah. #food'],
  ['ryo', 'Kalau kamu nemu bug di Peace, laporin lewat tombol lapor ya. #tech'],
  ['maya', 'Sketsa cepat sebelum tidur. Bentuk 4–28–pill itu ternyata enak dipakai di semuanya. #art'],
];

const REPLIES = [
  [0, 'maya', 'Selamat datang! Tampilannya adem banget.'],
  [0, 'bima', 'Siap, langsung coba posting. 🌿'],
  [1, 'ryo', 'Seed jade pilihan bagus, coba juga plum buat variasi.'],
  [2, 'dewi', 'Zod bikin validasi rapi ya.'],
  [4, 'maya', 'Coba album yang tahun lalu rilis, enak buat kerja.'],
  [5, 'ryo', 'Setuju, pertandingan tadi ketat.'],
  [6, 'sari', 'Resepnya boleh dong di-share lengkap.'],
  [7, 'nadia', 'Vote DM dulu!'],
];

const POLL = { postIndex: 7, options: ['DM & notifikasi', 'Pencarian', 'Mode gelap ekstra'], votes: [['maya', 0], ['bima', 1], ['dewi', 0], ['sari', 1], ['arif', 2]] };

function loadEnvLocal() {
  const f = path.join(root, '.env.local');
  if (!existsSync(f)) return;
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

async function main() {
  loadEnvLocal();
  const url = resolveDatabaseUrl();
  const force = process.argv.includes('--force');
  let client;
  for (let attempt = 0; attempt < 20; attempt++) {
    client = new pg.Client({ connectionString: url });
    try { await client.connect(); break; } catch (err) {
      if (attempt === 19) throw err;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  try {
    await runMigrations(url);
    const existing = await client.query(`select count(*)::int as n from public.profiles where username = 'ryo'`);
    if (existing.rows[0].n > 0 && !force) {
      console.log('[seed] data demo sudah ada — dilewati (pakai --force untuk seed ulang)');
      return;
    }
    if (force) {
      await client.query(`delete from public.auth_users where email like '%@peace.local'`);
    }
    await client.query('begin');
    const pw = await hash(PASSWORD);
    const ids = {};
    for (const u of USERS) {
      const a = await client.query(
        `insert into public.auth_users (email, password_hash, email_verified_at, signup_birth_date)
         values ($1, $2, now(), date '1996-05-12')
         on conflict (email) do update set password_hash = excluded.password_hash
         returning id`,
        [`${u.username}@peace.local`, pw],
      );
      const id = a.rows[0].id;
      ids[u.username] = id;
      await client.query(
        `insert into public.profiles (id, username, display_name, bio, location, website, role, birth_date, seed_color, locale, onboarded_at)
         values ($1, $2, $3, $4, $5, $6, $7, date '1996-05-12', $8, 'id', now())
         on conflict (id) do update set display_name = excluded.display_name, bio = excluded.bio, location = excluded.location, website = excluded.website, role = excluded.role, onboarded_at = now()`,
        [id, u.username, u.name, u.bio, u.location || null, u.website || null, u.role || 'user', ['jade', 'clay', 'amber', 'plum', 'slate'][USERS.indexOf(u) % 5]],
      );
      for (const topic of u.topics) {
        await client.query(`insert into public.user_interests (user_id, topic) values ($1, $2) on conflict do nothing`, [id, topic]);
      }
    }
    // Follow: tiap user mengikuti ryo dan 2 user lain secara bergiliran.
    const names = USERS.map((u) => u.username);
    for (let i = 0; i < names.length; i++) {
      for (let j = 0; j < names.length; j++) {
        if (i === j) continue;
        if (j === 0 || j === (i % (names.length - 1)) + 1 || (i + j) % 3 === 0) {
          await client.query(
            `insert into public.follows (follower_id, following_id, state) values ($1, $2, 'accepted') on conflict do nothing`,
            [ids[names[i]], ids[names[j]]],
          );
        }
      }
    }
    // Post utama dengan waktu berjarak supaya timeline terasa hidup.
    const postIds = [];
    for (let i = 0; i < POSTS.length; i++) {
      const [author, body] = POSTS[i];
      const minsAgo = (POSTS.length - i) * 37 + (i % 5) * 11;
      const r = await client.query(
        `insert into public.posts (author_id, body, created_at, updated_at) values ($1, $2, now() - ($3 || ' minutes')::interval, now() - ($3 || ' minutes')::interval) returning id`,
        [ids[author], body, String(minsAgo)],
      );
      postIds.push(r.rows[0].id);
    }
    // Balasan.
    for (const [pi, author, body] of REPLIES) {
      const parent = postIds[pi];
      const rootRow = await client.query('select coalesce(conversation_id, id) as root from public.posts where id = $1', [parent]);
      const root = rootRow.rows[0].root;
      await client.query(
        `insert into public.posts (author_id, body, in_reply_to_post_id, conversation_id, created_at, updated_at) values ($1, $2, $3, $4, now() - interval '5 minutes', now() - interval '5 minutes')`,
        [ids[author], body, parent, root],
      );
    }
    // Like, repost, bookmark.
    const reactions = [
      ['maya', 0, 'like'], ['bima', 0, 'like'], ['dewi', 0, 'like'], ['sari', 0, 'like'],
      ['ryo', 1, 'like'], ['bima', 1, 'like'], ['dewi', 1, 'like'], ['ryo', 1, 'bookmark'],
      ['ryo', 2, 'like'], ['maya', 2, 'like'], ['dewi', 2, 'repost'],
      ['ryo', 3, 'like'], ['maya', 3, 'like'], ['dewi', 3, 'like'], ['nadia', 3, 'like'], ['ryo', 3, 'repost'],
      ['maya', 4, 'like'], ['ryo', 4, 'like'], ['bima', 4, 'like'],
      ['ryo', 5, 'like'], ['bima', 5, 'like'],
      ['ryo', 6, 'like'], ['maya', 6, 'like'], ['dewi', 6, 'bookmark'],
      ['maya', 7, 'like'], ['bima', 7, 'like'], ['dewi', 7, 'like'], ['sari', 7, 'like'], ['arif', 7, 'like'], ['nadia', 7, 'like'],
      ['bima', 8, 'like'], ['ryo', 8, 'like'], ['dewi', 8, 'like'],
      ['ryo', 9, 'like'], ['maya', 9, 'like'], ['sari', 9, 'like'], ['dewi', 9, 'like'],
      ['maya', 10, 'like'], ['dewi', 10, 'like'], ['ryo', 10, 'repost'],
      ['bima', 11, 'like'], ['ryo', 11, 'like'], ['maya', 11, 'like'],
      ['maya', 12, 'like'], ['ryo', 12, 'like'],
      ['ryo', 13, 'like'], ['dewi', 13, 'like'], ['maya', 13, 'like'],
      ['maya', 14, 'like'], ['dewi', 14, 'like'], ['sari', 14, 'like'], ['bima', 14, 'like'],
      ['ryo', 15, 'like'], ['dewi', 15, 'like'],
    ];
    for (const [who, pi, kind] of reactions) {
      const uid = ids[who];
      const pid = postIds[pi];
      if (kind === 'like') await client.query('insert into public.likes (user_id, post_id) values ($1, $2) on conflict do nothing', [uid, pid]);
      else if (kind === 'repost') await client.query('insert into public.reposts (user_id, post_id, created_at) values ($1, $2, now() - interval \'10 minutes\') on conflict do nothing', [uid, pid]);
      else await client.query('insert into public.bookmarks (user_id, post_id) values ($1, $2) on conflict do nothing', [uid, pid]);
    }
    // Polling di post rencana fitur.
    const pollPost = postIds[POLL.postIndex];
    const pollId = (await client.query(`insert into public.polls (post_id, ends_at) values ($1, now() + interval '3 days') returning id`, [pollPost])).rows[0].id;
    const optIds = [];
    for (let i = 0; i < POLL.options.length; i++) {
      const o = await client.query(`insert into public.poll_options (poll_id, label, position) values ($1, $2, $3) returning id`, [pollId, POLL.options[i], i]);
      optIds.push(o.rows[0].id);
    }
    for (const [who, optIdx] of POLL.votes) {
      await client.query(`insert into public.poll_votes (poll_id, option_id, user_id) values ($1, $2, $3) on conflict do nothing`, [pollId, optIds[optIdx], ids[who]]);
    }
    await client.query('commit');
    console.log(`[seed] selesai: ${USERS.length} akun demo (password: ${PASSWORD}), ${POSTS.length} post, ${REPLIES.length} balasan.`);
    console.log('[seed] login contoh: ryo@peace.local / peace1234');
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    await client.end().catch(() => undefined);
  }
}

main().catch((err) => { console.error('[seed] gagal:', err.message); process.exit(1); });
