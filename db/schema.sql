-- Peace — skema Postgres 16 (clone X/Twitter, produk sendiri)
-- Sumber kebenaran: file ini. Migrasi Drizzle di-generate dari sini, jangan diedit dua arah.
-- Konvensi: id uuid (gen_random_uuid), waktu timestamptz UTC, enum = text + CHECK.
-- Semua akses klien lewat Route Handler server (service role). RLS aktif di semua tabel;
-- hanya notifications + conversation_participants yang punya policy (untuk Supabase Realtime).
begin;

create extension if not exists citext;
create extension if not exists pg_trgm;

-- ═══════════════════════════════════════════════════════════════════
-- 1. IDENTITAS & RELASI
-- ═══════════════════════════════════════════════════════════════════

create table public.profiles (
  id uuid primary key,                          -- = auth.users.id (Supabase Auth); FK ditambah di bawah bila auth.users ada
  username citext not null,
  display_name text not null check (char_length(display_name) between 1 and 50),
  bio text not null default '' check (char_length(bio) <= 160),
  location text check (char_length(location) <= 30),
  website text check (char_length(website) <= 100),
  birth_date date check (birth_date between date '1900-01-01' and date '2100-01-01'),
  avatar_asset_id uuid,
  cover_asset_id uuid,
  is_protected boolean not null default false,
  is_suspended boolean not null default false,
  deactivated_at timestamptz,
  role text not null default 'user' check (role in ('user','moderator','admin')),
  -- setelan
  dm_policy text not null default 'everyone' check (dm_policy in ('everyone','followers','none')),
  discoverable_by_email boolean not null default true,
  send_read_receipts boolean not null default true,
  theme text not null default 'system' check (theme in ('system','light','dark')),
  seed_color text not null default 'jade' check (seed_color in ('jade','clay','amber','plum','slate')),
  locale text not null default 'en' check (locale in ('en','id')),
  text_scale smallint not null default 100 check (text_scale between 85 and 150),
  -- counter denormal (sumber kebenaran tetap tabel aksi; di-reconcile cron malam)
  follower_count integer not null default 0 check (follower_count >= 0),
  following_count integer not null default 0 check (following_count >= 0),
  post_count integer not null default 0 check (post_count >= 0),
  onboarded_at timestamptz,
  last_active_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[A-Za-z0-9_]{3,15}$')
);
create unique index profiles_username_key on public.profiles (lower(username::text));
create index profiles_username_trgm_idx on public.profiles using gin ((username::text) gin_trgm_ops);
create index profiles_display_name_trgm_idx on public.profiles using gin (display_name gin_trgm_ops);

create table public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  followee_id uuid not null references public.profiles(id) on delete cascade,
  state text not null default 'accepted' check (state in ('accepted','pending')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (follower_id, followee_id),
  constraint follows_not_self check (follower_id <> followee_id),
  constraint follows_accepted_consistent check ((state = 'accepted') = (accepted_at is not null))
);
create index follows_followee_idx on public.follows (followee_id, state, created_at desc, follower_id);
create index follows_follower_idx on public.follows (follower_id, state, created_at desc, followee_id);

create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id, blocker_id);
create index blocks_blocker_idx on public.blocks (blocker_id, created_at desc);

create table public.mutes (
  muter_id uuid not null references public.profiles(id) on delete cascade,
  muted_id uuid not null references public.profiles(id) on delete cascade,
  mute_notifications boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (muter_id, muted_id),
  constraint mutes_not_self check (muter_id <> muted_id)
);
create index mutes_muted_idx on public.mutes (muted_id, muter_id);
create index mutes_muter_idx on public.mutes (muter_id, created_at desc);

-- ═══════════════════════════════════════════════════════════════════
-- 2. MEDIA (asset di-upload dulu, di-attach kemudian)
-- ═══════════════════════════════════════════════════════════════════

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('image','video')),
  provider text not null check (provider in ('r2','stream')),
  status text not null default 'uploading' check (status in ('uploading','processing','ready','failed')),
  storage_key text,                       -- R2: prefix objek milik owner
  stream_uid text,                        -- Cloudflare Stream: uid video
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  width integer check (width > 0),
  height integer check (height > 0),
  duration_ms integer check (duration_ms >= 0),
  thumb_key text,
  blur_hash text,
  variants jsonb not null default '{}'::jsonb,   -- {"thumb":key,"feed":key,"orig":key}
  failure_reason text,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  deleted_at timestamptz,
  constraint media_kind_provider check ((kind = 'image' and provider = 'r2') or (kind = 'video' and provider = 'stream')),
  constraint media_image_mime_size check (
    kind <> 'image' or (mime_type in ('image/jpeg','image/png','image/webp') and size_bytes <= 20971520)
  ),
  constraint media_video_mime_size check (
    kind <> 'video' or (mime_type in ('video/mp4','video/quicktime','video/webm') and size_bytes <= 104857600)
  )
);
create index media_assets_owner_idx on public.media_assets (owner_id, created_at desc);
create unique index media_assets_stream_uid_idx on public.media_assets (stream_uid) where stream_uid is not null;
create index media_assets_orphan_idx on public.media_assets (created_at) where deleted_at is null and status in ('uploading','ready');

-- ═══════════════════════════════════════════════════════════════════
-- 3. POST, THREAD, POLL, INTERAKSI
-- ═══════════════════════════════════════════════════════════════════

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 280),
  conversation_id uuid references public.posts(id) on delete set null,   -- root thread (diisi trigger)
  in_reply_to_post_id uuid references public.posts(id) on delete set null,
  quoted_post_id uuid references public.posts(id) on delete set null,
  reply_scope text not null default 'anyone' check (reply_scope in ('anyone','following','mentioned')),
  is_pinned boolean not null default false,
  edit_count smallint not null default 0 check (edit_count between 0 and 5),
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  search tsvector generated always as (to_tsvector('simple', coalesce(body, ''))) stored,
  constraint posts_reply_not_self check (in_reply_to_post_id is distinct from id),
  constraint posts_quote_not_self check (quoted_post_id is distinct from id),
  constraint posts_edit_consistent check ((edit_count = 0 and edited_at is null) or (edit_count > 0 and edited_at is not null)),
  constraint posts_pinned_live check (not is_pinned or deleted_at is null)
);
create index posts_author_idx on public.posts (author_id, created_at desc, id desc);
create index posts_conversation_idx on public.posts (conversation_id, created_at asc, id asc);
create index posts_reply_idx on public.posts (in_reply_to_post_id, created_at desc, id desc) where in_reply_to_post_id is not null;
create index posts_quoted_idx on public.posts (quoted_post_id, created_at desc) where quoted_post_id is not null;
create index posts_feed_idx on public.posts (created_at desc, id desc) where deleted_at is null;
create index posts_search_idx on public.posts using gin (search);
create unique index posts_pinned_idx on public.posts (author_id) where is_pinned;   -- maksimal satu post di-pin per profil

create table public.post_metrics (
  post_id uuid primary key references public.posts(id) on delete cascade,
  reply_count integer not null default 0 check (reply_count >= 0),
  repost_count integer not null default 0 check (repost_count >= 0),
  quote_count integer not null default 0 check (quote_count >= 0),
  like_count integer not null default 0 check (like_count >= 0),
  bookmark_count integer not null default 0 check (bookmark_count >= 0),
  view_count bigint not null default 0 check (view_count >= 0),
  reconciled_at timestamptz
);

create table public.post_edits (
  id bigserial primary key,
  post_id uuid not null references public.posts(id) on delete cascade,
  editor_id uuid references public.profiles(id) on delete set null,
  previous_body text not null,
  created_at timestamptz not null default now()
);
create index post_edits_post_idx on public.post_edits (post_id, created_at);

create table public.post_media (
  post_id uuid not null references public.posts(id) on delete cascade,
  asset_id uuid not null references public.media_assets(id) on delete restrict,
  position smallint not null check (position between 0 and 3),
  alt_text text check (char_length(alt_text) <= 1000),
  primary key (post_id, asset_id),
  constraint post_media_position_unique unique (post_id, position),
  constraint post_media_asset_unique unique (asset_id)     -- satu asset cuma boleh nempel di satu post
);
create index post_media_post_idx on public.post_media (post_id, position);

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null unique references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  ends_at timestamptz not null,
  total_votes integer not null default 0 check (total_votes >= 0),
  constraint polls_window check (ends_at >= created_at + interval '5 minutes' and ends_at <= created_at + interval '7 days')
);

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 25),
  position smallint not null check (position between 0 and 3),
  vote_count integer not null default 0 check (vote_count >= 0),
  constraint poll_options_position_unique unique (poll_id, position),
  constraint poll_options_id_poll_unique unique (id, poll_id)
);

create table public.poll_votes (
  poll_id uuid not null references public.polls(id) on delete cascade,
  option_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id),                          -- satu suara per poll per user
  constraint poll_votes_option_fk foreign key (option_id, poll_id) references public.poll_options(id, poll_id) on delete cascade
);
create index poll_votes_option_idx on public.poll_votes (option_id);
create index poll_votes_user_idx on public.poll_votes (user_id, created_at desc);

create table public.likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index likes_post_idx on public.likes (post_id, created_at desc);
create index likes_user_idx on public.likes (user_id, created_at desc, post_id desc);

create table public.reposts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index reposts_post_idx on public.reposts (post_id, created_at desc);
create index reposts_user_idx on public.reposts (user_id, created_at desc, post_id desc);

create table public.bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index bookmarks_user_idx on public.bookmarks (user_id, created_at desc, post_id desc);
create index bookmarks_post_idx on public.bookmarks (post_id);

create table public.post_views (
  post_id uuid not null references public.posts(id) on delete cascade,
  viewer_key text not null check (char_length(viewer_key) between 8 and 80),  -- "u:<uuid>" atau "s:<session hash>"
  viewed_at timestamptz not null default now(),
  primary key (post_id, viewer_key)
);
create index post_views_viewed_at_idx on public.post_views (viewed_at);

create table public.post_tags (
  post_id uuid not null references public.posts(id) on delete cascade,
  tag citext not null check (tag ~ '^[A-Za-z0-9_]{1,50}$'),
  created_at timestamptz not null default now(),
  primary key (post_id, tag)
);
create index post_tags_trending_idx on public.post_tags (tag, created_at desc);

create table public.mentions (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index mentions_user_idx on public.mentions (user_id, created_at desc, post_id desc);

-- ═══════════════════════════════════════════════════════════════════
-- 4. NOTIFIKASI & DM
-- ═══════════════════════════════════════════════════════════════════

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete cascade,
  type text not null check (type in ('like','reply','repost','quote','mention','follow','follow_request','follow_accepted','poll_ended','system')),
  post_id uuid references public.posts(id) on delete cascade,
  group_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_not_self check (actor_id is null or actor_id <> recipient_id)
);
create index notifications_inbox_idx on public.notifications (recipient_id, created_at desc, id desc);
create index notifications_unread_idx on public.notifications (recipient_id, created_at desc) where read_at is null;
create index notifications_mentions_idx on public.notifications (recipient_id, created_at desc, id desc) where type in ('mention','reply','quote');
create index notifications_group_idx on public.notifications (recipient_id, group_key, created_at desc);
create index notifications_actor_idx on public.notifications (actor_id) where actor_id is not null;
create index notifications_post_idx on public.notifications (post_id) where post_id is not null;

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'direct' check (kind in ('direct','group')),
  dm_key text,                                     -- direct saja: dua uuid diurutkan, dipisah ':'
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  constraint conversations_direct_key check ((kind = 'direct') = (dm_key is not null))
);
create unique index conversations_dm_key_idx on public.conversations (dm_key) where dm_key is not null;

create table public.conversation_participants (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('member','admin')),
  request_state text not null default 'inbox' check (request_state in ('inbox','request','hidden')),
  unread_count integer not null default 0 check (unread_count >= 0),
  last_read_message_id uuid,
  last_message_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index cp_inbox_idx on public.conversation_participants (user_id, request_state, last_message_at desc nulls last, conversation_id);

create table public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 1000),
  media_asset_id uuid references public.media_assets(id) on delete set null,
  client_nonce uuid not null default gen_random_uuid(),    -- idempotensi kirim ulang
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  constraint dm_has_content check (char_length(body) > 0 or media_asset_id is not null),
  constraint dm_nonce_unique unique (sender_id, client_nonce)
);
create index dm_conversation_idx on public.direct_messages (conversation_id, created_at desc, id desc) where deleted_at is null;
create index dm_media_idx on public.direct_messages (media_asset_id) where media_asset_id is not null;

-- ═══════════════════════════════════════════════════════════════════
-- 5. FITUR PENDUKUNG
-- ═══════════════════════════════════════════════════════════════════

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 50),
  description text not null default '' check (char_length(description) <= 100),
  is_private boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index lists_owner_name_idx on public.lists (owner_id, lower(name));

create table public.list_members (
  list_id uuid not null references public.lists(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (list_id, user_id)
);
create index list_members_user_idx on public.list_members (user_id);

create table public.list_subscribers (
  list_id uuid not null references public.lists(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  subscribed_at timestamptz not null default now(),
  primary key (list_id, user_id)
);
create index list_subscribers_user_idx on public.list_subscribers (user_id);

create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  query text not null check (char_length(query) between 1 and 200),
  created_at timestamptz not null default now(),
  constraint saved_searches_unique unique (user_id, query)
);
create index saved_searches_user_idx on public.saved_searches (user_id, created_at desc);

create table public.drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 25),
  reply_to_post_id uuid references public.posts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index drafts_user_idx on public.drafts (user_id, updated_at desc);
create index drafts_reply_idx on public.drafts (reply_to_post_id) where reply_to_post_id is not null;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post','user','message')),
  target_id uuid not null,
  reason text not null check (reason in ('spam','harassment','hate','sexual','violence','self_harm','impersonation','misinformation','other')),
  note text check (char_length(note) <= 500),
  status text not null default 'open' check (status in ('open','reviewing','actioned','dismissed')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index reports_once_idx on public.reports (reporter_id, target_type, target_id);
create index reports_queue_idx on public.reports (status, created_at) where status in ('open','reviewing');
create index reports_target_idx on public.reports (target_type, target_id);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint push_subscriptions_endpoint_key unique (endpoint)
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table public.notification_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  push_enabled boolean not null default true,
  likes boolean not null default true,
  replies boolean not null default true,
  reposts boolean not null default true,
  quotes boolean not null default true,
  mentions boolean not null default true,
  follows boolean not null default true,
  dms boolean not null default true,
  email_digest boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.push_jobs (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('notification','dm')),
  ref_id uuid not null,
  attempts smallint not null default 0 check (attempts >= 0),
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index push_jobs_pending_idx on public.push_jobs (created_at) where sent_at is null;
create index push_jobs_user_idx on public.push_jobs (user_id);

create table public.profile_interests (
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic text not null check (topic in ('tech','news','sports','entertainment','music','art','gaming','food','travel','science','politics','business')),
  created_at timestamptz not null default now(),
  primary key (user_id, topic)
);

create table public.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 1 check (hits >= 1),
  primary key (bucket, window_start)
);

-- FK melingkar (ditambah setelah semua tabel ada)
alter table public.profiles
  add constraint profiles_avatar_fk foreign key (avatar_asset_id) references public.media_assets(id) on delete set null,
  add constraint profiles_cover_fk foreign key (cover_asset_id) references public.media_assets(id) on delete set null;
create index profiles_avatar_idx on public.profiles (avatar_asset_id) where avatar_asset_id is not null;
create index profiles_cover_idx on public.profiles (cover_asset_id) where cover_asset_id is not null;

-- Di Supabase, profiles.id = auth.users.id dan FK ini yang menjaga integritasnya.
-- Di Postgres polos (tanpa auth.users) blok ini no-op supaya file tetap runnable.
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'auth' and tablename = 'users') then
    if not exists (select 1 from pg_constraint where conname = 'profiles_id_auth_fk') then
      execute 'alter table public.profiles add constraint profiles_id_auth_fk foreign key (id) references auth.users(id) on delete cascade';
    end if;
  end if;
end $$;

-- ═══════════════════════════════════════════════════════════════════
-- 6. FUNGSI & TRIGGER (counter konsisten, notifikasi, unread DM)
-- ═══════════════════════════════════════════════════════════════════

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Identitas pemanggil untuk RLS + Realtime Supabase (JWT sub).
create or replace function public.current_user_id() returns uuid
language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

-- Satu-satunya pintu membuat notifikasi. Hormati self, mute, block.
create or replace function public.notify(
  p_recipient uuid, p_actor uuid, p_type text, p_post uuid, p_group text
) returns void language plpgsql as $$
begin
  if p_recipient is null or p_recipient = p_actor then
    return;
  end if;
  if exists (
    select 1 from public.mutes m
    where m.muter_id = p_recipient and m.muted_id = p_actor
      and m.mute_notifications and (m.expires_at is null or m.expires_at > now())
  ) then
    return;
  end if;
  if exists (
    select 1 from public.blocks b
    where b.blocker_id = p_recipient and b.blocked_id = p_actor
  ) then
    return;
  end if;
  insert into public.notifications (recipient_id, actor_id, type, post_id, group_key)
  values (p_recipient, p_actor, p_type, p_post, p_group);
end $$;

-- Enqueue web push; worker yang memutuskan kirim/tidak (cek setelan + subscription).
create or replace function public.notifications_enqueue_push() returns trigger
language plpgsql as $$
begin
  insert into public.push_jobs (user_id, kind, ref_id) values (new.recipient_id, 'notification', new.id);
  return new;
end $$;

create or replace function public.profiles_before_write() returns trigger
language plpgsql as $$
begin
  if new.birth_date is not null and new.birth_date > (current_date - interval '13 years')::date then
    raise exception 'age_below_minimum' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end $$;

create or replace function public.profiles_after_insert() returns trigger
language plpgsql as $$
begin
  insert into public.notification_settings (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;

-- ── follows: counter + notifikasi + request ─────────────────────────

create or replace function public.follows_normalize() returns trigger
language plpgsql as $$
begin
  if new.state = 'accepted' and new.accepted_at is null then
    new.accepted_at := now();
  elsif new.state = 'pending' then
    new.accepted_at := null;
  end if;
  return new;
end $$;

create or replace function public.follows_after_insert() returns trigger
language plpgsql as $$
begin
  if new.state = 'accepted' then
    update public.profiles set follower_count = follower_count + 1 where id = new.followee_id;
    update public.profiles set following_count = following_count + 1 where id = new.follower_id;
    perform public.notify(new.followee_id, new.follower_id, 'follow', null, 'follow:' || new.follower_id);
  else
    perform public.notify(new.followee_id, new.follower_id, 'follow_request', null, 'follow_request:' || new.follower_id);
  end if;
  return new;
end $$;

create or replace function public.follows_after_update() returns trigger
language plpgsql as $$
begin
  if old.state = 'pending' and new.state = 'accepted' then
    update public.profiles set follower_count = follower_count + 1 where id = new.followee_id;
    update public.profiles set following_count = following_count + 1 where id = new.follower_id;
    delete from public.notifications
      where recipient_id = new.followee_id and actor_id = new.follower_id and type = 'follow_request';
    perform public.notify(new.followee_id, new.follower_id, 'follow', null, 'follow:' || new.follower_id);
    perform public.notify(new.follower_id, new.followee_id, 'follow_accepted', null, 'follow_accepted:' || new.followee_id);
  end if;
  return new;
end $$;

create or replace function public.follows_after_delete() returns trigger
language plpgsql as $$
begin
  if old.state = 'accepted' then
    update public.profiles set follower_count = greatest(follower_count - 1, 0) where id = old.followee_id;
    update public.profiles set following_count = greatest(following_count - 1, 0) where id = old.follower_id;
    delete from public.notifications
      where recipient_id = old.followee_id and actor_id = old.follower_id and type in ('follow','follow_request');
  else
    delete from public.notifications
      where recipient_id = old.followee_id and actor_id = old.follower_id and type = 'follow_request';
  end if;
  return old;
end $$;

-- Block memutus semua follow dua arah (pending ikut hilang).
create or replace function public.blocks_after_insert() returns trigger
language plpgsql as $$
begin
  delete from public.follows
   where (follower_id = new.blocker_id and followee_id = new.blocked_id)
      or (follower_id = new.blocked_id and followee_id = new.blocker_id);
  delete from public.notifications
   where actor_id in (new.blocker_id, new.blocked_id)
     and recipient_id in (new.blocker_id, new.blocked_id)
     and type in ('follow','follow_request','follow_accepted');
  return new;
end $$;

-- ── like / repost / bookmark ────────────────────────────────────────

create or replace function public.likes_after_change() returns trigger
language plpgsql as $$
declare
  v_post uuid;
  v_author uuid;
begin
  if tg_op = 'INSERT' then
    v_post := new.post_id;
    update public.post_metrics set like_count = like_count + 1 where post_id = v_post;
    select author_id into v_author from public.posts where id = v_post;
    perform public.notify(v_author, new.user_id, 'like', v_post, 'like:' || v_post);
    return new;
  end if;
  v_post := old.post_id;
  update public.post_metrics set like_count = greatest(like_count - 1, 0) where post_id = v_post;
  delete from public.notifications where type = 'like' and actor_id = old.user_id and post_id = v_post;
  return old;
end $$;

create or replace function public.reposts_after_change() returns trigger
language plpgsql as $$
declare
  v_post uuid;
  v_author uuid;
begin
  if tg_op = 'INSERT' then
    v_post := new.post_id;
    update public.post_metrics set repost_count = repost_count + 1 where post_id = v_post;
    select author_id into v_author from public.posts where id = v_post;
    perform public.notify(v_author, new.user_id, 'repost', v_post, 'repost:' || v_post);
    return new;
  end if;
  v_post := old.post_id;
  update public.post_metrics set repost_count = greatest(repost_count - 1, 0) where post_id = v_post;
  delete from public.notifications where type = 'repost' and actor_id = old.user_id and post_id = v_post;
  return old;
end $$;

create or replace function public.bookmarks_after_change() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    update public.post_metrics set bookmark_count = bookmark_count + 1 where post_id = new.post_id;
    return new;
  end if;
  update public.post_metrics set bookmark_count = greatest(bookmark_count - 1, 0) where post_id = old.post_id;
  return old;
end $$;

-- ── posts: thread, counter, edit guard, soft delete ────────────────

create or replace function public.posts_before_insert() returns trigger
language plpgsql as $$
declare
  v_parent record;
begin
  if new.in_reply_to_post_id is not null then
    select id, author_id, conversation_id, reply_scope into v_parent
      from public.posts where id = new.in_reply_to_post_id;
    if not found then
      raise exception 'reply_parent_missing' using errcode = '23503';
    end if;
    new.conversation_id := coalesce(v_parent.conversation_id, v_parent.id);
    if v_parent.reply_scope = 'following' and new.author_id <> v_parent.author_id then
      if not exists (
        select 1 from public.follows f
        where f.follower_id = v_parent.author_id and f.followee_id = new.author_id and f.state = 'accepted'
      ) then
        raise exception 'reply_not_allowed' using errcode = '42501';
      end if;
    end if;
    if exists (
      select 1 from public.blocks b
      where (b.blocker_id = v_parent.author_id and b.blocked_id = new.author_id)
         or (b.blocker_id = new.author_id and b.blocked_id = v_parent.author_id)
    ) then
      raise exception 'reply_blocked' using errcode = '42501';
    end if;
  elsif new.conversation_id is null then
    new.conversation_id := new.id;
  end if;

  if new.quoted_post_id is not null and new.quoted_post_id = new.id then
    raise exception 'quote_self' using errcode = '23514';
  end if;
  return new;
end $$;

create or replace function public.posts_before_update() returns trigger
language plpgsql as $$
begin
  if new.id <> old.id or new.author_id <> old.author_id or new.created_at <> old.created_at then
    raise exception 'post_immutable_columns' using errcode = '23514';
  end if;
  if new.deleted_at is not null then
    new.is_pinned := false;
  end if;
  if new.body is distinct from old.body then
    if old.deleted_at is not null then
      raise exception 'post_deleted' using errcode = '23514';
    end if;
    if old.edit_count >= 5 then
      raise exception 'edit_limit_reached' using errcode = '23514';
    end if;
    if now() - old.created_at > interval '1 hour' then
      raise exception 'edit_window_closed' using errcode = '23514';
    end if;
    new.edit_count := old.edit_count + 1;
    new.edited_at := now();
    insert into public.post_edits (post_id, editor_id, previous_body)
    values (old.id, old.author_id, old.body);
  else
    new.edit_count := old.edit_count;
    new.edited_at := old.edited_at;
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.apply_post_counter_delta(
  p_post uuid, p_author uuid, p_parent uuid, p_quoted uuid, p_delta integer
) returns void language plpgsql as $$
begin
  update public.profiles set post_count = greatest(post_count + p_delta, 0) where id = p_author;
  if p_parent is not null then
    update public.post_metrics set reply_count = greatest(reply_count + p_delta, 0) where post_id = p_parent;
  end if;
  if p_quoted is not null then
    update public.post_metrics set quote_count = greatest(quote_count + p_delta, 0) where post_id = p_quoted;
  end if;
end $$;

create or replace function public.posts_after_insert() returns trigger
language plpgsql as $$
declare
  v_author uuid;
begin
  insert into public.post_metrics (post_id) values (new.id) on conflict (post_id) do nothing;
  update public.profiles set post_count = post_count + 1 where id = new.author_id;

  if new.in_reply_to_post_id is not null then
    update public.post_metrics set reply_count = reply_count + 1 where post_id = new.in_reply_to_post_id;
    select author_id into v_author from public.posts where id = new.in_reply_to_post_id;
    perform public.notify(v_author, new.author_id, 'reply', new.id, 'reply:' || new.id);
  end if;

  if new.quoted_post_id is not null then
    update public.post_metrics set quote_count = quote_count + 1 where post_id = new.quoted_post_id;
    select author_id into v_author from public.posts where id = new.quoted_post_id;
    perform public.notify(v_author, new.author_id, 'quote', new.id, 'quote:' || new.id);
  end if;
  return new;
end $$;

create or replace function public.posts_after_soft_delete() returns trigger
language plpgsql as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    perform public.apply_post_counter_delta(new.id, new.author_id, new.in_reply_to_post_id, new.quoted_post_id, -1);
    delete from public.notifications where post_id = new.id;
  elsif new.deleted_at is null and old.deleted_at is not null then
    perform public.apply_post_counter_delta(new.id, new.author_id, new.in_reply_to_post_id, new.quoted_post_id, 1);
  end if;
  return new;
end $$;

create or replace function public.posts_after_delete() returns trigger
language plpgsql as $$
begin
  if old.deleted_at is null then
    perform public.apply_post_counter_delta(old.id, old.author_id, old.in_reply_to_post_id, old.quoted_post_id, -1);
  end if;
  return old;
end $$;

-- ── poll ────────────────────────────────────────────────────────────

create or replace function public.poll_votes_before_insert() returns trigger
language plpgsql as $$
declare
  v_ends timestamptz;
begin
  select ends_at into v_ends from public.polls where id = new.poll_id;
  if v_ends is null then
    raise exception 'poll_missing' using errcode = '23503';
  end if;
  if v_ends <= now() then
    raise exception 'poll_closed' using errcode = '23514';
  end if;
  return new;
end $$;

create or replace function public.poll_votes_after_insert() returns trigger
language plpgsql as $$
begin
  update public.polls set total_votes = total_votes + 1 where id = new.poll_id;
  update public.poll_options set vote_count = vote_count + 1 where id = new.option_id;
  return new;
end $$;

create or replace function public.poll_votes_after_delete() returns trigger
language plpgsql as $$
begin
  update public.polls set total_votes = greatest(total_votes - 1, 0) where id = old.poll_id;
  update public.poll_options set vote_count = greatest(vote_count - 1, 0) where id = old.option_id;
  return old;
end $$;

create or replace function public.post_views_after_insert() returns trigger
language plpgsql as $$
begin
  update public.post_metrics set view_count = view_count + 1 where post_id = new.post_id;
  return new;
end $$;

-- ── DM: unread konsisten + urutan inbox ────────────────────────────

create or replace function public.recompute_unread(p_conversation uuid, p_user uuid) returns integer
language sql stable as $$
  select count(*)::int
  from public.direct_messages m
  join public.conversation_participants cp
    on cp.conversation_id = m.conversation_id and cp.user_id = p_user
  left join public.direct_messages lr
    on lr.id = cp.last_read_message_id and lr.conversation_id = cp.conversation_id
  where m.conversation_id = p_conversation
    and m.sender_id <> p_user
    and m.deleted_at is null
    and (lr.id is null or (m.created_at, m.id) > (lr.created_at, lr.id))
$$;

create or replace function public.direct_messages_after_insert() returns trigger
language plpgsql as $$
declare
  v_uid uuid;
begin
  update public.conversations
     set last_message_at = greatest(coalesce(last_message_at, new.created_at), new.created_at)
   where id = new.conversation_id;

  -- request yang pernah disembunyikan penerima muncul lagi sebagai request saat pengirim mengirim pesan baru
  update public.conversation_participants
     set request_state = 'request'
   where conversation_id = new.conversation_id and user_id <> new.sender_id and request_state = 'hidden';

  update public.conversation_participants
     set last_message_at = new.created_at,
         unread_count = unread_count + 1
   where conversation_id = new.conversation_id and user_id <> new.sender_id;

  -- pengirim otomatis sudah membaca pesannya sendiri
  update public.conversation_participants
     set last_message_at = new.created_at,
         last_read_message_id = new.id
   where conversation_id = new.conversation_id and user_id = new.sender_id;

  for v_uid in
    select user_id from public.conversation_participants
    where conversation_id = new.conversation_id
      and user_id <> new.sender_id
      and request_state <> 'hidden'
  loop
    insert into public.push_jobs (user_id, kind, ref_id) values (v_uid, 'dm', new.id);
  end loop;
  return new;
end $$;

create or replace function public.cp_after_last_read() returns trigger
language plpgsql as $$
begin
  update public.conversation_participants
     set unread_count = public.recompute_unread(new.conversation_id, new.user_id)
   where conversation_id = new.conversation_id and user_id = new.user_id;
  return new;
end $$;

create or replace function public.direct_messages_after_update() returns trigger
language plpgsql as $$
declare
  v_uid uuid;
begin
  if new.deleted_at is distinct from old.deleted_at and new.deleted_at is not null then
    for v_uid in
      select user_id from public.conversation_participants
      where conversation_id = new.conversation_id and user_id <> new.sender_id
    loop
      update public.conversation_participants
         set unread_count = public.recompute_unread(new.conversation_id, v_uid)
       where conversation_id = new.conversation_id and user_id = v_uid;
    end loop;
  end if;
  return new;
end $$;

-- Conversation direct wajib tepat dua peserta (dicek di COMMIT, jadi insert dua baris dalam satu tx aman).
create or replace function public.check_direct_participants() returns trigger
language plpgsql as $$
declare
  v_conv uuid := coalesce(new.conversation_id, old.conversation_id);
  v_kind text;
  v_count integer;
begin
  select kind into v_kind from public.conversations where id = v_conv;
  if v_kind = 'direct' then
    select count(*) into v_count from public.conversation_participants where conversation_id = v_conv;
    if v_count <> 2 then
      raise exception 'direct_conversation_requires_two_participants' using errcode = '23514';
    end if;
  end if;
  return null;
end $$;

-- ═══════════════════════════════════════════════════════════════════
-- 7. PASANG TRIGGER
-- ═══════════════════════════════════════════════════════════════════

create trigger profiles_before_write before insert or update on public.profiles
  for each row execute function public.profiles_before_write();
create trigger profiles_after_insert after insert on public.profiles
  for each row execute function public.profiles_after_insert();

create trigger follows_normalize before insert or update of state on public.follows
  for each row execute function public.follows_normalize();
create trigger follows_after_insert after insert on public.follows
  for each row execute function public.follows_after_insert();
create trigger follows_after_update after update of state on public.follows
  for each row execute function public.follows_after_update();
create trigger follows_after_delete after delete on public.follows
  for each row execute function public.follows_after_delete();

create trigger blocks_after_insert after insert on public.blocks
  for each row execute function public.blocks_after_insert();

create trigger likes_after_change after insert or delete on public.likes
  for each row execute function public.likes_after_change();
create trigger reposts_after_change after insert or delete on public.reposts
  for each row execute function public.reposts_after_change();
create trigger bookmarks_after_change after insert or delete on public.bookmarks
  for each row execute function public.bookmarks_after_change();

create trigger posts_before_insert before insert on public.posts
  for each row execute function public.posts_before_insert();
create trigger posts_before_update before update on public.posts
  for each row execute function public.posts_before_update();
create trigger posts_after_insert after insert on public.posts
  for each row execute function public.posts_after_insert();
create trigger posts_after_soft_delete after update of deleted_at on public.posts
  for each row execute function public.posts_after_soft_delete();
create trigger posts_after_delete after delete on public.posts
  for each row execute function public.posts_after_delete();

create trigger poll_votes_before_insert before insert on public.poll_votes
  for each row execute function public.poll_votes_before_insert();
create trigger poll_votes_after_insert after insert on public.poll_votes
  for each row execute function public.poll_votes_after_insert();
create trigger poll_votes_after_delete after delete on public.poll_votes
  for each row execute function public.poll_votes_after_delete();

create trigger post_views_after_insert after insert on public.post_views
  for each row execute function public.post_views_after_insert();

create trigger notifications_after_insert after insert on public.notifications
  for each row execute function public.notifications_enqueue_push();

create trigger direct_messages_after_insert after insert on public.direct_messages
  for each row execute function public.direct_messages_after_insert();
create trigger direct_messages_after_update after update of deleted_at on public.direct_messages
  for each row execute function public.direct_messages_after_update();
create trigger cp_after_last_read after update of last_read_message_id on public.conversation_participants
  for each row when (new.last_read_message_id is distinct from old.last_read_message_id)
  execute function public.cp_after_last_read();

create constraint trigger conversation_participants_direct_two
  after insert or delete on public.conversation_participants
  deferrable initially deferred
  for each row execute function public.check_direct_participants();

create trigger lists_touch before update on public.lists
  for each row execute function public.set_updated_at();
create trigger drafts_touch before update on public.drafts
  for each row execute function public.set_updated_at();
create trigger notification_settings_touch before update on public.notification_settings
  for each row execute function public.set_updated_at();

-- ═══════════════════════════════════════════════════════════════════
-- 8. REKONSILIASI COUNTER (cron malam; idempoten)
-- ═══════════════════════════════════════════════════════════════════

create or replace function public.reconcile_counters() returns void
language plpgsql as $$
begin
  update public.post_metrics m set
    like_count = (select count(*) from public.likes l where l.post_id = m.post_id),
    repost_count = (select count(*) from public.reposts r where r.post_id = m.post_id),
    bookmark_count = (select count(*) from public.bookmarks b where b.post_id = m.post_id),
    reply_count = (select count(*) from public.posts p where p.in_reply_to_post_id = m.post_id and p.deleted_at is null),
    quote_count = (select count(*) from public.posts p where p.quoted_post_id = m.post_id and p.deleted_at is null),
    reconciled_at = now();

  update public.profiles p set
    follower_count = (select count(*) from public.follows f where f.followee_id = p.id and f.state = 'accepted'),
    following_count = (select count(*) from public.follows f where f.follower_id = p.id and f.state = 'accepted'),
    post_count = (select count(*) from public.posts po where po.author_id = p.id and po.deleted_at is null);

  update public.polls p set
    total_votes = (select count(*) from public.poll_votes v where v.poll_id = p.id);
  update public.poll_options o set
    vote_count = (select count(*) from public.poll_votes v where v.option_id = o.id);
end $$;

-- ═══════════════════════════════════════════════════════════════════
-- 9. AKSES: RLS default-deny, dua policy untuk Realtime
-- ═══════════════════════════════════════════════════════════════════
-- Semua query bisnis lewat Route Handler (service role, cek auth di data layer).
-- Klien tidak pernah baca tabel langsung, kecuali dua di bawah via Supabase Realtime.

alter table public.profiles enable row level security;
alter table public.follows enable row level security;
alter table public.blocks enable row level security;
alter table public.mutes enable row level security;
alter table public.media_assets enable row level security;
alter table public.posts enable row level security;
alter table public.post_metrics enable row level security;
alter table public.post_edits enable row level security;
alter table public.post_media enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.likes enable row level security;
alter table public.reposts enable row level security;
alter table public.bookmarks enable row level security;
alter table public.post_views enable row level security;
alter table public.post_tags enable row level security;
alter table public.mentions enable row level security;
alter table public.notifications enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.direct_messages enable row level security;
alter table public.lists enable row level security;
alter table public.list_members enable row level security;
alter table public.list_subscribers enable row level security;
alter table public.saved_searches enable row level security;
alter table public.drafts enable row level security;
alter table public.reports enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_settings enable row level security;
alter table public.push_jobs enable row level security;
alter table public.profile_interests enable row level security;
alter table public.rate_limits enable row level security;

create policy notifications_select_own on public.notifications
  for select to public using (recipient_id = public.current_user_id());

create policy conversation_participants_select_own on public.conversation_participants
  for select to public using (user_id = public.current_user_id());

-- Peran Supabase (tidak ada di Postgres polos): cabut semua akses tabel, lalu buka dua tabel Realtime.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on all tables in schema public from authenticated';
    execute 'revoke all on all sequences in schema public from authenticated';
    execute 'grant select on public.notifications, public.conversation_participants to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon';
    execute 'revoke all on all sequences in schema public from anon';
  end if;
end $$;

commit;
