# Peace API — daftar route

Dokumen ini diturunkan dari `docs/architect.md` dan jadi acuan tunggal untuk `replica-build`. Semua route ada di bawah `/api`, diimplementasikan sebagai Route Handler Next.js (`app/api/.../route.ts`).

Total **122 route** dalam **13 grup**. Angka dihitung dari daftar di bawah; kalau ada route baru, tambahkan di sini dulu, baru di kode.

## Konvensi

- **Auth**: `publik` (tanpa sesi), `opsional` (publik, tapi personalisasi/state viewer kalau ada sesi), `wajib` (cookie sesi Supabase valid), `wajib + reauth` (plus bukti password ≤5 menit dari `/api/auth/reauth`), `admin` (role `admin`/`moderator`), `sistem` (secret internal: `CRON_SECRET` atau signature webhook).
- **Format**: JSON UTF-8. Error selalu `{error: {code, message, details?}}` dengan status HTTP yang cocok (`400` validasi, `401` belum login, `403` diblokir/tidak boleh, `404` tidak ada atau disembunyikan, `409` konflik, `429` kena rate limit + header `Retry-After`).
- **Cursor**: semua list pakai `?cursor=<opaque>&limit=` (default 20, maks 50). Response `{items: [...], next_cursor: string|null}`. Cursor adalah base64 dari tuple `(created_at, id)`; urutan selalu deterministik supaya tidak ada item dobel/hilang saat ada insert baru.
- **Idempotency**: `POST /api/posts` dan `POST /api/dm/conversations/[id]/messages` menerima header `Idempotency-Key` (atau `client_nonce` untuk DM). Kirim ulang dengan key sama mengembalikan hasil yang sama, bukan bikin post/pesan baru.
- **Rate limit**: dicek di handler sebelum query (tabel `rate_limits`, lihat architect §rate limit).
- **Bentuk data**: user di response = `{id, username, display_name, avatar_url, is_protected}`. Post = `{id, author, body, created_at, edited_at, media[], poll?, quoted_post?, metrics{...}, viewer_state{liked, reposted, bookmarked}}`.

## Ringkasan per grup

| Grup | Jumlah route |
| --- | --- |
| Auth | 12 |
| Profil | 32 |
| Timeline | 5 |
| Post | 19 |
| Cari | 8 |
| Notifikasi | 3 |
| DM | 12 |
| Media | 6 |
| Realtime | 3 |
| Draft | 4 |
| List | 9 |
| Moderasi | 5 |
| Sistem | 4 |
| **Total** | **122** |

## Auth

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/api/auth/signup/start` | publik | F01 | Mulai daftar: cek email, validasi umur ≥13, kirim OTP 6 digit | `{email, birth_date}` | `{next:'verify', resend_after}` |
| POST | `/api/auth/signup/verify` | publik | F01 | Verifikasi OTP; set cookie sesi; lanjut ke langkah password | `{email, code}` | `{next, has_password}` |
| POST | `/api/auth/signup/password` | wajib | F01 | Set password untuk sesi pendaftaran | `{password}` | `{next:'username'}` |
| GET | `/api/auth/username-available` | publik | F01 | Cek ketersediaan username + saran handle | `?username=` | `{available, suggestions[]}` |
| POST | `/api/auth/signup/complete` | wajib | F01 | Buat profil (username, nama), simpan minat + follow awal | `{username, display_name, bio?, avatar_asset_id?, interests[], follow_usernames[]}` | `{user}` |
| POST | `/api/auth/login` | publik | F02 | Login email/username + password | `{identifier, password}` | `{user} + cookie` |
| POST | `/api/auth/logout` | wajib | F02 | Akhiri sesi di perangkat ini | `{}` | `204` |
| POST | `/api/auth/password/forgot` | publik | F03 | Kirim email reset password (selalu dijawab sama) | `{email}` | `{sent:true}` |
| POST | `/api/auth/password/reset` | wajib | F03 | Set password baru setelah callback recovery | `{password}` | `{ok:true}` |
| POST | `/api/auth/verify-email/resend` | wajib | F01 | Kirim ulang kode verifikasi | `{}` | `{resend_after}` |
| GET | `/api/auth/session` | opsional | S02 | User + profil ringkas untuk header dan gate | `-` | `{user|null}` |
| POST | `/api/auth/reauth` | wajib | S28 | Verifikasi ulang password untuk aksi sensitif | `{password}` | `{reauth_until}` |

## Profil

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/me` | wajib | S27 | Data akun + setelan lengkap milik sesi | `-` | `{user, settings, counts}` |
| PATCH | `/api/me` | wajib | F16 | Ubah nama, bio, lokasi, website, tanggal lahir, avatar, cover | `{display_name?, bio?, location?, website?, birth_date?, avatar_asset_id?, cover_asset_id?}` | `{user}` |
| PATCH | `/api/me/settings` | wajib | S29 | Privasi (protected, DM policy, discoverability, read receipt) + tampilan (theme, seed, locale, text scale) | `{is_protected?, dm_policy?, discoverable_by_email?, send_read_receipts?, theme?, seed_color?, locale?, text_scale?}` | `{settings}` |
| PATCH | `/api/me/notifications` | wajib | S30 | Setelan notifikasi per jenis + push | `{push_enabled?, likes?, replies?, reposts?, quotes?, mentions?, follows?, dms?, email_digest?}` | `{settings}` |
| PATCH | `/api/me/username` | wajib + reauth | F16 | Ganti username | `{username}` | `{user}` |
| PATCH | `/api/me/password` | wajib + reauth | S28 | Ganti password | `{password}` | `{ok:true}` |
| POST | `/api/me/email/change` | wajib + reauth | S28 | Minta kode verifikasi ke email baru | `{email}` | `{sent:true, resend_after}` |
| POST | `/api/me/email/confirm` | wajib | S28 | Konfirmasi email baru dengan kode | `{code}` | `{user}` |
| GET | `/api/me/interests` | wajib | S07 | Minat/topik terpilih | `-` | `{topics[]}` |
| PUT | `/api/me/interests` | wajib | S07 | Ganti minat/topik (maks 5) | `{topics[]}` | `{topics[]}` |
| POST | `/api/me/deactivate` | wajib + reauth | S28 | Nonaktifkan akun (soft, bisa dipulihkan 30 hari) | `{reason?}` | `{deactivated_at}` |
| GET | `/api/me/export` | wajib | S28 | Ekspor data akun (JSON) untuk dibawa pergi | `-` | `application/json` |
| GET | `/api/users/[username]` | opsional | S15 | Header profil + state viewer (follow/pending/block/mute) | `-` | `{profile, viewer_state}` |
| GET | `/api/users/[username]/posts` | opsional | S15 | Tab Posts (pinned dulu), cursor | `?cursor=` | `{items[], next_cursor}` |
| GET | `/api/users/[username]/replies` | opsional | S15 | Tab Replies | `?cursor=` | `{items[], next_cursor}` |
| GET | `/api/users/[username]/reposts` | opsional | S15 | Tab Reposts (repost + quote) | `?cursor=` | `{items[], next_cursor}` |
| GET | `/api/users/[username]/media` | opsional | S15 | Tab Media (grid) | `?cursor=` | `{items[], next_cursor}` |
| GET | `/api/users/[username]/likes` | opsional | S15 | Tab Likes (disembunyikan untuk profil protected yang bukan follower) | `?cursor=` | `{items[], next_cursor}` |
| GET | `/api/users/[username]/followers` | opsional | S17 | Daftar followers + filter search | `?cursor=&q=` | `{items[], next_cursor}` |
| GET | `/api/users/[username]/following` | opsional | S17 | Daftar following + filter search | `?cursor=&q=` | `{items[], next_cursor}` |
| POST | `/api/users/[username]/follow` | wajib | F11 | Follow / minta follow (akun protected → pending) | `{}` | `{state:'accepted'|'pending'}` |
| DELETE | `/api/users/[username]/follow` | wajib | F11 | Unfollow / batalkan request | `-` | `204` |
| GET | `/api/me/follow-requests` | wajib | S18 | Daftar permintaan follow masuk | `?cursor=` | `{items[], next_cursor}` |
| POST | `/api/follow-requests/[username]/accept` | wajib | S18 | Terima permintaan follow dari @username | `{}` | `{state:'accepted'}` |
| DELETE | `/api/follow-requests/[username]` | wajib | S18 | Tolak / hapus permintaan follow | `-` | `204` |
| POST | `/api/users/[username]/block` | wajib | F17 | Block: putus follow dua arah, tutup DM | `{}` | `{blocked:true}` |
| DELETE | `/api/users/[username]/block` | wajib | S31 | Unblock | `-` | `204` |
| POST | `/api/users/[username]/mute` | wajib | F17 | Mute (opsional durasi + matikan notifikasi) | `{duration_minutes?, mute_notifications?}` | `{muted_until|null}` |
| DELETE | `/api/users/[username]/mute` | wajib | S31 | Unmute | `-` | `204` |
| GET | `/api/me/mutes` | wajib | S31 | Daftar akun yang di-mute | `?cursor=` | `{items[], next_cursor}` |
| GET | `/api/me/blocks` | wajib | S31 | Daftar akun yang di-block | `?cursor=` | `{items[], next_cursor}` |
| GET | `/api/suggestions/users` | opsional | S07 | Saran akun: mutual, minat, populer | `?limit=` | `{items[]}` |

## Timeline

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/timeline/following` | wajib | S10 | Timeline kronologis dari following (post + repost; reply ke akun non-follow di-hide) | `?cursor=` | `{items[], next_cursor}` |
| GET | `/api/timeline/for-you` | opsional | S10 | Timeline ranking (guest: populer; login: graf + minat) | `?cursor=` | `{items[], next_cursor}` |
| GET | `/api/timeline/new-count` | opsional | S10 | Jumlah post baru sejak ?since untuk pill (poll 30 dtk) | `?since=` | `{count}` |
| GET | `/api/bookmarks` | wajib | S25 | Post yang di-bookmark | `?cursor=` | `{items[], next_cursor}` |
| DELETE | `/api/bookmarks` | wajib | S25 | Kosongkan semua bookmark | `-` | `204` |

## Post

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/api/posts` | wajib | F04 | Buat post / reply / quote / thread (array item, 1 transaksi, Idempotency-Key) | `{items:[{body, media_ids[], alt_texts[], poll?, quoted_post_id?, in_reply_to_post_id?, reply_scope?}]}` | `{posts[]}` |
| GET | `/api/posts/[id]` | opsional | S14 | Detail post + metrics + viewer state + poll hasil | `-` | `{post, viewer_state}` |
| GET | `/api/posts/[id]/thread` | opsional | S14 | Rantai ancestor (root → induk langsung) | `-` | `{items[]}` |
| PATCH | `/api/posts/[id]` | wajib | F15 | Edit body (≤1 jam sejak dibuat, maks 5 edit; dipaksa trigger DB) | `{body}` | `{post}` |
| DELETE | `/api/posts/[id]` | wajib | F15 | Hapus post (soft delete) | `-` | `204` |
| POST | `/api/posts/[id]/pin` | wajib | S34 | Sematkan post di profil | `-` | `{pinned:true}` |
| DELETE | `/api/posts/[id]/pin` | wajib | S34 | Lepas sematan | `-` | `204` |
| GET | `/api/posts/[id]/replies` | opsional | S14 | Balasan post, urut relevant|latest | `?cursor=&sort=` | `{items[], next_cursor}` |
| GET | `/api/posts/[id]/quotes` | opsional | F08 | Post yang mengutip | `?cursor=` | `{items[], next_cursor}` |
| GET | `/api/posts/[id]/likers` | opsional | F10 | Daftar yang like | `?cursor=` | `{items[], next_cursor}` |
| GET | `/api/posts/[id]/reposters` | opsional | F09 | Daftar yang repost | `?cursor=` | `{items[], next_cursor}` |
| POST | `/api/posts/[id]/like` | wajib | F10 | Like (idempoten) | `{}` | `{liked:true, like_count}` |
| DELETE | `/api/posts/[id]/like` | wajib | F10 | Unlike | `-` | `{liked:false, like_count}` |
| POST | `/api/posts/[id]/repost` | wajib | F09 | Repost langsung (idempoten) | `{}` | `{reposted:true, repost_count}` |
| DELETE | `/api/posts/[id]/repost` | wajib | F09 | Undo repost | `-` | `{reposted:false, repost_count}` |
| POST | `/api/posts/[id]/bookmark` | wajib | S25 | Tambah bookmark | `{}` | `{bookmarked:true}` |
| DELETE | `/api/posts/[id]/bookmark` | wajib | S25 | Hapus bookmark | `-` | `{bookmarked:false}` |
| POST | `/api/posts/[id]/view` | opsional | S14 | Catat view (dedupe per viewer_key) | `{}` | `204` |
| POST | `/api/posts/[id]/vote` | wajib | F04 | Vote poll (ditolak trigger bila lewat ends_at) | `{option_id}` | `{poll}` |

## Cari

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/search/posts` | opsional | F12 | Cari post: tab top|latest|media + filter from, to, min_likes, lang | `?q=&tab=&from=&to=&min_likes=&lang=&cursor=` | `{items[], next_cursor}` |
| GET | `/api/search/users` | opsional | F12 | Cari orang (prefix + trigram) | `?q=&cursor=` | `{items[], next_cursor}` |
| GET | `/api/search/suggest` | opsional | F12 | Typeahead: user, hashtag, query tersimpan | `?q=` | `{users[], hashtags[], saved[]}` |
| GET | `/api/explore/trends` | opsional | S20 | Tren per kategori (hashtag 24 jam terakhir) | `?category=&region=` | `{items[]}` |
| GET | `/api/hashtags/[tag]/posts` | opsional | F12 | Post dengan hashtag tertentu | `?tab=&cursor=` | `{items[], next_cursor}` |
| GET | `/api/search/saved` | wajib | S32 | Query tersimpan | `-` | `{items[]}` |
| POST | `/api/search/saved` | wajib | S32 | Simpan query | `{query}` | `{item}` |
| DELETE | `/api/search/saved/[id]` | wajib | S32 | Hapus query tersimpan | `-` | `204` |

## Notifikasi

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/notifications` | wajib | S21 | Daftar notifikasi (grouped by group_key), tab all|mentions | `?tab=&cursor=` | `{items[], next_cursor}` |
| GET | `/api/notifications/unread-count` | wajib | S21 | Jumlah belum dibaca untuk badge | `-` | `{count}` |
| POST | `/api/notifications/read` | wajib | S21 | Tandai sudah dibaca (semua / sampai id) | `{up_to_id?}` | `{updated}` |

## DM

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/dm/conversations` | wajib | S22 | Inbox atau requests, urut last_message_at | `?tab=inbox|requests&cursor=` | `{items[], next_cursor}` |
| POST | `/api/dm/conversations` | wajib | S24 | Cari/buat percakapan direct (dm_key unik, get-or-create) | `{usernames:[1..]}` | `{conversation, request_state}` |
| GET | `/api/dm/conversations/[id]` | wajib | S23 | Header percakapan + peserta + request_state | `-` | `{conversation, participants[]}` |
| GET | `/api/dm/conversations/[id]/messages` | wajib | S23 | Riwayat pesan; ?before= untuk halaman lama, ?after= untuk catch-up realtime | `?before=&after=&limit=` | `{items[], next_cursor}` |
| POST | `/api/dm/conversations/[id]/messages` | wajib | F14 | Kirim pesan (client_nonce idempoten; menerima request → request_state) | `{body, client_nonce, media_asset_id?}` | `{message}` |
| DELETE | `/api/dm/messages/[id]` | wajib | S23 | Hapus pesan sendiri (soft, untuk semua) | `-` | `204` |
| POST | `/api/dm/conversations/[id]/read` | wajib | S23 | Tandai terbaca sampai last_message_id | `{last_message_id}` | `{unread_count:0}` |
| POST | `/api/dm/conversations/[id]/accept` | wajib | F14 | Terima message request → inbox | `{}` | `{request_state:'inbox'}` |
| DELETE | `/api/dm/conversations/[id]/request` | wajib | F14 | Hapus message request | `-` | `204` |
| DELETE | `/api/dm/conversations/[id]` | wajib | S22 | Sembunyikan/keluar percakapan untuk diri sendiri | `-` | `204` |
| GET | `/api/dm/conversations/[id]/search` | wajib | S23 | Cari teks di dalam percakapan | `?q=&cursor=` | `{items[], next_cursor}` |
| GET | `/api/dm/unread-count` | wajib | S22 | Total unread + jumlah request untuk badge | `-` | `{unread, requests}` |

## Media

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/api/media/images/presign` | wajib | F05 | Minta URL upload R2 (PUT langsung); bikin baris media_assets status uploading | `{mime_type, size_bytes}` | `{asset_id, upload_url, headers, expires_at}` |
| POST | `/api/media/videos/presign` | wajib | F05 | Minta direct upload URL Cloudflare Stream | `{mime_type, size_bytes, duration_ms?}` | `{asset_id, upload_url, stream_uid}` |
| POST | `/api/media/[id]/finalize` | wajib | F05 | Konfirmasi upload selesai → status processing → job Inngest | `{size_bytes?}` | `{status:'processing'|'ready'}` |
| GET | `/api/media/[id]` | wajib | F05 | Polling status + URL varian | `-` | `{status, urls, width, height, blur_hash}` |
| DELETE | `/api/media/[id]` | wajib | S11 | Buang asset yang belum ditempel | `-` | `204` |
| POST | `/api/webhooks/cloudflare-stream` | sistem | F05 | Webhook video ready/error (verifikasi signature, idempoten) | `{uid, status, duration, thumbnail}` | `{received:true}` |

## Realtime

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/push/config` | publik | S30 | VAPID public key untuk Web Push | `-` | `{vapid_public_key}` |
| POST | `/api/push/subscribe` | wajib | S30 | Simpan subscription Web Push perangkat | `{endpoint, keys:{p256dh, auth}}` | `{id}` |
| DELETE | `/api/push/subscribe` | wajib | S30 | Hapus subscription perangkat | `{endpoint}` | `204` |

## Draft

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/drafts` | wajib | S13 | Daftar draft (thread tersimpan) | `?cursor=` | `{items[], next_cursor}` |
| POST | `/api/drafts` | wajib | S13 | Simpan draft / thread | `{items[], reply_to_post_id?, quoted_post_id?}` | `{draft}` |
| PATCH | `/api/drafts/[id]` | wajib | S13 | Update isi draft | `{items[]}` | `{draft}` |
| DELETE | `/api/drafts/[id]` | wajib | S13 | Hapus draft | `-` | `204` |

## List

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/lists` | wajib | S26 | List milik dan yang diikuti | `-` | `{items[]}` |
| POST | `/api/lists` | wajib | S26 | Buat list | `{name, description?, is_private?}` | `{list}` |
| GET | `/api/lists/[id]` | opsional | S26 | Detail list + member + timeline list | `?cursor=` | `{list, members[], items[], next_cursor}` |
| PATCH | `/api/lists/[id]` | wajib | S26 | Ubah nama/deskripsi/privasi | `{name?, description?, is_private?}` | `{list}` |
| DELETE | `/api/lists/[id]` | wajib | S26 | Hapus list | `-` | `204` |
| PUT | `/api/lists/[id]/members/[username]` | wajib | S26 | Tambah member | `{}` | `204` |
| DELETE | `/api/lists/[id]/members/[username]` | wajib | S26 | Keluarkan member | `-` | `204` |
| POST | `/api/lists/[id]/subscribe` | wajib | S26 | Ikuti list (buat sendiri: otomatis) | `{}` | `204` |
| DELETE | `/api/lists/[id]/subscribe` | wajib | S26 | Berhenti ikut list | `-` | `204` |

## Moderasi

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/api/reports` | wajib | S35 | Lapor post/user/pesan (sekali per target per pelapor) | `{target_type, target_id, reason, note?}` | `{report}` |
| GET | `/api/admin/reports` | admin | S35 | Antrian laporan | `?status=&cursor=` | `{items[], next_cursor}` |
| PATCH | `/api/admin/reports/[id]` | admin | S35 | Ubah status + aksi (soft delete post / suspend user / dismiss) | `{status, action?}` | `{report}` |
| POST | `/api/admin/users/[username]/suspend` | admin | S35 | Suspend akun | `{reason}` | `{suspended:true}` |
| DELETE | `/api/admin/users/[username]/suspend` | admin | S35 | Cabut suspend | `-` | `204` |

## Sistem

| Method | Path | Auth | Flow | Ringkasan | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/health` | publik | S10 | Cek DB + versi deploy | `-` | `{ok, db, version}` |
| GET | `/api/config` | opsional | S01 | Batas & flag (280, 4 media, 1000 DM, seed warna) | `-` | `{limits, seed, flags}` |
| POST | `/api/internal/cron/reconcile` | sistem | S10 | Cron malam: reconcile_counters() | `-` | `{ok}` |
| POST | `/api/internal/cron/prune` | sistem | S10 | Cron: hapus rate_limits lama, post_views >30h, media orphan >24j, push_jobs terkirim >7h | `-` | `{deleted{}}` |
