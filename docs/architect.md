# Peace — arsitektur

Dokumen ini menjawab tiga hal: alat apa yang dipakai, bentuk data seperti apa, dan jalur mana yang ditempuh request dari layar sampai database. Input: `docs/recon-twitter.md` (38 layar, 17 alur, 91 fitur: 38 must / 24 should / 18 could / 11 skip) dan `docs/features-twitter.csv`. Output: `db/schema.sql` (skema Postgres, jalan apa adanya) dan `docs/api.md` (daftar 122 route).

Prinsip yang mengikat semua pilihan di bawah:

- Klon berjalan dengan akun sendiri. Tidak ada panggilan ke API X, tidak ada aset/logo/nama X. OAuth X hanya opsional untuk login nanti, bukan syarat.
- Satu aplikasi Next.js, satu database Postgres. Tidak ada microservice di v1.0.
- Counter (like, reply, repost, follower) boleh denormal, tapi hanya trigger DB yang mengubahnya, dan ada fungsi rekonsiliasi malam. Aplikasi tidak pernah `update ... set like_count = ...`.
- Data yang dihapus user itu soft delete; blokir, laporan, dan DM terhapus punya aturan sendiri di §3.5.

---

## 1. Stack final

| Layer | Pilihan | Alasan singkat |
| --- | --- | --- |
| Bahasa | TypeScript 5 strict | Satu bahasa untuk route, UI, worker; tipe response bisa di-share ke klien. |
| Framework | Next.js 16 (App Router, React 19) | Server Component untuk feed awal, Route Handler untuk API; satu deploy untuk web + API. |
| UI | Tailwind CSS v4 + CSS variables M3 | Token Material You (seed jade `#3C6E63`) jadi CSS var yang dihitung `@material/material-color-utilities`; komponen memakai token, bukan angka hex lepas. |
| Komponen | Radix Primitives + komponen sendiri, ikon Material Symbols | Aksesibilitas (dialog, menu, focus trap) dipinjam dari Radix; tidak ada komponen bergaya X. |
| PWA | Service worker (next-pwa atau Workbox), manifest M3 | Target utama ponsel; installable, push via Web Push. |
| Database | Postgres 16 (Supabase) | Auth siap pakai, Realtime, dan Postgres yang sama dalam satu proyek; portabel ke Neon kalau perlu. |
| Akses data | `pg` + Drizzle ORM (typed SQL) | Drizzle memetakan tabel dan tipe; query berat (feed, cursor tuple, DM) ditulis SQL biasa lewat `pg`. Skema tetap `db/schema.sql`. |
| Auth | Supabase Auth (email + password), cookie sesi di server | Verifikasi email, reset password, dan sesi ditangani Supabase; seluruh akses tabel lewat server. |
| Media gambar | Cloudflare R2 + `sharp` | Egress gratis, URL sign PUT, varian 320/720/1280px dihasilkan worker; tidak membebani Vercel. |
| Media video | Cloudflare Stream | Transcode, HLS, thumbnail otomatis; menerima 100MB/2 menit tanpa worker ffmpeg sendiri. |
| Realtime | Supabase Realtime: Postgres Changes (dua tabel) + Broadcast channel `dm:{conversation_id}` | DB tetap sumber kebenaran; Realtime hanya notifikasi "ada baru". |
| Push | Web Push (VAPID) lewat `web-push` | Tanpa layanan push berbayar; iOS 16.4+ mendukung untuk PWA terinstall. |
| Job latar | Inngest (dev server lokal) | Step functions dengan retry; dipakai untuk varian media, push fan-out, prune, rekonsiliasi. |
| Email | Resend | Hanya untuk email verifikasi dan reset password (Supabase SMTP custom). |
| Hosting | Vercel (web + API) | Ryo sudah punya akun Netlify; Netlify sebagai cadangan. Inngest Cloud untuk worker. |
| Rate limit | Postgres `rate_limits` (fixed window) | Cukup untuk v1.0; tidak butuh Redis. Upgrade ke Upstash hanya kalau p95 check > 15ms. |
| Search | Postgres FTS `simple` + `pg_trgm` | 280 karakter per post; belum butuh search engine eksternal. |
| Moderation | Internal `/admin` + tabel `reports` | Belum beli layanan moderasi; v1.0 cukup antrean laporan manual. |
| Monitoring | Vercel Analytics + Sentry (opsional) | Error boundary dan log API terstruktur (JSON) di handler. |

Yang tidak dipakai dan alasannya: Prisma (butuh codegen + engine, Drizzle lebih ringan untuk SQL-in-first), Redis (rate limit awal di Postgres), Kafka/queue sendiri (Inngest), Elasticsearch/Typesense (FTS cukup), Expo/React Native (v1.0 PWA dulu; shell mobile di recon S38 jadi acuan layout, bukan target build).

---

## 2. Aturan akses

**Keputusan: default-deny lewat RLS, semua baca/tulis bisnis lewat Route Handler server dengan service role.**

- Semua 33 tabel punya `enable row level security`. Tidak ada policy tulis untuk klien.
- Dua pengecualian, satu-satunya yang dibaca langsung dari browser:
  - `notifications` — policy `select` untuk `recipient_id = current_user_id()`. Supabase Realtime butuh SELECT untuk mengirim event INSERT pada channel user.
  - `conversation_participants` — policy `select` untuk `user_id = current_user_id()`. Realtime butuh ini untuk menyaring event percakapan milik user.
- Peran `authenticated` dan `anon` (kalau ada, yaitu di Supabase) di-`REVOKE ALL` di semua tabel, lalu `GRANT SELECT` hanya di dua tabel di atas. Di Postgres polos blok peran ini dilewati.
- Kenapa tidak pakai RLS penuh untuk baca? Hampir semua query punya aturan yang melibatkan tabel lain (block, mute, protected, reply_scope, DM request). Aturan itu ditulis sekali di `lib/access.ts` (fungsi `canViewPost`, `canDm`, `visibleAuthorIds`) dalam bahasa SQL yang sama, dan bisa diuji tanpa Supabase. RLS penuh akan menggandakan logika itu di dua tempat.
- Setiap handler memanggil `requireUser()` (kecuali `publik/opsional`), lalu memeriksa izin secara eksplisit sebelum query. Kegagalan izin → `403` atau `404` (untuk resource yang disembunyikan, misal DM orang lain: selalu `404`, jangan bocorkan keberadaan).
- `service_role` key tidak pernah masuk bundle klien. Hanya dibaca di `lib/db/server.ts`.

---

## 3. Skema database

File: `db/schema.sql`. Satu file, dijalankan sekali dari kosong dengan `psql -v ON_ERROR_STOP=1 -f db/schema.sql`. Sudah diuji di Postgres 15.x lokal (versi yang tersedia di sandbox); tidak ada fitur khusus 16 yang dipakai, jadi jalan di 16.

Konvensi: `id uuid primary key default gen_random_uuid()` (kecuali tabel relasi yang PK-nya pasangan FK), `created_at timestamptz default now()`, `updated_at` hanya di tabel yang memang bisa diedit, semua waktu `timestamptz` dalam UTC. Status/enum pakai `text` + `CHECK`, bukan tipe `enum` Postgres, supaya menambah nilai tidak butuh `ALTER TYPE` yang tidak bisa di-rollback.

### 3.1 33 tabel per domain

| Domain | Tabel | Catatan |
| --- | --- | --- |
| Identitas | `profiles` | id = `auth.users.id` di Supabase (FK ditambah kalau `auth.users` ada); semua setelan tampilan dan privasi ada di sini, bukan di `user_metadata`. |
| Relasi | `follows`, `blocks`, `mutes` | `follows` PK (follower, followee), state `accepted`/`pending`; block memutus follow dua arah lewat trigger. |
| Media | `media_assets` | Satu baris per file, status `uploading → processing → ready/failed`; gambar di R2, video di Stream. |
| Post | `posts`, `post_metrics`, `post_edits`, `post_media`, `polls`, `poll_options`, `poll_votes` | `conversation_id` menunjuk post root thread, diisi trigger saat insert. |
| Interaksi | `likes`, `reposts`, `bookmarks`, `post_views`, `post_tags`, `mentions` | Semua aksi idempoten lewat PK (user_id, post_id). |
| Notifikasi | `notifications` | Satu baris per event; `group_key` untuk agregasi ("X dan Y lainnya"). |
| DM | `conversations`, `conversation_participants`, `direct_messages` | Direct conversation dikunci `dm_key` unik, tepat dua peserta (constraint trigger). |
| Fitur | `lists`, `list_members`, `list_subscribers`, `saved_searches`, `drafts`, `profile_interests` | 6 tabel fitur should/could yang tetap disiapkan skemanya. |
| Moderasi | `reports` | Unik per (pelapor, target). |
| Push & sistem | `push_subscriptions`, `notification_settings`, `push_jobs`, `rate_limits` | `notification_settings` dibuat trigger saat profil dibuat. |

Semua 33 tabel punya RLS aktif (lihat §2). Index di setiap FK dan di setiap kolom yang dipakai filter/sort; index parsial dipakai untuk query pemanasan (feed, unread, pending).

### 3.2 Counter: sumber kebenaran dan siapa yang menulis

| Counter | Disimpan di | Ditambah/dikurangi oleh | Rekonsiliasi |
| --- | --- | --- | --- |
| `post_metrics.like_count` | `post_metrics` | trigger `likes_after_change` | `reconcile_counters()` |
| `repost_count`, `quote_count`, `reply_count` | `post_metrics` | trigger `reposts_after_change`, `posts_after_insert`, `posts_after_soft_delete` | sama |
| `bookmark_count` | `post_metrics` (tidak ditampilkan publik) | trigger `bookmarks_after_change` | sama |
| `view_count` | `post_metrics` | trigger `post_views_after_insert` (hanya saat baris baru; INSERT ON CONFLICT DO NOTHING) | tidak dihitung ulang |
| `follower_count`, `following_count`, `post_count` | `profiles` | trigger `follows_*`, `posts_after_insert`, `posts_after_soft_delete` | sama |
| `total_votes`, `vote_count` | `polls`, `poll_options` | trigger `poll_votes_*` | sama |
| `unread_count` | `conversation_participants` | trigger `direct_messages_after_insert` (+1 penerima) dan `cp_after_last_read` (hitung ulang) | dihitung ulang setiap update `last_read_message_id` |

Aturan yang dipegang:

- Handler API hanya `INSERT`/`DELETE` di tabel aksi. Tidak ada `UPDATE ... SET like_count = like_count + 1` di aplikasi.
- Setiap counter dijaga `CHECK (>= 0)` dan pengurangan memakai `greatest(x - 1, 0)` supaya bug tidak membuat angka negatif.
- Trigger berjalan di transaksi yang sama dengan aksinya, jadi tidak ada counter basi kalau request gagal di tengah.
- `reconcile_counters()` dipanggil cron malam (`/api/internal/cron/reconcile`); ia menimpa semua counter dengan hasil `count(*)` dan mengisi `reconciled_at`. Aman dipanggil berkali-kali.

### 3.3 Constraint yang load-bearing (dan kenapa ada)

| Constraint / index | Tabel | Yang dicegah |
| --- | --- | --- |
| `profiles_username_key` unik pada `lower(username::text)` | `profiles` | Dua akun cuma beda kapital (`Ryo` vs `ryo`); format dicek `CHECK` `^[A-Za-z0-9_]{3,15}$`. |
| `follows` PK (follower, followee) + `follows_not_self` | `follows` | Follow dobel dan follow diri sendiri. |
| `follows_accepted_consistent` + trigger `follows_normalize` | `follows` | Status `accepted` tanpa `accepted_at`; pending yang tetap menyimpan waktu terima. |
| `blocks` PK + `blocks_not_self` | `blocks` | Blokir dobel; trigger `blocks_after_insert` memutus follow dua arah dan menghapus notifikasi follow. |
| `dm_key` unique parsial pada `conversations` | `conversations` | Dua percakapan direct untuk pasangan user yang sama. `dm_key` = dua uuid diurutkan lexicografis, dipisah `:`. |
| Constraint trigger `conversation_participants_direct_two` (deferred) | `conversation_participants` | Percakapan direct dengan peserta bukan tepat dua. Di-defer supaya insert dua peserta dalam satu transaksi tetap sah. |
| `dm_nonce_unique` (sender_id, client_nonce) | `direct_messages` | Pesan dobel waktu klien retry karena timeout. |
| `dm_has_content` | `direct_messages` | Pesan kosong tanpa media. |
| `post_media_position_unique`, `post_media_asset_unique` | `post_media` | Dua media di posisi sama; satu file ditempel ke dua post. Maks 4 media dicek `position between 0 and 3`. |
| `poll_options_id_poll_unique` + FK komposit `poll_votes_option_fk (option_id, poll_id)` | `poll_votes` | Vote ke opsi milik poll lain. |
| `poll_votes` PK (poll_id, user_id) | `poll_votes` | Satu user vote dua kali; trigger `poll_votes_before_insert` menolak setelah `ends_at`. |
| `posts` trigger `posts_before_insert` | `posts` | Root thread, `conversation_id` konsisten, reply ke akun protected yang tidak di-follow → `reply_not_allowed`, reply menembus block → `reply_blocked`. |
| `posts` trigger `posts_before_update` | `posts` | Edit lewat 1 jam, edit ke-6, edit setelah hapus, dan perubahan `id`/`author_id`/`created_at`. Riwayat body lama masuk `post_edits`. |
| `reports_once_idx` unik (reporter_id, target_type, target_id) | `reports` | Satu pelapor mengirim laporan sama berulang. |
| `posts_search_idx` GIN pada kolom generated `search = to_tsvector('simple', body)` | `posts` | Tidak perlu update index manual; `simple` dipilih karena isi post campur Indonesia/Inggris dan stemming `english` malah memotong kata Indonesia. |
| `profiles_username_trgm_idx`, `profiles_display_name_trgm_idx` | `profiles` | Pencarian orang pakai `ILIKE '%q%'` tetap ter-index. |
| `conversations.dm_key` CHECK `(kind='direct') = (dm_key is not null)` | `conversations` | Direct tanpa kunci → duplikat; grup punya kunci unik palsu. |

### 3.4 Cursor pagination

Semua list memakai keyset, bukan `OFFSET`.

- Feed dan daftar berbasis waktu: `ORDER BY created_at DESC, id DESC`, cursor = `(created_at, id)` terakhir yang dikirim; query berikutnya `WHERE (created_at, id) < ($1, $2)`. Cursor di-encode base64url JSON `{t, i}` di server dan ditandatangani HMAC (mencegah cursor dikarang); kalau gagal verifikasi → `400 invalid_cursor`.
- Thread: urutan naik `(created_at ASC, id ASC)`, cursor `>`.
- DM: urutan naik di dalam percakapan; halaman pertama ambil 50 pesan terbaru lalu dibalik di klien, halaman sebelumnya `before=<id>`.
- Index yang melayani: `posts_feed_idx (created_at desc, id desc) where deleted_at is null`, `posts_author_idx (author_id, created_at desc, id desc)`, `posts_conversation_idx (conversation_id, created_at asc, id asc)`, `likes_user_idx (user_id, created_at desc, post_id desc)`, `reposts_user_idx`, `bookmarks_user_idx`, `dm_conversation_idx (conversation_id, created_at desc, id desc) where deleted_at is null`.
- Jumlah baris tidak pernah dihitung untuk paging. `next_cursor` ada kalau hasil query dengan `limit + 1` mengembalikan lebih dari `limit`.

### 3.5 Privasi DM

- Percakapan direct hanya bisa dibuat kalau `dm_policy` penerima mengizinkan: `everyone` → langsung `inbox`; `followers` → `inbox` hanya jika penerima follow pengirim, kalau tidak → `request`; `none` → ditolak `403`.
- Pesan dari `request` masuk ke `conversation_participants` dengan `request_state='request'` untuk penerima; pengirim melihatnya sebagai terkirim. Penerima `accept` → `inbox`; `DELETE .../request` → percakapan di-`hidden` untuk penerima dan tidak muncul lagi sampai pengirim mengirim pesan baru.
- Block: `canDm` selalu `false` dua arah; handler mengembalikan `404 conversation_not_found` agar tidak membocorkan keberadaan percakapan.
- `unread_count` per peserta dihitung sebagai jumlah pesan dari orang lain, belum dihapus, dengan tuple `(created_at, id)` lebih besar dari pesan `last_read_message_id` milik peserta. Kalau pesan yang jadi penanda dibaca dihapus, `recompute_unread` tetap jalan karena pesan soft-delete masih ada barisnya.
- Hapus pesan = soft delete untuk semua peserta (`deleted_at`), body tidak ditampilkan, dan bubble "Pesan ini sudah dihapus" muncul. Hard delete = aksi admin (kasus hukum) atau retensi 30 hari setelah akun dihapus (job `prune`).
- Read receipt mengikuti setelan `send_read_receipts` penerima; kalau mati, `last_read_message_id` tetap disimpan tapi tidak pernah dikirim ke pihak lain.
- Isi DM tidak diindeks FTS global. Pencarian dalam DM hanya query `ILIKE` terbatas per percakapan yang sudah diverifikasi aksesnya (`dm_conversation_idx`).

### 3.6 Media

- Baris `media_assets` dibuat sebelum file ada (status `uploading`). `post_media` hanya boleh menautkan asset `ready` milik penulis (dicek handler, dengan `media_assets.owner_id = user.id`); `post_media_asset_unique` mencegah satu file dipakai dua kali.
- Batas di CHECK: gambar `image/jpeg|png|webp` ≤ 20 MiB; video `video/mp4|quicktime|webm` ≤ 100 MiB. Maks 4 item per post dibatasi lewat `position between 0 and 3` + validasi handler.
- Asset `uploading`/`failed` yang tidak dipakai selama 24 jam dihapus job prune; sebelum dihapus dihapus juga dari R2/Stream.
---

## 4. Daftar API route

Daftar lengkap dengan input/output tiap route ada di `docs/api.md`; tabel di bawah ringkasan method, path, dan auth. Total **122 route** dalam 13 grup. Route ditulis sebagai Route Handler Next.js di path yang sama (`app/api/posts/[id]/like/route.ts`).

Aturan yang berlaku untuk semua route:

- Auth: `publik` (tanpa sesi), `opsional` (publik, tapi mengembalikan state viewer kalau ada sesi), `wajib` (cookie sesi Supabase), `wajib + reauth` (plus bukti password ≤5 menit), `admin` (role `moderator`/`admin`), `sistem` (secret cron atau signature webhook).
- Semua list mengembalikan `{items, next_cursor}`; semua error `{error: {code, message, details?}}`.
- `POST /api/posts` dan `POST /api/dm/conversations/[id]/messages` idempoten lewat `Idempotency-Key` / `client_nonce`.
- Route yang menyentuh resource milik orang lain memakai `404` saat tidak berhak (bukan `403`) supaya keberadaan resource tidak bocor; `403` untuk penolakan yang eksplisit (mis. `dm_policy = none`, `profile_protected`, `reply_not_allowed`).

### Auth (12)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| POST | `/api/auth/signup/start` | publik | Mulai daftar: cek email, validasi umur ≥13, kirim OTP 6 digit |
| POST | `/api/auth/signup/verify` | publik | Verifikasi OTP; set cookie sesi; lanjut ke langkah password |
| POST | `/api/auth/signup/password` | wajib | Set password untuk sesi pendaftaran |
| GET | `/api/auth/username-available` | publik | Cek ketersediaan username + saran handle |
| POST | `/api/auth/signup/complete` | wajib | Buat profil (username, nama), simpan minat + follow awal |
| POST | `/api/auth/login` | publik | Login email/username + password |
| POST | `/api/auth/logout` | wajib | Akhiri sesi di perangkat ini |
| POST | `/api/auth/password/forgot` | publik | Kirim email reset password (selalu dijawab sama) |
| POST | `/api/auth/password/reset` | wajib | Set password baru setelah callback recovery |
| POST | `/api/auth/verify-email/resend` | wajib | Kirim ulang kode verifikasi |
| GET | `/api/auth/session` | opsional | User + profil ringkas untuk header dan gate |
| POST | `/api/auth/reauth` | wajib | Verifikasi ulang password untuk aksi sensitif |

### Profil (32)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| GET | `/api/me` | wajib | Data akun + setelan lengkap milik sesi |
| PATCH | `/api/me` | wajib | Ubah nama, bio, lokasi, website, tanggal lahir, avatar, cover |
| PATCH | `/api/me/settings` | wajib | Privasi (protected, DM policy, discoverability, read receipt) + tampilan (theme, seed, locale, text scale) |
| PATCH | `/api/me/notifications` | wajib | Setelan notifikasi per jenis + push |
| PATCH | `/api/me/username` | wajib + reauth | Ganti username |
| PATCH | `/api/me/password` | wajib + reauth | Ganti password |
| POST | `/api/me/email/change` | wajib + reauth | Minta kode verifikasi ke email baru |
| POST | `/api/me/email/confirm` | wajib | Konfirmasi email baru dengan kode |
| GET | `/api/me/interests` | wajib | Minat/topik terpilih |
| PUT | `/api/me/interests` | wajib | Ganti minat/topik (maks 5) |
| POST | `/api/me/deactivate` | wajib + reauth | Nonaktifkan akun (soft, bisa dipulihkan 30 hari) |
| GET | `/api/me/export` | wajib | Ekspor data akun (JSON) untuk dibawa pergi |
| GET | `/api/users/[username]` | opsional | Header profil + state viewer (follow/pending/block/mute) |
| GET | `/api/users/[username]/posts` | opsional | Tab Posts (pinned dulu), cursor |
| GET | `/api/users/[username]/replies` | opsional | Tab Replies |
| GET | `/api/users/[username]/reposts` | opsional | Tab Reposts (repost + quote) |
| GET | `/api/users/[username]/media` | opsional | Tab Media (grid) |
| GET | `/api/users/[username]/likes` | opsional | Tab Likes (disembunyikan untuk profil protected yang bukan follower) |
| GET | `/api/users/[username]/followers` | opsional | Daftar followers + filter search |
| GET | `/api/users/[username]/following` | opsional | Daftar following + filter search |
| POST | `/api/users/[username]/follow` | wajib | Follow / minta follow (akun protected → pending) |
| DELETE | `/api/users/[username]/follow` | wajib | Unfollow / batalkan request |
| GET | `/api/me/follow-requests` | wajib | Daftar permintaan follow masuk |
| POST | `/api/follow-requests/[username]/accept` | wajib | Terima permintaan follow dari @username |
| DELETE | `/api/follow-requests/[username]` | wajib | Tolak / hapus permintaan follow |
| POST | `/api/users/[username]/block` | wajib | Block: putus follow dua arah, tutup DM |
| DELETE | `/api/users/[username]/block` | wajib | Unblock |
| POST | `/api/users/[username]/mute` | wajib | Mute (opsional durasi + matikan notifikasi) |
| DELETE | `/api/users/[username]/mute` | wajib | Unmute |
| GET | `/api/me/mutes` | wajib | Daftar akun yang di-mute |
| GET | `/api/me/blocks` | wajib | Daftar akun yang di-block |
| GET | `/api/suggestions/users` | opsional | Saran akun: mutual, minat, populer |

### Timeline (5)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| GET | `/api/timeline/following` | wajib | Timeline kronologis dari following (post + repost; reply ke akun non-follow di-hide) |
| GET | `/api/timeline/for-you` | opsional | Timeline ranking (guest: populer; login: graf + minat) |
| GET | `/api/timeline/new-count` | opsional | Jumlah post baru sejak ?since untuk pill (poll 30 dtk) |
| GET | `/api/bookmarks` | wajib | Post yang di-bookmark |
| DELETE | `/api/bookmarks` | wajib | Kosongkan semua bookmark |

### Post (19)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| POST | `/api/posts` | wajib | Buat post / reply / quote / thread (array item, 1 transaksi, Idempotency-Key) |
| GET | `/api/posts/[id]` | opsional | Detail post + metrics + viewer state + poll hasil |
| GET | `/api/posts/[id]/thread` | opsional | Rantai ancestor (root → induk langsung) |
| PATCH | `/api/posts/[id]` | wajib | Edit body (≤1 jam sejak dibuat, maks 5 edit; dipaksa trigger DB) |
| DELETE | `/api/posts/[id]` | wajib | Hapus post (soft delete) |
| POST | `/api/posts/[id]/pin` | wajib | Sematkan post di profil |
| DELETE | `/api/posts/[id]/pin` | wajib | Lepas sematan |
| GET | `/api/posts/[id]/replies` | opsional | Balasan post, urut relevant|latest |
| GET | `/api/posts/[id]/quotes` | opsional | Post yang mengutip |
| GET | `/api/posts/[id]/likers` | opsional | Daftar yang like |
| GET | `/api/posts/[id]/reposters` | opsional | Daftar yang repost |
| POST | `/api/posts/[id]/like` | wajib | Like (idempoten) |
| DELETE | `/api/posts/[id]/like` | wajib | Unlike |
| POST | `/api/posts/[id]/repost` | wajib | Repost langsung (idempoten) |
| DELETE | `/api/posts/[id]/repost` | wajib | Undo repost |
| POST | `/api/posts/[id]/bookmark` | wajib | Tambah bookmark |
| DELETE | `/api/posts/[id]/bookmark` | wajib | Hapus bookmark |
| POST | `/api/posts/[id]/view` | opsional | Catat view (dedupe per viewer_key) |
| POST | `/api/posts/[id]/vote` | wajib | Vote poll (ditolak trigger bila lewat ends_at) |

### Cari (8)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| GET | `/api/search/posts` | opsional | Cari post: tab top|latest|media + filter from, to, min_likes, lang |
| GET | `/api/search/users` | opsional | Cari orang (prefix + trigram) |
| GET | `/api/search/suggest` | opsional | Typeahead: user, hashtag, query tersimpan |
| GET | `/api/explore/trends` | opsional | Tren per kategori (hashtag 24 jam terakhir) |
| GET | `/api/hashtags/[tag]/posts` | opsional | Post dengan hashtag tertentu |
| GET | `/api/search/saved` | wajib | Query tersimpan |
| POST | `/api/search/saved` | wajib | Simpan query |
| DELETE | `/api/search/saved/[id]` | wajib | Hapus query tersimpan |

### Notifikasi (3)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| GET | `/api/notifications` | wajib | Daftar notifikasi (grouped by group_key), tab all|mentions |
| GET | `/api/notifications/unread-count` | wajib | Jumlah belum dibaca untuk badge |
| POST | `/api/notifications/read` | wajib | Tandai sudah dibaca (semua / sampai id) |

### DM (12)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| GET | `/api/dm/conversations` | wajib | Inbox atau requests, urut last_message_at |
| POST | `/api/dm/conversations` | wajib | Cari/buat percakapan direct (dm_key unik, get-or-create) |
| GET | `/api/dm/conversations/[id]` | wajib | Header percakapan + peserta + request_state |
| GET | `/api/dm/conversations/[id]/messages` | wajib | Riwayat pesan, cursor ?before= |
| POST | `/api/dm/conversations/[id]/messages` | wajib | Kirim pesan (client_nonce idempoten; menerima request → request_state) |
| DELETE | `/api/dm/messages/[id]` | wajib | Hapus pesan sendiri (soft, untuk semua) |
| POST | `/api/dm/conversations/[id]/read` | wajib | Tandai terbaca sampai last_message_id |
| POST | `/api/dm/conversations/[id]/accept` | wajib | Terima message request → inbox |
| DELETE | `/api/dm/conversations/[id]/request` | wajib | Hapus message request |
| DELETE | `/api/dm/conversations/[id]` | wajib | Sembunyikan/keluar percakapan untuk diri sendiri |
| GET | `/api/dm/conversations/[id]/search` | wajib | Cari teks di dalam percakapan |
| GET | `/api/dm/unread-count` | wajib | Total unread + jumlah request untuk badge |

### Media (6)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| POST | `/api/media/images/presign` | wajib | Minta URL upload R2 (PUT langsung); bikin baris media_assets status uploading |
| POST | `/api/media/videos/presign` | wajib | Minta direct upload URL Cloudflare Stream |
| POST | `/api/media/[id]/finalize` | wajib | Konfirmasi upload selesai → status processing → job Inngest |
| GET | `/api/media/[id]` | wajib | Polling status + URL varian |
| DELETE | `/api/media/[id]` | wajib | Buang asset yang belum ditempel |
| POST | `/api/webhooks/cloudflare-stream` | sistem | Webhook video ready/error (verifikasi signature, idempoten) |

### Realtime (3)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| GET | `/api/push/config` | publik | VAPID public key untuk Web Push |
| POST | `/api/push/subscribe` | wajib | Simpan subscription Web Push perangkat |
| DELETE | `/api/push/subscribe` | wajib | Hapus subscription perangkat |

### Draft (4)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| GET | `/api/drafts` | wajib | Daftar draft (thread tersimpan) |
| POST | `/api/drafts` | wajib | Simpan draft / thread |
| PATCH | `/api/drafts/[id]` | wajib | Update isi draft |
| DELETE | `/api/drafts/[id]` | wajib | Hapus draft |

### List (9)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| GET | `/api/lists` | wajib | List milik dan yang diikuti |
| POST | `/api/lists` | wajib | Buat list |
| GET | `/api/lists/[id]` | opsional | Detail list + member + timeline list |
| PATCH | `/api/lists/[id]` | wajib | Ubah nama/deskripsi/privasi |
| DELETE | `/api/lists/[id]` | wajib | Hapus list |
| PUT | `/api/lists/[id]/members/[username]` | wajib | Tambah member |
| DELETE | `/api/lists/[id]/members/[username]` | wajib | Keluarkan member |
| POST | `/api/lists/[id]/subscribe` | wajib | Ikuti list (buat sendiri: otomatis) |
| DELETE | `/api/lists/[id]/subscribe` | wajib | Berhenti ikut list |

### Moderasi (5)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| POST | `/api/reports` | wajib | Lapor post/user/pesan (sekali per target per pelapor) |
| GET | `/api/admin/reports` | admin | Antrian laporan |
| PATCH | `/api/admin/reports/[id]` | admin | Ubah status + aksi (soft delete post / suspend user / dismiss) |
| POST | `/api/admin/users/[username]/suspend` | admin | Suspend akun |
| DELETE | `/api/admin/users/[username]/suspend` | admin | Cabut suspend |

### Sistem (4)

| Method | Path | Auth | Ringkasan |
| --- | --- | --- | --- |
| GET | `/api/health` | publik | Cek DB + versi deploy |
| GET | `/api/config` | opsional | Batas & flag (280, 4 media, 1000 DM, seed warna) |
| POST | `/api/internal/cron/reconcile` | sistem | Cron malam: reconcile_counters() |
| POST | `/api/internal/cron/prune` | sistem | Cron: hapus rate_limits lama, post_views >30h, media orphan >24j, push_jobs terkirim >7h |

---

## 5. Realtime: notifikasi dan DM

Prinsip: **Realtime hanya membangunkan klien, bukan sumber data.** Event yang diterima tidak dipakai sebagai isi final; klien memanggil endpoint biasa untuk mengambil data. Kalau Realtime putus, aplikasi tetap benar (polling ringan sebagai jaring).

### 5.1 Notifikasi

1. Aksi user (like, reply, follow, mention, quote, repost) masuk → trigger DB memanggil `public.notify(recipient, actor, type, post, group_key)`. Fungsi ini yang menyaring: self-action, mute, block. Tidak ada jalur lain untuk membuat notifikasi.
2. `notifications_after_insert` memasukkan baris `push_jobs` (kind `notification`).
3. Supabase Realtime mendengar INSERT di `public.notifications`. Filter yang dikirim ke klien: `recipient_id=eq.<user_id>`, dengan RLS policy `notifications_select_own` memastikan user hanya bisa berlangganan barisnya sendiri.
4. Klien menerima event → update badge (optimis +1) → `GET /api/notifications?cursor=` untuk isi halaman notifications, atau tempel item baru di atas list yang sedang terbuka.
5. Worker Inngest `push-fanout` (dipicu tiap 5 detik atau dari `push_jobs` belum terkirim): baca `notification_settings` user + `push_subscriptions`, kirim Web Push lewat `web-push` dengan payload `{type, actor, post_id, count}`, lalu `sent_at`. Subscription yang dijawab `404`/`410` dihapus.
6. Grup: notifikasi dengan `group_key` sama (misal `like:<post_id>`) dan dalam 24 jam terakhir ditampilkan satu baris "X dan Y lainnya menyukai post kamu". Query: `GET /api/notifications` mengelompokkan by `group_key` di SQL dengan `array_agg` terbatas 3 actor.

### 5.2 DM

1. Klien membuka `/messages/[id]` → `GET /api/dm/conversations/[id]/messages` (50 terakhir) → subscribe Supabase Realtime pada `conversation_participants` (filter `user_id=eq.<me>`) dan channel Broadcast `dm:<conversation_id>` (private channel; otorisasi lewat Supabase Realtime Authorization / policy di tabel `realtime.messages` untuk topik itu, dicek keanggotaan).
2. Pengirim memanggil `POST /api/dm/conversations/[id]/messages` dengan `client_nonce` (uuid dibuat di klien). Handler:
   - verifikasi peserta + `request_state` + tidak diblokir + hormati `dm_policy` (request baru);
   - `INSERT` ke `direct_messages` (konflik `dm_nonce_unique` → kembalikan pesan yang sudah ada, `200`, bukan error);
   - setelah commit, `supabase.channel('dm:<id>').send({type:'broadcast', event:'message', payload:{id}}, {})` dari server (bukan dari klien, supaya klien tidak bisa memalsukan event);
   - trigger sudah memperbarui `unread_count` peserta lain dan `last_message_at` (urutan inbox) serta memasukkan `push_jobs` kind `dm`.
3. Penerima menerima broadcast → `GET /api/dm/conversations/[id]/messages?after=<last_id>` untuk ambil pesan yang belum ada (bisa lebih dari satu), lalu `POST /api/dm/conversations/[id]/read` saat percakapan terlihat dan tab aktif.
4. `unread_count` di inbox diambil dari `GET /api/dm/unread-count` saat load dan saat event `conversation_participants` UPDATE masuk untuk diri sendiri. Broadcast hanya untuk anggota, jadi tidak ada kebocoran antar percakapan.
5. Fallback: kalau WebSocket gagal (`onError`), klien polling `GET /api/dm/unread-count` dan `GET /api/dm/conversations/[id]/messages?after=` tiap 10 detik sampai koneksi kembali.

### 5.3 Kenapa Broadcast untuk DM, bukan Postgres Changes di `direct_messages`

Postgres Changes pada `direct_messages` akan mengirim baris pesan ke semua yang punya SELECT di tabel itu, dan RLS untuk DM butuh pengecekan keanggotaan (subquery ke `conversation_participants`). Itu bisa, tapi tiap event jadi satu policy check tambahan dan payload berisi isi pesan mentah. Broadcast dari server hanya mengirim id, jadi isi pesan selalu diambil lewat endpoint yang sudah lolos otorisasi. Policy `conversation_participants_select_own` tetap dipakai untuk memperbarui inbox/unread tanpa polling.

---

## 6. Media pipeline

### 6.1 Gambar (maks 20 MiB, jpeg/png/webp)

```
klien                 server (Next)               R2                    Inngest worker            DB
  │ Pilih file            │                        │                        │                     │
  ├─ validasi tipe/ukuran di klien ──────────────►│                        │                     │
  ├─ POST /api/media/images/presign ─────────────►│                        │                     │
  │  {mime_type,size_bytes}                        │                        │                     │
  │◄─ {asset_id, upload_url, headers} ─────────────┤ INSERT media_assets   │                     │
  │                                                │ status=uploading      │                     │
  ├─ PUT file langsung ke R2 (presigned, 5 menit) ►│                        │                     │
  │◄─ 200 ETag ────────────────────────────────────┤                        │                     │
  ├─ POST /api/media/[id]/finalize ───────────────►│                        │                     │
  │                                                ├─ HEAD objek, cek     │                     │
  │                                                │  ukuran & mime        │                     │
  │                                                ├─ kirim event ────────►│ sharp:             │
  │                                                │                        │ - auto-rotate       │
  │                                                │                        │ - resize 320/720/1280│
  │                                                │                        │ - webp q=80          │
  │                                                │◄─ PUT varian ──────────┤ - blurhash 32px      │
  │                                                │                        ├─ UPDATE media_assets│
  │                                                │                        │ status=ready        │
  │                                                │                        │ variants, dims, hash │
  ├─ GET /api/media/[id] (poll 1 dtk, maks 20 dtk) ┤◄───────────────────────┤                     │
  │◄─ {status:'ready', urls:{s,m,l}} ──────────────┤                        │                     │
  ├─ POST /api/posts {media_ids:[...]} ────────────►│                        │                     │
  │                                                │ cek owner + ready ─────┼────────────────────►│ INSERT post_media
```

- Upload URL presigned `PUT` dengan `Content-Type` terkunci ke mime yang di-declare dan `Content-Length` range; server tidak pernah menerima byte gambar.
- `finalize` memeriksa objek benar-benar ada dan ukurannya cocok sebelum status `processing`.
- Varian disimpan di prefix `media/<owner_id>/<asset_id>/<size>.webp`; URL publik R2 dipakai langsung (read-only). Tidak ada signed GET untuk post publik; untuk DM, objek di-serve lewat `/api/media/[id]` yang cek akses (atau R2 signed URL 5 menit untuk peserta).
- Alt text disimpan di `post_media.alt_text` (maks 1000 karakter).

### 6.2 Video (maks 100 MiB, 2 menit)

- `POST /api/media/videos/presign` membuat baris `media_assets` (kind `video`, provider `stream`, status `uploading`) dan memanggil Cloudflare Stream `direct upload` API dengan `maxDurationSeconds=120`, `requireSignedURLs=false`. Server mengembalikan `upload_url` (tus) dan `stream_uid`.
- Klien upload langsung ke Cloudflare Stream (resumable / tus).
- Cloudflare memanggil `POST /api/webhooks/cloudflare-stream` saat status berubah: verifikasi header `Webhook-Signature` (HMAC-SHA256 dengan secret, keluar dari env `STREAM_WEBHOOK_SECRET`, timestamp ≤ 5 menit), lalu update baris: `processing` → `ready` (`variants={hls, thumb}`, `duration_ms`, `width`, `height`), atau `failed`. Webhook idempoten (cek status sekarang, `stream_uid` unik).
- Klien poll `GET /api/media/[id]` sampai `ready`. State `processing` ditampilkan di composer sebagai overlay progres; post bisa dikirim setelah semua media `ready` (untuk video, post ditahan di draft sampai ready).
- Hapus post: media tetap disimpan 24 jam (untuk undo/report), lalu job prune menghapus objek R2/Stream + baris `media_assets` yang tidak direferensikan.

### 6.3 Batas yang ditegakkan di mana

| Aturan | Klien | Handler | DB |
| --- | --- | --- | --- |
| Gambar ≤ 20 MiB, 4 file | ya | ya (presign + post) | CHECK `size_bytes` + `position 0..3` |
| Video ≤ 100 MiB, 2 menit | ya | ya | CHECK `size_bytes`; durasi dicek di presign |
| Mime hanya daftar putih | ya | ya | CHECK `mime_type` |
| Teks post ≤ 280 | ya | ya | CHECK `char_length(body) <= 280` |
| DM ≤ 1000, caption alt ≤ 1000 | ya | ya | CHECK |
| Bio ≤ 160, nama ≤ 50, username 3–15 | ya | ya | CHECK |

Penghitung teks Peace menghitung per code point (`[...text].length` di klien, `char_length` di Postgres), bukan per grapheme seperti X. Itu disengaja untuk v1.0: satu emoji ber-ZWJ dihitung beberapa karakter, dan angka di klien selalu sama dengan angka di DB.

---

## 7. Urutan build end-to-end pertama

Urutan ini mengikuti aturan skill: vertical slice dulu, lalu must, should, could, terakhir perbaikan. Tiap langkah punya tes keluar yang bisa dijalankan manual di PWA.

**Langkah 0 — fondasi (setengah hari).** Scaffold Next.js + Tailwind v4 + token M3 (seed jade, light/dark), `psql -f db/schema.sql` ke proyek Supabase, klien `pg`/Drizzle, `lib/access.ts`, helper cursor, layout shell dengan bottom nav 4 tujuan (S38), route `/api/health` + `/api/config`. Tes keluar: `GET /api/health` → `{ok:true}`.

**Langkah 1 — auth + onboarding (F01, F02, F03).** `/` (S01), wizard daftar 5 langkah (S03–S07), `/i/flow/login` (S08), reset password (S09). Route: seluruh grup Auth + `GET/PATCH /api/me` + `PUT /api/me/interests` + `GET /api/media/images/presign` minimal untuk avatar. Tes keluar: akun baru daftar → verifikasi email → set password → username → landing di `/home` kosong → logout → login lagi → nyangkut di `/home`.

**Langkah 2 — loop inti posting (F04, F06, F07, F09, F10, F15; S10, S14).** Composer teks 280 karakter, thread, reply, repost, quote, like, bookmark, hapus, edit; timeline For you (versi awal: post terbaru + bobot like/repost), detail post + balasan, cursor. Route: grup Post (tanpa vote), `/api/timeline/for-you`, `/api/timeline/new-count`, `/api/bookmarks`. Tes keluar: dua akun di dua browser; A posting, B melihat di For you → reply → A lihat balasan dengan `reply_count` naik 1 → A edit (riwayat tersimpan, edit ke-6 ditolak) → A hapus → hilang dari feed, counters turun.

**Langkah 3 — sosial: profil dan follow (F11, F16; S15–S18).** Halaman profil + 5 tab, edit profil, avatar/cover via pipeline gambar, follow/unfollow, akun protected → pending + daftar permintaan, followers/following list, timeline Following. Route: `/api/users/[username]/*`, `/api/me/follow-requests`, `/api/follow-requests/[username]/*`, `/api/timeline/following`, `PATCH /api/me`. Tes keluar: A protected; B follow → pending; A menerima → B jadi follower → post A muncul di timeline Following B; A blokir B → follow putus dua arah.

**Langkah 4 — media gambar penuh (F05).** Presign R2 → PUT langsung → finalize → worker Inngest (varian + blurhash) → tempel maks 4 gambar + alt text; viewer media (S33); polling status di composer. Tes keluar: post 4 gambar + alt, semua varian muncul di feed, ukuran/tipe salah ditolak di presign.

**Langkah 5 — notifikasi + realtime + push (S21, F13).** `GET /api/notifications`, unread-count, read; subscribe Supabase Realtime; halaman Notifications dengan tab All/Mentions dan grup; worker push fan-out + `/api/push/*`. Tes keluar: like dari B membuat badge A naik tanpa refresh dalam ≤ 3 detik; grant push → notifikasi masuk saat tab tertutup.

**Langkah 6 — DM (F14; S22–S24).** Inbox/requests, buat percakapan, pesan + `client_nonce`, read, accept/delete request, hapus pesan, broadcast channel, push DM, unread badge. Tes keluar: A kirim ke B yang tidak follow A → masuk Requests B; B accept → balas → A lihat unread 1 → buka → unread 0; kirim ulang `client_nonce` sama tidak menggandakan pesan.

**Langkah 7 — cari dan explore (F12; S19, S20).** `/api/search/posts|users|suggest`, trends, hashtag page, tab Top/Latest/People/Media, filter. Tes keluar: cari kata unik dari post B → muncul di Latest; cari username prefix → user muncul; hashtag → semua post bertag.

**Langkah 8 — keselamatan dan pengaturan (F17; S27–S32).** Mute/unmute, block/unblock, report + `/admin/reports`, settings privasi/tampilan/notifikasi, teks scale + locale, saved searches, deactivate. Tes keluar: report post → muncul di antrean admin → admin action → post soft-delete; mute B → post B hilang dari For you tanpa notifikasi ke B.

**Langkah 9 — fitur should sisa.** Poll (vote + hasil + `ends_at`), video Stream (presign → webhook → ready), pin post di profil, draft (single + thread), follow requests polish, saran user (mutual + minat).

**Langkah 10 — could + pengerasan.** Lists, GIF (kalau ada kunci Tenor), mute kata (butuh tabel `muted_words`), DM group, ekspor data, `reconcile_counters` cron + prune cron, rate limit semua endpoint mahal, audit a11y (fokus, kontras, target 48dp), E2E Playwright dari recon flows, `replica-diff` untuk skor paritas.

---

## 8. Sengaja di-skip untuk v1.0

| Hal | Alasan |
| --- | --- |
| Daftar/masuk dengan nomor HP (SMS OTP) | Butuh provider SMS berbayar; v1.0 email OTP. Kolom `phone` sengaja belum ada; tambah saat provider dipilih. |
| Daftar dengan Google / Apple | Butuh kredensial OAuth eksternal; `profiles` siap ditautkan nanti. OAuth X juga tidak dipakai (API X berbayar). |
| 2FA TOTP | Supabase MFA tersedia, tapi alur S08 belum butuh; tambah setelah login inti stabil. |
| Verifikasi premium, ads/promoted, ML ranking | Di luar fitur yang di-clone (skip di matrix). For you pakai ranking SQL sederhana. |
| Spaces, live audio/video, Grok, creator subscription, custom timeline | Di luar 1.0 (recon: tidak diinventarisasi). |
| DM group, panggilan audio/video DM, E2E encryption DM | Skema sudah mengizinkan `kind='group'`, tapi UI/route group belum dibangun; E2E butuh desain kunci sendiri, bukan v1.0. |
| Mute kata (muted words) | `could` di matrix; butuh tabel + filter FTS. v1.0 baru mute akun. |
| Notifikasi email (digest) dan email transaksional selain verifikasi/reset | `notification_settings.email_digest` ada, worker belum. |
| GIF picker (Tenor) | Butuh kunci API pihak ketiga; `could`. |
| Native app (Expo) | PWA mobile-first dulu; shell S38 jadi acuan layout. |
| Offline penuh (feed cache) | v1.0 simpan draft di IndexedDB + shell PWA; cache feed tidak. |
| Moderasi otomatis / layanan trust & safety | v1.0 hanya antrean laporan manual di `/admin`. |
| Multi-tenant, organisasi, role selain `user`/`moderator`/`admin` | Produk konsumen tunggal. |
| Search engine eksternal, Redis, message queue khusus | Postgres + Inngest cukup untuk skala v1.0. |
| i18n lengkap semua string | v1.0 dua bahasa (en/id) hanya untuk string UI utama; konten user tidak diterjemahkan. |

---

## 9. Bagian yang menggigit

Hal-hal yang sudah kelihatan akan bikin bug kalau tidak diputuskan sekarang, beserta keputusannya.

**Counter dan trigger.** Semua trigger counter adalah `SECURITY DEFINER` dengan `set search_path = public, pg_temp` supaya jalan sama untuk service role maupun koneksi migration. Handler tidak pernah menulis counter. Update counter selalu satu statement `update ... set x = greatest(x + delta, 0)`; karena baris `post_metrics` terkunci di transaksi yang sama dengan insert like, dua like bersamaan tidak saling menimpa. Deadlock bisa terjadi kalau dua transaksi menyentuh `profiles` (follower_count) dan `post_metrics` dengan urutan berlawanan; handler `withTx` me-retry sekali pada SQLSTATE `40P01`/`40001`. `reconcile_counters()` malam tetap jadi jaring terakhir.

**Like/repost/bookmark beruntun.** PK (user_id, post_id) yang menolak duplikat adalah fitur, bukan error: handler memakai `insert ... on conflict do nothing returning *`; kalau tidak ada baris kembali, respons tetap `200` dengan state akhir. Tidak perlu `select` dulu.

**Hapus post yang punya reply/repost.** Soft delete (`deleted_at`) tidak menghapus baris anak. `reply_count` induk dikurangi lewat trigger `posts_after_soft_delete`. Post yang di-quote: `quoted_post_id` tetap, tetapi API mengganti isinya dengan `{unavailable:true}` saat `deleted_at` terisi. Post yang di-pin: sumber kebenarannya hanya `posts.is_pinned`; unique index `posts_pinned_idx (author_id) where is_pinned` memaksa maksimal satu, trigger `posts_before_update` melepas pin saat post di-soft-delete, dan handler pin memeriksa post milik sendiri serta melepas pin lama dalam transaksi yang sama.

**Edit post.** Dua lapis: handler mengecek `edit_count < 5` dan `now() - created_at <= 1 jam` untuk pesan error yang ramah; trigger `posts_before_update` tetap menolak kalau handler lalai, dan `post_edits` menyimpan body lama. Kolom `id`, `author_id`, `created_at` tidak boleh berubah.

**DM dan pesan dobel.** Klien membuat `client_nonce` uuid sekali per kirim dan memakainya ulang saat retry. Konflik `dm_nonce_unique` → handler `SELECT` pesan yang ada dan mengembalikan `200`. `unread_count` tidak dihitung manual: `direct_messages_after_insert` menambah 1 untuk setiap peserta selain pengirim (yang `hidden` lebih dulu dibalik jadi `request`), dan `POST .../read` memindahkan `last_read_message_id` hanya maju (bandingkan tuple `(created_at, id)`), lalu `recompute_unread` menghitung ulang. Pesan baru yang masuk bersamaan setelah `read` tetap terhitung karena insert-nya menambah 1 di transaksi sendiri.

**Urutan inbox DM.** `conversation_participants.last_message_at` diperbarui trigger saat insert pesan; index `cp_inbox_idx (user_id, request_state, last_message_at desc nulls last, conversation_id)` melayani halaman inbox. Request yang di-`hidden` hilang dari inbox; kalau pengirim mengirim pesan baru, `direct_messages_after_insert` mengubahnya jadi `request` lagi untuk penerima (dan menaikkan `unread_count`).

**Cursor.** Cursor ditandatangani HMAC dengan `CURSOR_SECRET`; isi `{t, i, d}`. Tanpa ini klien bisa mengarang cursor untuk melompati aturan filter; dengan ini hanya `400`. Ties `created_at` (banyak post dalam 1 ms) tidak menghasilkan item dobel karena `id` ikut urut.

**Feed For you untuk akun baru.** Akun tanpa follow dan tanpa minat akan menampilkan timeline kosong. Aturan v1.0: kalau `following_count = 0` dan `profile_interests` kosong, For you jatuh ke "post dengan like/repost terbanyak 24 jam terakhir, lalu terbaru", dan setelah 2 minggu ada sinyal follow, ranking pindah ke `skor = 3·like + 4·repost + 1·reply + 2·mutual`, dibagi `(umur_jam + 2)^0.8`. Semua di SQL, tidak ada model.

**Protected account.** Visibilitas adalah fungsi dari `can_view(viewer, author)`: publik, atau viewer adalah author, atau viewer adalah follower accepted (dan bukan diblokir). Semua query post memakai helper `visibleAuthorIds(viewer)` di `lib/access.ts` yang mengembalikan himpunan uuid yang boleh dilihat, dipakai di `WHERE author_id = any($1)`. Untuk halaman profil publik, viewer yang tidak berhak mendapat `403 profile_protected` pada tab yang butuh akses (Posts, Media, Likes, Replies), bukan daftar kosong.

**Block.** Trigger `blocks_after_insert` menghapus follow dua arah dan notifikasi follow di antara keduanya. DM dengan akun yang diblokir ditolak handler (`404 conversation_not_found`) dan percakapannya tidak muncul di inbox; `visibleAuthorIds(viewer)` di `lib/access.ts` mengecualikan akun yang saling blokir di dua arah.

**Rate limit.** Tabel `rate_limits (bucket, window_start, hits)` di-upsert dengan `insert ... on conflict (bucket, window_start) do update set hits = hits + 1 returning hits`. Bucket adalah `route_kelas:<user_id|ip>`, window_start = `to_timestamp(floor(epoch / window) * window)`. Batas awal: login `10 per 15 menit per ip+email`; post `50 per 3 jam per user`; like `200 per 15 menit`; follow `400 per hari`; buat percakapan DM baru `50 per hari`; presign media `60 per jam`; search `60 per menit`; report `20 per hari`; reset password `5 per jam`. Prune menghapus baris > 1 hari. `Retry-After` dihitung dari `window_start + window - now()`.

**Search.** `to_tsquery('simple', ...)` dengan keyword di-escape (setiap token dihubungkan `&`, tanda baca dibuang). Hasil Top diurut `ts_rank_cd + bobot umur`, Latest oleh `created_at desc`. Hashtag tidak lewat FTS: `post_tags` diisi trigger dari `#tag` di body, dan tren = `count(*)` dari `post_tags` 24 jam terakhir per tag.

**Ukuran dan validasi.** Semua handler POST/PATCH memakai skema zod; `content-length` > 64 KB ditolak `413` sebelum parse (DM 2 KB, post 1 KB, sisanya mengikuti). Username lowercase unik dengan `citext`; reserved list (`admin`, `api`, `peace`, `ryo`, `support`, `settings`, `messages`, dll.) dicek handler sebelum insert. Body post di-trim, newline ganda dirapikan, dan `\u0000` ditolak.

**Media.** Presign tidak menjamin file pernah diunggah. Karena itu `finalize` wajib `HEAD` objek dan mencocokkan `Content-Length` dengan `size_bytes`; kalau beda → `422 upload_incomplete`. Job `media-sweep` (tiap 15 menit) menandai `uploading` > 1 jam sebagai `failed`, dan menghapus asset `failed`/tak terpakai > 24 jam dari R2/Stream.

**Realtime terputus.** Supabase Realtime reconnect otomatis, tetapi event yang terlewat tidak dikirim ulang. Klien karena itu selalu melakukan `GET` catch-up saat status subscribe kembali `SUBSCRIBED` (DM: `?after=<last_id>`; notifikasi: ambil 20 terbaru). Tanpa jaring ini, notif bisa hilang saat tab tidur.

**Akun dinonaktifkan.** `deactivated_at` membuat profil dan post tidak terlihat di publik, sesi dicabut, dan login mengembalikan `403 account_deactivated` sampai 30 hari (bisa dipulihkan dengan login). Setelah 30 hari, job `prune` menghapus `profiles` baris (cascade ke konten), lalu menghapus objek media lewat antrean. Ini hard delete yang disengaja.

**Zona waktu dan tanggal lahir.** Semua timestamp `timestamptz` UTC; tampilan memakai `Intl.DateTimeFormat` di klien. `birth_date` adalah `date` dan dicek terhadap tanggal hari ini di UTC; selisih satu hari di sekitar tengah malam tidak berdampak pada gate umur.

**Standar error.** Kode error string stabil (`invalid_body`, `username_taken`, `post_locked`, `edit_limit_reached`, `dm_blocked`, `conversation_not_found`, ...) supaya klien bisa memetakan ke snackbar/terjemahan tanpa mencocokkan pesan.
