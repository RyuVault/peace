# Recon map: X (Twitter) → clone "Peace"

**Scope:** core social loop — timeline, posting (text/media/thread), follow, like/reply/repost, profil, search/explore, notifikasi, DM, settings (web app, mobile-first responsive).
**For:** Ryo — produk sendiri bernama **Peace**, gaya **Google Pixel / Material You (Material 3 Expressive)**.
**Date:** 31 Desember 2026
**Metode:** halaman publik x.com + help.x.com + App Store/Play Store listing, dibaca manual lewat browser headless (tanpa login, tanpa scraping, tanpa bulk). Semua halaman yang butuh login ditandai `[asumsi]` = asumsi dari knowledge publik, bukan hasil lihat langsung.

Legenda bukti: `[lihat]` = terlihat di halaman publik hari ini · `[help]` = artikel help center resmi · `[asumsi]` = butuh login, dari pengetahuan publik.

---

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | Help Center — Using X (indeks) | https://help.x.com/en/using-x | 160 artikel terindeks; sumber fitur paling lengkap |
| 2 | Help Center — artikel (30 terbaca dari 32 dicoba; 2 artikel 404) | https://help.x.com/en/using-x/… | `create-x-account`, `x-timeline`, `how-to-post`, `create-a-thread`, `edit-post`, `undo-post`, `delete-posts`, `types-of-posts`, `mentions-and-replies`, `how-to-repost`, `liking-posts-and-moments`, `how-to-follow-someone-on-x`, `following-faqs`, `follow-requests`, `x-search`, `x-advanced-search`, `saving-searches`, `x-trending-faqs`, `bookmarks`, `direct-messages`, `direct-message-faqs`, `dm-blocking`, `blocking-and-unblocking-accounts`, `x-mute`, `communities`, `account-suggestions`, `x-search-people`, `post-and-moment-url`, `posting-gifs-and-pictures`, `x-polls` |
| 3 | Landing publik (logged out) | https://x.com/ | `[lihat]` "Happening now." + Continue with phone / Google / Apple / email-username, footer, QR app |
| 4 | Auth chooser | https://x.com/i/jf/onboarding/web?mode=signup · ?mode=login | `[lihat]` "See what's happening — Select an option below" |
| 5 | Reset password | https://x.com/i/jf/web/password_reset | `[lihat]` "Find your account — Enter your email or username" |
| 6 | Profil publik | https://x.com/X | `[lihat]` header, tabs Posts/Replies/Reposts/Media/Articles, Follow, Mention, counts, aria-label tiap aksi |
| 7 | Post permalink publik | https://x.com/X/status/2138457507005915411 | `[lihat]` post detail, balasan, gate "Log in or sign up", "Relevant people", "What's happening" |
| 8 | Redirect login wall | /explore, /search?q=, /notifications, /messages, /settings/account | `[lihat]` semua redirect ke `…/onboarding/web?redirect_after_login=…&mode=login` |
| 9 | App Store listing | https://apps.apple.com/us/app/x/id333903271 | deskripsi fitur, daftar In-App Purchase, rating 16+, 780,8 MB, 11 jt rating |
| 10 | Google Play listing | https://play.google.com/store/apps/details?id=com.twitter.android | deskripsi fitur (Grok, Spaces, Communities, DM, Premium, video 3 jam) |
| 11 | Font Google Sans Flex (OFL) | https://fonts.google.com/specimen/Google+Sans+Flex | lisensi SIL OFL 1.1, dirilis publik Nov 2025 — dipakai untuk tipografi Peace |
| 12 | Material 3 / M3 Expressive token | https://m3.material.io/styles/motion/overview/how-it-works | motion physics, warna tonal, shape scale |

Referensi screenshot tersimpan di `recon/screens/` (hanya buat pembanding layout, **tidak pernah dikirim ke produk**).

---

## Core loop

**Seseorang ikut akun → melihat timeline → memposting sesuatu → dapat like/reply/repost → notifikasi menariknya balik.**

Yang membuat loop ini jalan: timeline cepat, composer rendah friksi, dan notifikasi yang jelas. Semua fitur lain (search, DM, list, bookmark) adalah pelengkap loop ini.

---

## Screens

38 layar web (mobile shell dihitung 1). Kolom **states** mencatat state yang relevan untuk dibangun; yang berlabel `[asumsi]` belum dilihat langsung.

| ID | screen | route / cara ke sana | tujuan | komponen utama | states terlihat / harus ada |
| --- | --- | --- | --- | --- | --- |
| S01 | Landing (logged out) | `/` `[lihat]` | perkenalkan nilai + gerbang masuk | hero "Happening now.", tombol auth (phone, Google, Apple), form email/username, footer, QR app | default, loading tombol OAuth, error kredensial, mobile stack |
| S02 | Auth chooser | `/i/jf/onboarding/web?mode=signup\|login` `[lihat]` | satu layar untuk daftar & masuk | 4 opsi (phone, Google, Apple, email), divider "or", input email/username, tombol Continue | signup/login, error, loading |
| S03 | Buat akun — identitas | step 1 `[asumsi]` | nama, email/phone, tanggal lahir | text field, date picker, copy umur minimum | error format, email sudah dipakai, umur di bawah batas |
| S04 | Verifikasi kode | step 2 `[asumsi]` | buktikan email/phone | 6 kotak OTP, resend timer, ganti kontak | kode salah, kedaluwarsa, resend throttle |
| S05 | Buat password | step 3 `[asumsi]` | sandi akun | password field + reveal, strength hint | lemah, mismatch |
| S06 | Pilih username | step 4 `[asumsi]` | handle unik | input prefiks `@`, cek ketersediaan live | tersedia, terpakai + saran otomatis |
| S07 | Setup profil + saran ikuti | step 5 `[asumsi]` | avatar, bio, minat, follow awal | upload avatar, bio counter, chip topik, daftar akun disarankan | semua di-skip, daftar kosong |
| S08 | Masuk — identitas → password | `/i/flow/login` `[asumsi]` | login dua langkah | input username/email → password, "Forgot password?" | akun tidak ada, password salah, akun terkunci, 2FA |
| S09 | Reset password | `/i/jf/web/password_reset` `[lihat]` | minta link reset | input email/username, tombol Continue, teks konfirmasi | terkirim, akun tidak dikenal, rate limited |
| S10 | Home timeline | `/home` `[asumsi]` | konsumsi + interaksi | tab For you / Following, daftar post, pill "post baru", infinite scroll, pull-to-refresh | loading skeleton, kosong (belum follow siapa-siapa), error + retry, offline, ada post baru, habis |
| S11 | Composer (post baru) | FAB / `/compose/post` `[asumsi]` | nulis post | textarea auto-grow, ring sisa 280, tombol media/GIF/poll/emoji/lokasi, audience selector, tombol Post | kosong (Post disabled), 280 penuh, lebih dari 280 (blok merah), upload progress, upload gagal, draft tersimpan |
| S12 | Thread composer | dari S11 "+" `[asumsi]` | rangkai beberapa post | daftar kartu post yang bisa dihapus/di-reorder, tombol "+ Add another post", "Post all" | 1 post, banyak post, ada yang kosong, draft thread |
| S13 | Drafts | `/compose/post` → drafts `[asumsi]` | lanjutkan tulisan | list draft + jumlah post, swipe/aksi hapus | kosong, ada draft |
| S14 | Post detail / percakapan | `/{user}/status/{id}` `[lihat]` | baca konteks + balas | post induk, aksi (reply/repost/like/bookmark/share/view count), balasan, urutan balasan, reply composer, gate login untuk guest | guest (gate "Log in or sign up"), post dihapus, balasan kosong, balasan dari akun diblokir, "Show more replies" |
| S15 | Profil | `/{username}` `[lihat]` | identify + arsip | cover, avatar, nama, handle, bio, lokasi, tautan, tanggal join, jumlah Following/Followers, tombol Follow/Following, tab Posts/Replies/Reposts/Media/Articles/(Likes), daftar post | publik vs protected, sendiri (Edit profile), sudah follow / belum / follow back / pending, akun diblokir, akun tanpa post, media grid kosong |
| S16 | Edit profil | modal dari S15 `[asumsi]` | ubah identitas | avatar & cover upload, nama, bio, lokasi, link, tanggal lahir | validasi, upload gagal, perubahan tersimpan |
| S17 | Followers / Following | `/{username}/followers`, `/following` `[asumsi]` | kelola relasi | tab, list item dengan tombol Follow/Following, search dalam list | kosong, private (tidak terlihat), tombol loading |
| S18 | Follower requests | `/follow_requests` `[asumsi]` | setujui akun protected | list dengan tombol centang / silang | kosong (pesan hilang total), banyak |
| S19 | Search results | `/search?q=` `[asumsi]` | temukan post/akun | search bar, tab Top/Latest/People/Media/Lists, filter chips, list hasil, "Advanced search" | kosong, tidak ada hasil, loading, query tersimpan |
| S20 | Explore | `/explore` `[asumsi]` | discovery tanpa query | search bar, tren per kategori (Trending, News, Sports, Entertainment…), blok "What's happening", saran akun | default, lokasi diubah, tren kosong |
| S21 | Notifications | `/notifications` `[asumsi]` | tarik balik ke app | tab All / Mentions, list notifikasi bergrup (like, repost, reply, mention, follow, quote), badge belum dibaca | kosong, belum dibaca vs sudah, grup "dan X lainnya", loading |
| S22 | Messages — inbox | `/messages` `[asumsi]` | daftar percakapan | list percakapan (avatar, nama, snippet, waktu, titik biru), tombol new message, tab requests | kosong, ada unread, ada request |
| S23 | DM — percakapan | `/messages/{id}` `[asumsi]` | chat | bubble masuk/keluar, divider tanggal, avatar pengirim, composer pill + attachment, indikator "read", daftar peserta (grup) | kosong, panjang, media, belum terkirim, diblokir, request (Accept/Delete) |
| S24 | DM — pesan baru | modal dari S22 `[asumsi]` | pilih penerima | search orang, list multi-pilih, chip penerima | tidak ada hasil, batas grup |
| S25 | Bookmarks | `/i/bookmarks` `[asumsi]` | arsip pribadi | list post ber-bookmark, tombol hapus bookmark, hapus semua | kosong, ada isi |
| S26 | Lists | `/{user}/lists` `[asumsi]` | timeline buatan kurator | list card, tab member, timeline list | kosong, private list |
| S27 | Settings — akar | `/settings` `[asumsi]` | navigasi setelan | list item bergrup (Your account, Security & account access, Privacy & safety, Accessibility & display, Notifications, Additional resources) | default, mobile full-screen |
| S28 | Settings — akun | `/settings/account` `[asumsi]` | data akun | username, email, phone, ganti password, language, deactivate | tersimpan, butuh verifikasi |
| S29 | Settings — privasi & keselamatan | `/settings/privacy_and_safety` `[asumsi]` | kontrol siapa lihat apa | protected posts toggle, discoverability (kontak/email), DM dari siapa, mute/block lists, search safe mode | toggle on/off, konfirmasi perubahan protected |
| S30 | Settings — notifikasi | `/settings/notifications` `[asumsi]` | atur nada | toggle push/email per jenis, filter kualitas notifikasi | default, tanpa izin push browser |
| S31 | Daftar muted & blocked | `/settings/muted_and_blocked` `[asumsi]` | kelola daftar | tab Muted / Blocked, list + tombol Unmute/Unblock | kosong |
| S32 | Saved searches | `/i/saved_searches` `[asumsi]` | shortcut query | list query tersimpan, hapus | kosong |
| S33 | Media viewer | klik media `[lihat kontrol Previous/Next]` | lihat gambar/video | viewer gelap, tombol prev/next, counter, tutup | video loading, gambar gagal |
| S34 | Overflow post (menu ⋯) | dari S14/S15 `[asumsi]` | aksi kontekstual | bottom sheet: Follow/Unfollow, Mute, Block, Report, Copy link, Share, Delete (milik sendiri), Pin | milik sendiri vs orang lain |
| S35 | Report flow | dari S34 `[asumsi]` | moderasi | pilih alasan, langkah konfirmasi, konfirmasi terkirim | batal, sudah dilaporkan |
| S36 | Mute / Block konfirmasi | dari S34 `[asumsi]` | aksi batas | dialog penjelasan akibat (Block: unfollow dua arah, DM tertutup) | konfirmasi, batal |
| S37 | Notifikasi in-app / toast | global `[asumsi]` | feedback | snackbar "Post terkirim", "Disimpan ke Bookmark", "Disalin", dengan Undo | auto-dismiss, action |
| S38 | Mobile app shell (referensi) | app iOS/Android `[lihat listing]` | kerangka mobile | bottom navigation 4 tujuan (Home, Explore, Notifications, Messages) + FAB composer; nav rail di tablet/desktop | badge, safe area, gesture |

**Tidak diinventarisasi (di luar 1.0):** Spaces (audio live), Live video, Grok, Communities, Premium/creator subscription, Ads Manager, X Pro/Media Studio, Tip/affiliates.

---

## Flows

Hitungan klik = jalur utama, dari layar awal sampai tujuan. `*` = butuh login.

```
F01 Sign up dengan email *                      [lihat S01–S02, asumsi sisanya]
    S01 -> S02 (chooser) -> S03 identitas -> S04 kode -> S05 password -> S06 username -> S07 profil & saran -> S10
    happy path clicks: 10  (klik, isi, lanjut di 6 layar)
    edge: email sudah terdaftar (tawarkan login), kode salah/kedaluwarsa, resend throttle,
          username terpakai (saran otomatis), umur di bawah minimum, user tutup di tengah (progres hilang),
          OAuth Google popup diblokir

F02 Login *
    S02 (input email/username -> Continue) -> S08 password -> (2FA kalau ada) -> redirect_after_login -> S10
    clicks: 4
    edge: akun tidak ada, password salah (percobaan berulang -> challenge), 2FA salah,
          akun terkunci, sudah login tapi buka link login -> redirect home

F03 Lupa password
    S08 "Forgot password?" -> S09 -> email terkirim -> deep link -> set password baru -> S08
    clicks: 4
    edge: akun tidak dikenal, link kedaluwarsa, rate limited, email masuk spam

F04 Posting teks *
    S10 FAB -> S11 tulis -> Post -> S10 (post muncul di atas)
    clicks: 2 (+ mengetik)
    edge: kosong (tombol disabled), pas 280 (ring penuh), >280 (blok), kirim gagal (toast + retry),
          offline (simpan draft), double-submit, post mengandung link (preview card)

F05 Posting dengan media *
    S10 -> S11 -> ikon media -> pilih file -> (alt text / crop) -> Post -> S11 upload progress -> S10
    clicks: 5
    edge: >4 item ditolak, tipe tidak didukung, file > batas, upload lambat (bisa batal), upload gagal sebagian,
          video butuh transcode -> state "processing"

F06 Thread *
    S11 tulis post 1 -> "+" -> S11 tulis post 2 -> "Post all" -> S14 (thread)
    clicks: 4 untuk 2 post
    edge: salah satu post kosong, menghapus post tengah, draft thread, batas jumlah post,
          tambah post ke thread lama dari S14 ("Add another post")

F07 Reply *
    S10/S14 ikon reply -> composer (modal, prefilled @mention) -> Reply -> S14
    clicks: 2
    edge: balasan ke post protected, akun yang membalas diblokir, balasan yang disembunyikan,
          reply sendiri (self-thread), karakter 280, reply dengan media

F08 Quote post *
    S14 ikon repost -> "Quote" -> S11 dengan kartu post dikutip -> Post -> S10
    clicks: 3
    edge: post asli dihapus sebelum kirim, quote yang mengutip quote, karakter dihitung untuk teks sendiri

F09 Repost langsung *
    S14 ikon repost -> "Repost" (1 klik) -> ikon berubah aktif; opsi "Undo repost"
    clicks: 1
    edge: repost post sendiri, repost post yang sudah di-repost, post asli dihapus

F10 Like / unlike *
    S10/S14 tap heart -> aktif optimistis -> tap lagi -> batal
    clicks: 1
    edge: gagal jaringan -> rollback + toast, post private (like tidak tampil di tab Likes publik)

F11 Follow / unfollow *
    S15 (atau kartu saran S10/S07) tombol Follow -> "Following"; unfollow lewat menu/tombol
    clicks: 1 (dari kartu), 2 (dari menu)
    edge: akun protected -> status "Pending" -> diterima/ditolak (S18),
          follow limit, follow lalu unfollow dua arah (block), akun suspended

F12 Cari orang / topik *
    S10 search bar / S20 -> S19 ketik query -> Enter -> tab (Top/Latest/People/Media)
    clicks: 3
    edge: query kosong, tidak ada hasil, query > panjang, hashtag, filter Advanced search (rentang tanggal, from:, min likes),
          simpan pencarian (S32), kata muted menyembunyikan hasil

F13 Notifikasi -> interaksi *
    S21 item notifikasi -> S14 post terkait -> balas/like
    clicks: 2
    edge: post sudah dihapus, notifikasi dari akun yang di-mute, unread badge reset,
          grup "X dan Y lainnya", tab Mentions

F14 DM *
    S22 -> "New message" S24 -> pilih penerima -> S23 kirim -> (pesan masuk -> S22 unread) -> balas
    clicks: 5
    edge: penerima tidak follow -> masuk Requests (Accept/Delete), akun diblokir, penerima tutup DM,
          pesan panjang, media di DM, belum terkirim, read receipt off

F15 Edit & hapus post *
    S14 overflow -> Delete -> konfirmasi -> post hilang (toast + undo singkat); Edit (jendela 1 jam, 5 edit) -> S11 mode edit -> "Update"
    clicks: 3 (hapus), 3 (edit)
    edge: edit lewat jendela, sudah 5 edit, edit thread yang di-repost, hapus post yang dikutip orang lain

F16 Ubah profil *
    S15 "Edit profile" -> S16 -> ubah -> Save -> S15
    clicks: 3
    edge: bio > batas, upload gagal, username ganti (konfirmasi + risiko kehilangan verifikasi)

F17 Mute / block / report *
    S34 overflow -> pilih aksi -> S36 konfirmasi (block) / S35 alasan (report) -> sukses
    clicks: 3–4
    edge: unblock harus dari S31, mute tidak kasih tahu target, block memutus follow dua arah
```

Total flow: 17. Klik paling sedikit: like (1 klik), repost (1 klik), post teks (2 klik).

---

## Components

| component | variants | states | dipakai di |
| --- | --- | --- | --- |
| App bar / top bar | small (judul + back), large (judul besar di profil), search bar | default, scrolled (elevated), with back, with avatar | S01, S14, S15, S19, S20, S22, S23, S24 |
| Navigation rail / drawer (desktop ≥ 1024px) | expanded 256 / collapsed 88, item aktif = tonal pill | hover, focus, active, badge | shell web |
| Bottom navigation bar (mobile) | 4 destinasi + badge | active indicator, badge angka/titik | S38 atau shell mobile |
| FAB composer | regular 56, extended "Post" 56 tinggi | default, pressed, disabled, scroll-shrink | S10, S38 |
| Post card | teks, 1 gambar, 2–4 grid gambar, video (dengan durasi), GIF, poll, quote, thread connector, wrapper repost ("X reposted") | default, hover/pressed, viewed, deleted placeholder, hidden ("post ini disembunyikan"), loading skeleton | S10, S14, S15, S19, S25 |
| Post action row | reply, repost, like, bookmark, share, views | default, hover, active (isi + warna semantik), count 0 / 1 / 1.2K / 2M, animasi pop | semua list post |
| Composer | halaman penuh (mobile), modal dialog (web), reply sheet | kosong, mengisi, penuh, lebih batas, upload, error | S11, S12, reply, edit |
| Char counter ring | ring 280, mode thread | <100%, 100%, >100% merah | S11, S12 |
| Media picker / grid | 1–4 tile, alt-text overlay, tombol hapus | kosong, uploading, failed, ready | S11 |
| Quote card (embed) | dengan/tanpa media | post dihapus ("This post is unavailable"), loading | S11, S14 |
| Poll widget | 2–4 opsi, hasil | voting belum, sudah vote (checkmark), berakhir (pemenang bold), sisa waktu | S14, S10 |
| Profile header | publik, sendiri, protected, akun diblokir | follow / following / follow back / pending / blocked | S15 |
| Avatar | 24, 32, 40, 48, 96–132 (profil), ring tipis surface saat overlap cover | default, fallback inisial, loading | semua |
| Cover image | rasio 3:1, drag/zoom saat upload | default, kosong, upload | S15, S16 |
| Tabs | underline M3 (feed/profile) / segmented (filter) | active, inactive, dengan badge | S10, S15, S17, S19, S21 |
| Follow button | filled (belum), outlined tonal (Following), teks "Pending" | hover, loading, disabled | S07, S10, S15, S17 |
| Search bar | pill 56, dengan avatar di kanan, saran query, recent, saved | focus, mengetik, kosong, hasil langsung | S19, S20, shell |
| Filter chips | Top/Latest/People/Media/Lists, kategori tren | selected (tonal), unselected (outlined) | S19, S20 |
| List item | notifikasi, percakapan, akun, setting | unread, read, hover, swipe (mobile) | S17, S21, S22, S27, S31 |
| Notification row | icon leading dalam lingkaran tonal + teks + avatar pelaku | unread (surface), read, grup | S21 |
| DM bubble | masuk (surface-container-high), keluar (primary-container), grup (dengan nama), lampiran | sending, sent, failed, read | S23 |
| Chat composer | pill dengan attachment + send | kosong (send disabled), mengetik, upload | S23, S24 |
| Badge | titik, angka, angka 99+ | — | nav, tab |
| Bottom sheet / dialog | overflow aksi, konfirmasi, report | drag handle, full-height option | S34–S36 |
| Snackbar / toast | satu baris, dengan aksi (Undo, View) | default, action, error | global S37 |
| Text field | outlined (form auth) / filled (settings) | default, focus, error, disabled, helper text, counter | S03–S09, S16, S28–S30 |
| Skeleton loader | baris post, kartu profil | shimmer neutral | S10, S15, S14 |
| Empty state | ikon + 1 baris + CTA | — | list mana pun |
| Menu / dropdown | overflow post, akun (logout, switch) | — | S34, shell |

---

## Inferred data model

Ditebak dari layar + artikel help. Angka & field yang terlihat ditandai. `confidence`: high = ada di layar/help langsung, medium = disimpulkan, guess = tebakan.

```
User            id, username (unik, handle), display_name, bio (≤160 tebakan-aman), avatar_url, cover_url,
                location, website, birth_date, joined_at, is_protected (bool), is_suspended (bool),
                email (unik), phone (unik), password_hash, email_verified_at, last_active_at
                evidence: S01, S02, S03–S07, S15, S16, help "create-x-account", "follow-requests"
                confidence: high

Session         id, user_id, token_hash, device, user_agent, ip_prefix, created_at, expires_at, last_seen_at
                evidence: login flow, redirect_after_login, help "manage single sign on"
                confidence: high

Follow          follower_id, followee_id, state (accepted | pending), created_at, accepted_at
                evidence: S15, S17, S18 (follower requests), help "how-to-follow-someone-on-x", "follow-requests"
                confidence: high
                → pending hanya mungkin jika followee.is_protected

Post            id, author_id, body (≤280; thread dipecah per post), created_at, updated_at,
                conversation_id (root post id), in_reply_to_post_id, in_reply_to_user_id,
                quoted_post_id (nullable), repost_of_post_id (nullable → repost murni tanpa body),
                is_pinned (bool), edited_at, edit_count, deleted_at, reply_scope (anyone | following | mentioned)
                evidence: help "how-to-post", "create-a-thread", "mentions-and-replies", "how-to-repost",
                          "edit-post" (1 jam, 5 edit), "undo-post" (5/10/20/30/60 dtk), S14, S15
                confidence: high

PostMedia       id, post_id, kind (image | video | gif), url, thumb_url, width, height, duration_ms,
                alt_text, size_bytes, position (0–3), status (processing | ready | failed)
                evidence: help "posting-gifs-and-pictures" (≤4 item, campuran boleh), S11
                confidence: high

Poll            id, post_id, ends_at (5 menit – 7 hari), total_votes
PollOption      id, poll_id, label, position, vote_count
PollVote        poll_id, option_id, user_id, created_at   (rahasia: tidak ada tampilan publik siapa vote apa)
                evidence: help "x-polls"
                confidence: high

Like            user_id, post_id, created_at        (unique user+post)
                evidence: S15 count, help "liking-posts-and-moments", aria "103001 Likes. Like"
                confidence: high

Bookmark        user_id, post_id, created_at        (privat, hanya pemilik)
                evidence: help "bookmarks", S25
                confidence: high

FollowRequest   tidak perlu tabel sendiri → Follow.state = pending (Sudah tercakup). Alternatif: tabel
                terpisah kalau butuh riwayat penolakan. confidence: medium

Notification    id, recipient_id, type (like | reply | repost | quote | mention | follow | follow_request |
                poll_ended | system), actor_id, post_id, conversation_id, read_at, created_at
                evidence: S21, help "mentions-and-replies", "x-trending-faqs" mention muncul di notif
                confidence: high (daftar type: medium)

Conversation    id, dm_participants, last_message_at, request_state (inbox | request | hidden), is_group
DMParticipant   conversation_id, user_id, last_read_message_id, joined_at, is_admin
DirectMessage   id, conversation_id, sender_id, body, media_id, sent_at, read_at, deleted_at
                evidence: S22–S24, help "direct-messages" (request dari non-follower, read receipt off)
                confidence: medium

Block           blocker_id, blocked_id, created_at     (memutus follow dua arah, menutup DM & interaksi)
Mute            muter_id, muted_id, created_at, mute_until, notifications (bool)
                evidence: help "blocking-and-unblocking-accounts", "x-mute"
                confidence: high

List            id, owner_id, name, description, is_private, created_at
ListMember      list_id, user_id, created_at
                evidence: help "x-lists", S26
                confidence: medium

SavedSearch     user_id, query, created_at
                evidence: help "saving-searches", S32
                confidence: high

Draft           id, user_id, body, media_ids, reply_to, created_at, updated_at
                evidence: help "create-a-thread" (draft thread bertanda jumlah post), S13
                confidence: medium

Report          id, reporter_id, target_type (post | user | dm), target_id, reason, note, created_at, status
                evidence: S35, help "report-content"
                confidence: medium

Hashtag/PostTag post_id, tag (normalized lowercase); Mention post_id, user_id
                evidence: help "how-to-use-hashtags", "mentions-and-replies"
                confidence: high

PostMetric      post_id, view_count, reply_count, repost_count, like_count, bookmark_count, quote_count
                evidence: aria-label "… replies, … reposts, … likes, … bookmarks, … views" di S14/S15
                confidence: high (denormalisasi untuk feed; sumber kebenaran tetap tabel aksi)
```

Relasi inti: `User 1—n Post`; `User n—n User` (Follow); `User n—n Post` (Like, Bookmark); `Post 1—n Post` (reply, thread via `conversation_id`); `Post 1—1 Post` (quote/repost via `quoted_post_id`/`repost_of_post_id`); `Post 1—n PostMedia`; `Post 1—1 Poll 1—n PollOption 1—n PollVote`; `Conversation 1—n DirectMessage`, `Conversation n—n User` (DMParticipant); `User n—n User` (Block, Mute); `List 1—n ListMember`.

Keputusan model penting untuk Peace:
- **Thread ≠ tabel**: thread = post berantai lewat `in_reply_to_post_id` + `conversation_id` yang sama (sesuai cara X menampilkan thread).
- **Repost murni vs quote**: repost tanpa body disimpan sebagai row `reposts` (user_id, post_id) supaya count mudah; quote = Post biasa dengan `quoted_post_id`.
- **Count**: simpan counter denormal di `post_metrics` supaya feed 1 query; update via transaksi yang sama dengan insert like/repost.

---

## Feature matrix

Lihat `features-twitter.csv` — 91 baris. Ringkasan: **must 38**, **should 24**, **could 18**, **skip 11**. Kolom `clone` semuanya `no` dan diisi selama build.

---

## Out of scope (tidak di-clone)

Ini keputusan produk, bukan kekurangan.

- **Ranking ML / "For you"** — algorithm X (Grok-based recommendation, heavy ranking, "may add content from outside your network"). Peace: timeline kronologis, dengan pilihan tab kedua yang hanya crisp: Following dan For you sederhana (gabungan akun yang di-follow + boost ringan dari sinyal ini: jumlah like/repost, bukan model).
- **Real-time fan-out skala besar** — X push ke puluhan juta follower. Peace: satu Postgres, timeline di-query per user (fan-out-on-read), cache 30–60 detik, polling/SSE.
- **Verification / badge berbayar, X Premium, subscription kreator** — mekanisme paywall & ikatan ke API X tidak relevan untuk produk baru; badge bisa ditambahkan nanti sebagai fitur admin/turunan.
- **Grok / AI companion** — di luar cakupan.
- **Konten berlisensi & media pihak ketiga** — video 3 jam, music, GIF library (butuh API/library berbayar seperti Giphy; untuk 1.0 cukup upload gambar sendiri).
- **Spaces (live audio), Live video streaming, Communities, Ads, X Pro/Media Studio** — di luar 1.0.
- **jaringan & data X** — user X, post X, API X (berbayar, dibatasi), scraping (melanggar ToS) — tidak diambil. Peace mulai dari koleksi kosong.
- **Logo, nama, aset, font, ikon X** — tidak dipakai (lihat Design direction di bawah).
- **Keamanan konten skala X** — Trust & Safety, Review binary, permissible reach. Peace cukup: report → antrean admin, block/mute.
- **DM E2E encryption, audio/video call** — tidak ada di 1.0.

---

## Design direction — Peace (Google Pixel / Material You)

Bukan turunan branding X. Nama **Peace**, tanpa logo X, tanpa biru X, tanpa font/ikon X. Semua di bawah memakai token Material 3 Expressive (M3E) yang kompatibel dengan Compose material3 / Material Web (`@material/web` + `@material/material-color-utilities`).

### 1. Identitas
- **Nama:** `peace.` (lowercase, selalu dengan titik) di lockup wordmark; di UI nama biasa "Peace".
- **App icon:** adaptive icon 108dp, safe zone 66dp; latar = `primary-container` light / `primary` dark; foreground = monogram **p** geometris (satu batang vertikal + satu lingkaran penuh) di Google Sans Flex Medium, optical size 56. Tidak ada burung, tidak ada simbol yang mirip mastodon/twitter/x.
- **Tone:** tenang, hangat, cepat. Copy singkat, kata kerja aktif ("Post", "Reply", "Follow"), tidak ada bahaya, tidak ada label "verified".
- **Bahasa:** UI default mengikuti `navigator.language`; semua copy punya versi ID dan EN.

### 2. Warna — dynamic color dengan seed
Seed default: **`#3C6E63` (jade)**. Di Android Pakai `DynamicColors.applyToActivitiesIfAvailable()` (wallpaper → skema). Di web, skema diturunkan dari seed dengan `themeFromSourceColor` (material-color-utilities), dan user bisa pilih 5 seed: jade (default), clay `#8C5A46`, amber `#8A6A2F`, plum `#7A4A66`, slate `#4A5A6E`. Tema ikut `prefers-color-scheme` + pilihan manual (Light / Dark / System). Material You = tonal, jadi semua permukaan berwarna (tidak ada putih mati `#fff` di dark).

**Light scheme (seed jade):**

| role | hex | role | hex |
| --- | --- | --- | --- |
| primary | `#146B5C` | on-primary | `#FFFFFF` |
| primary-container | `#A3F2DF` | on-primary-container | `#00201A` |
| secondary | `#4B635C` | on-secondary | `#FFFFFF` |
| secondary-container | `#CDE8DF` | on-secondary-container | `#07201A` |
| tertiary | `#456179` | on-tertiary | `#FFFFFF` |
| tertiary-container | `#CBE6FF` | on-tertiary-container | `#001E31` |
| error | `#BA1A1A` | on-error | `#FFFFFF` |
| error-container | `#FFDAD6` | on-error-container | `#410002` |
| surface | `#F5FAF7` | on-surface | `#171D1B` |
| surface-variant | `#DAE5E0` | on-surface-variant | `#3F4945` |
| outline | `#6F7975` | outline-variant | `#BEC9C4` |
| surface-container-lowest | `#FFFFFF` | surface-container-low | `#EFF5F1` |
| surface-container | `#E9EFEB` | surface-container-high | `#E4EAE6` |
| surface-container-highest | `#DEE4E0` | inverse-surface | `#2C3230` |
| inverse-on-surface | `#ECF2EE` | inverse-primary | `#87D6C4` |
| scrim | `#000000` | — | — |

**Dark scheme:**

| role | hex | role | hex |
| --- | --- | --- | --- |
| primary | `#87D6C4` | on-primary | `#00382F` |
| primary-container | `#005045` | on-primary-container | `#A3F2DF` |
| secondary | `#B1CCC3` | on-secondary | `#1D352F` |
| secondary-container | `#334B45` | on-secondary-container | `#CDE8DF` |
| tertiary | `#ADC9E6` | on-tertiary | `#153249` |
| tertiary-container | `#2D4961` | on-tertiary-container | `#CBE6FF` |
| error | `#FFB4AB` | on-error | `#690005` |
| error-container | `#93000A` | on-error-container | `#FFDAD6` |
| surface | `#0F1513` | on-surface | `#DEE4E0` |
| surface-variant | `#3F4945` | on-surface-variant | `#BEC9C4` |
| outline | `#88938E` | outline-variant | `#3F4945` |
| surface-container-lowest | `#0A0F0E` | surface-container-low | `#171D1B` |
| surface-container | `#1B211F` | surface-container-high | `#252B29` |
| surface-container-highest | `#303634` | inverse-surface | `#DEE4E0` |
| inverse-on-surface | `#2C3230` | inverse-primary | `#146B5C` |
| scrim | `#000000` | — | — |

Kontras sudah dicek: `on-surface` di `surface` 16.2:1, `on-surface-variant` 8.8:1, `on-primary` di `primary` 6.4:1 (light), `primary` di `surface` 6.1:1, `on-primary-container` di `primary-container` 13.4:1. `outline` hanya untuk garis/ikon dekoratif (4.3:1, bukan untuk teks isi). Di dark: `on-surface` 14.3:1, `primary` 10.9:1.

**Warna semantik aksi** (di luar role M3, ikuti scheme supaya tidak tabrakan):
- Like aktif: `#B3265C` (light) / `#FFB1C8` (dark) — plum-rose, bukan merah error.
- Repost aktif: `primary`.
- Bookmark aktif: `tertiary`.
- Reply / share: `on-surface-variant`.
- View count: `on-surface-variant` (labelMedium).
- Unread indicator: `primary` titik 8dp, badge angka = `error` container dengan `on-error-container`.
- Repost wrapper "X reposted": `on-surface-variant` + ikon repost 16dp.

### 3. Tipografi
Keluarga: **Google Sans Flex** (OFL 1.1, open sejak Nov 2025) untuk display/headline/title/label; **Roboto Flex** (OFL) untuk body/long text. Fallback: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. Di web self-host woff2 (subset latin + latin-ext, variable font, `font-display: swap`), tanpa Google Fonts CDN supaya tidak ada request pihak ketiga & privasi tetap bersih. Di Android: Google Sans Flex untuk judul, Roboto untuk isi.

Skala (sp/px, line-height, letter-spacing):

| token | size / line | tracking | pakai |
| --- | --- | --- | --- |
| displaySmall | 36 / 44 | 0 | angka besar stat profil (khusus desktop) |
| headlineMedium | 28 / 36 | 0 | judul profil, judul empty state besar |
| headlineSmall | 24 / 32 | 0 | judul halaman (Search, Notifications) |
| titleLarge | 22 / 28 | 0 | nama di header profil, app bar besar |
| titleMedium | 16 / 24 | +0.15 | nama penulis post, nama di list |
| titleSmall | 14 / 20 | +0.1 | nama di quote card, header grup DM |
| bodyLarge | 16 / 24 | +0.5 | **isi post**, isi DM |
| bodyMedium | 14 / 20 | +0.25 | bio, balasan di feed, isi list |
| bodySmall | 12 / 16 | +0.4 | timestamp, "Replying to", metadata |
| labelLarge | 14 / 20 | +0.1 | tombol, FAB extended, chip |
| labelMedium | 12 / 16 | +0.5 | counter aksi, badge, tab |
| labelSmall | 11 / 16 | +0.5 | label kecil (durasi video, "edited") |

Aturan: isi post **bodyLarge** (16px), maksimal 3 baris sebelum "Show more" (di feed) — di detail tampil penuh. Nama penulis `titleMedium` + weight 600, handle `bodySmall` warna `on-surface-variant`. Jangan pakai font weight 700 for everything: Google Sans Flex pakai weight 400/500/600 (variable `wght`), `opsz` 14–24, `GRAD` 0.

### 4. Shape & elevation
Shape scale M3: **xs 4 · sm 8 · md 12 · lg 16 · xl 28 · full (pill)**.

| elemen | shape | elevation |
| --- | --- | --- |
| post card di feed | **24dp** (xl-ish) | level 0, tonal `surface-container-low` |
| kartu profil / panel | 28dp | 0 |
| tombol | full pill (40dp tinggi, padding 24) | 0 |
| FAB composer | 16dp (regular 56×56), extended 56 tinggi | level 3 |
| dialog / bottom sheet | 28dp atas (bottom sheet), 28dp (dialog) | level 3 |
| chip filter | 8dp | 0 (outlined), selected = tonal `secondary-container` |
| search bar | full pill 28 | 0 (filled `surface-container-high`) |
| text field | outlined 12dp | — |
| avatar | circle | — |
| media di post | 16dp | 0 |
| snackbar | 12dp | level 3 |

Elevasi M3 = **tonal elevation**, bukan shadow tebal: tiap level pakai `surface-container-*` (0 → surface, 1 → container-low, 2 → container, 3 → container-high, 4 → container-highest, 5 → + shadow 15%). Shadow hanya untuk FAB (level 3) dan dialog; sisanya tonal.

### 5. Spacing & layout
Grid 8dp (sub-grid 4dp): `space-1 4 · space-2 8 · space-3 12 · space-4 16 · space-5 20 · space-6 24 · space-8 32 · space-10 40 · space-12 48`. Padding kartu 16, gutter antar kartu 12, jarak avatar→teks 12, action row 8. Target sentuh minimum **48×48dp** (icon visual 24dp, tap area dipadding). Icon set: **Material Symbols Rounded** (filled untuk state aktif, outlined untuk inactive), optical 24, weight 400.

Layout responsif:
- **< 600dp (compact, ponsel):** 1 kolom, bottom navigation 80dp (4 destinasi: Home, Explore, Notifications, Messages) + FAB composer 56dp (kanan bawah, `bottom: 96dp`, `end: 16dp`). Post card full-bleed dengan margin 8/12 → sudut 24 tetap. Top app bar small 64.
- **600–840dp (medium, tablet):** navigation rail 80dp collapsed, feed max 640dp centered, panel tepat (detail post) jadi two-pane 360/600.
- **≥ 1024dp (expanded, desktop):** rail **256dp** expanded dengan label, kolom tengah **600dp** (bukan 720; panjang baris nyaman 60–75 karakter), panel kanan **350dp** (What's happening + Who to follow, sticky), total max 1440dp, gap 24. Di desktop, composer = **dialog** 600dp (bukan full screen), reply = inline sheet di detail post.
- Safe area: `env(safe-area-inset-*)`, tinggi bottom nav 80 + inset.

### 6. Komponen utama — spek untuk replica-design

**A. Feed (S10)**
- Sticky top: title "Home" (headlineSmall) + segmented control 2 segmen **For you / Following** (M3 segmented button: tinggi 32, radius full, selected = `secondary-container`), di mobile diganti tab bawah app bar.
- Pill "N post baru" (`primary-container`, `on-primary-container`, full pill, 36dp, lebar mengikuti isi, muncul di tengah atas saat ada post baru; tap → prepend + scroll ke atas; hilang otomatis 4 detik).
- Post card: `surface-container-low`, radius 24, padding 16, gutter 12. Layout: baris (avatar 40 → kolom: baris meta [nama titleMedium 600 + handle bodySmall + "· 2h"] + isi bodyLarge + media + action row). Wrapper repost: ikon 16 + teks labelMedium `on-surface-variant` 8dp di atas baris.
- Action row: 5 aksi sebaris (reply, repost, like, bookmark, share), ikon 20 untuk kompak → 24 di desktop, count labelMedium, spacing justify antarkolom; state aktif: ikon filled + warna semantik + animasi scale 1→1.2→1 (spring fast spatial).
- Skeleton: 3 kartu shimmer.
- Pull-to-refresh mobile: indikator M3 `primary` (bukan spinner generik).

**B. Composer (S11/S12)**
- Mobile: full-screen sheet (M3 full-screen dialog), top bar: Close (kiri), tombol teks "Drafts" (kanan? di X ada), tombol utama **Post** di kanan atas sebagai filled pill 40dp (disabled sampai ada isi & tidak over).
- Desktop: dialog 600dp, radius 28, isi: avatar 40 + textarea auto-grow (`bodyLarge`), lalu toolbar bawah: ikon media, GIF, poll, emoji, lokasi, audience chip (icon globe), lalu kanan: char counter ring 24dp + Post.
- Char counter ring: `CircularProgressIndicator` 20dp, track `outline-variant`, progress `primary`; ≤ 20 sisa → warna `tertiary`; >280 → progress merah `error`, angka sisa minus, tombol Post disabled, teks kelebihan di-highlight `error-container`.
- Media grid: 2×2 untuk 4 gambar, tile 1:1 (1 gambar: 16:9 max, radius 16), tombol hapus (ikon ×) pojok kanan atas, chip "ALT" kalau alt text belum diisi (aksesibilitas: alt opsional tapi di-nudge).
- Thread: divider dashed vertical antar kartu, tombol bulat "+" 32dp di bawah kartu (muncul saat ada isi), di ujung baris tombol "Add another post". Tiap kartu punya ikon hapus; "Post all" menggantikan "Post".
- Simpan otomatis draft saat tutup kalau ada isi; snackbar "Draft disimpan".
- Paste link: auto-preview kartu link (OG title/description/image) — should, buat versi 1.0 cukup.

**C. Profil (S15)**
- Header: cover 3:1, radius bawah 28, tinggi 160 (mobile) / 200 (desktop); avatar 96 (mobile) / 132 (desktop) overlap -48, border 4dp `surface`. Tombol ikon (Share, More ⋯) di pojok kanan atas sebagai tonal icon button.
- Identitas: nama `titleLarge` 600, handle `bodyMedium on-surface-variant`; bio `bodyMedium`; baris meta (ikon 16 + bodySmall): join date, lokasi, link (warna `primary`).
- Statistik: Following / Followers sebagai **2 tombol teks** yang membuka list, bukan angka monopoli; angka `titleMedium`, label `bodySmall`.
- Tombol aksi: satu baris pill: "Edit profile" (outlined, kalau sendiri) / "Follow" (filled, `primary`); state "Following" (outlined + tonal `secondary-container`), "Follow back", "Pending" (disabled-look + ikon jam). Tombol ikon "More" dan "Mention".
- Tabs: **M3 primary tabs** (underline `primary` 3dp, radius), label Posts / Replies / Reposts / Media / Likes — scroll horizontal di mobile; di desktop maksimal 5 tab.
- Timeline profil: kartu sama dengan feed; media grid 3 kolom radius 12, gap 4.
- Empty state per tab: ikon 48 outline + headline kecil + satu baris.

**D. DM (S22–S24)**
- Inbox: app bar "Messages" + tombol ikon new message (kanan), search dalam inbox, list item 72dp: avatar 48, nama `titleMedium`, snippet `bodySmall on-surface-variant` 1 baris ellipsis, waktu kanan `labelSmall`, titik unread 8dp `primary` di kanan; yang belum dibaca = `surface-container` penuh. Tab "Requests" satu baris di atas list.
- Percakapan: top bar dengan back, avatar 32, nama + "3 participants" di grup, ikon info. Bubble: masuk = `surface-container-high` `on-surface`, keluar = `primary-container` `on-primary-container`; radius 20 dengan sudut kecil (4dp) di sisi bawah-perluar; padding 12×16; max-width 78%. Pengirim lain di grup: avatar 24 + nama `titleSmall` di atas bubble. Divider tanggal: chip pill `labelSmall` di tengah. Pengelompokan: bubble beruntun dari orang sama digabung dengan jarak 2dp (bukan 12), satu timestamp di ujung rangkaian.
- Composer: pill `surface-container-high` 56dp dengan ikon attachment di kiri, placeholder "Message", send button 40dp filled (`primary`) yang disabled sampai ada teks. Saat mengetik di mobile, pill naik di atas keyboard (visualViewport).
- Status kirim: ikon kecil di bawah bubble (jam / centang satu / centang dua untuk read — bisa dimatikan di setting).
- Requests: layar terpisah dengan tombol "Accept" (filled) dan "Delete" (text).

**E. Notifikasi (S21)**
- Tab All / Mentions (segmented/chip di bawah app bar).
- Row 72dp: lingkaran tonal 40dp berisi ikon aksi (heart = `error-container`? pilih: like = rose container `#FFD9E2`/on `#3E0021` — tetap di luar error; repost = `primary-container`; follow = `secondary-container`; reply/mention = `tertiary-container`) + teks ("**Budi** liked your post" `bodyMedium`, nama 600) + snippet post 2 baris `bodySmall on-surface-variant` + avatar 32 di kanan; titik unread 8dp di kiri atas avatar; unread row background `surface-container`.
- Header grup: "3 people liked your post" dengan stack avatar (3 maks).

**F. Search & Explore (S19/S20)**
- Search bar M3: pill full 56dp, `surface-container-high`, ikon search kiri, avatar 32 di kanan (sebagai jalur ke akun), auto-focus + keyboard muncul; saran: recent (dengan ikon history + tombol clear), saved searches, tren.
- Tab hasil: Top / Latest / People / Media (+ Lists kalau ada) sebagai **filter chips** yang scroll horizontal, selected tonal.
- Explore: search bar di atas (tidak sticky saat scroll? sticky 56 + blur tonal), "What's happening" list tren bernomor? Tanpa nomor: kategori labelSmall (`Trending · Indonesia`), nama tren titleMedium, "12,4K posts" bodySmall. Blok "Who to follow" 3 kartu ringkas.

**G. Navigasi**
- Item rail: ikon 24 + label labelMedium, tinggi 56, pill tonal `secondary-container` untuk aktif, badge di ikon. 6 item: Home, Explore, Notifications, Messages, Bookmarks, Profile. Item bawah: tombol "Post" extended FAB atau tombol pengaturan.
- Bottom nav mobile: 4 item (Home, Explore, Notifications, Messages), indikator aktif pill 64×32 di belakang ikon (M3), label selalu tampil; badge notif.
- Transisi antar tab: cross-fade + shared axis horizontal 300ms; buka detail post: shared axis Z (container transform untuk media → post detail).

### 7. Motion (M3 Expressive)
Pakai spring motion physics, bukan easing kurva manual, untuk gerakan komponen:
- **Spatial** (posisi, ukuran, drag): stiffness 1400 (fast) / 700 (default) / 300 (slow), damping 0.9. Versi expressive (lebih bouncy): damping 0.6 dengan stiffness lebih rendah (mulai 800).
- **Effects** (warna, opacity, radius): stiffness 3800 / 1600 / 800, damping 1.0 (tanpa overshoot).
- Di web: implementasi via `linear()` easing hasil sampling spring, atau CSS `cubic-bezier` M3 lama untuk fallback (`emphasized: 0.2, 0, 0, 1`; `emphasized-decelerate: 0.05, 0.7, 0.1, 1`; `emphasized-accelerate: 0.3, 0, 0.8, 0.15`). Durasi legacy token: short 50–200, medium 250–400, long 450–600, extra-long 700–1000 ms.
- Dipakai di: like button (scale 1 → 1.2 → 1 fast spatial), tab indicator, FAB→composer (container transform 400ms), bottom sheet slide, swipe-to-refresh, snackbar enter, badge pop, list item ripple (state layer 12% hover / 8% focus).

### 8. Aksesibilitas & kualitas
- Semua pasangan teks ≥ 4.5:1 (sudah dicek di tabel warna), target sentuh ≥ 48dp, focus ring 3dp `primary` offset 2dp, `prefers-reduced-motion` → ganti spring jadi fade 150ms, alt text untuk media, label role untuk aksi (contoh: aria "Like, 103 likes" → untuk Peace "Suka, 12 suka, aktif").
- Dark mode harus jadi state default yang diuji setara — bukan afterthought (Material You).
- Font variable + subset latin; ukur CLS < 0.05 untuk daftar feed (tinggi kartu terprediksi + skeleton).

---

## Size

**Layar 38** (web, termasuk shell mobile 1) · **Flow 17** · **Entitas model 20+** (User, Session, Follow, Post, PostMedia, Poll/Option/Vote, Like, Bookmark, Notification, Conversation, DMParticipant, DirectMessage, Block, Mute, List/ListMember, SavedSearch, Draft, Report, Hashtag/Mention, PostMetric).

**Yang paling berat (dan yang patut dikunci di arsitektur sejak awal):**
1. **Timeline + konsistensi counter** — feed gabungan post + repost + quote + balasan (exclude reply-to-other yang bukan follower), cursor pagination stabil saat ada insert baru, dan counter like/repost/reply/bookmark yang akurat di bawah concurrency (denormalisasi + transaksi, bukan `COUNT(*)` per kartu).
2. **DM real-time + privacy model** — inbox/request/block rules, read receipt, unread count, pengiriman idempoten, dan update realtime (SSE/WebSocket) dengan reconnect; plus aturan siapa boleh DM siapa yang berlapis (follow, protected, block, setting).
3. **Media pipeline** — upload langsung, batas ukuran & tipe, resize/EXIF strip, transcode video, alt text, CDN, dan handling video processing state — ini yang biasanya bikin timeline lambat dan storage bocor kalau tidak dirancang.

Berikutnya: **search** (Postgres FTS dulu, tanpa Elasticsearch sampai perlu), **notifikasi** (fan-out ringan ke follower + dedupe/grouping), **moderasi & rate limit** (spam, report, mute/block efek ke semua query).

**Size: L** (satu quarter untuk 1.0 penuh dengan 2–3 orang; prototype core loop bisa 2–3 minggu).

**Urutan build yang disarankan:** auth → profil → post + feed Following (kronologis) → like/reply/repost → follow + notif → search → DM → settings/privacy → polish M3 (dynamic color, motion).

---

## Next step

`/replica-architect` — kunci stack, skema SQL (tabel di atas + index), dan daftar route per flow; lanjut `/replica-design` untuk token & komponen dari bagian Design direction ini; lalu `/replica-build`.
