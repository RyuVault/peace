-- Peace — tabel auth lokal (melengkapi db/schema.sql).
-- Di Supabase, bagian identitas bisa dipetakan ke auth.users; di Postgres polos
-- tabel ini yang memegang email + password hash + sesi.
-- Ekstensi dibutuhkan skema (keduanya trusted, boleh dibuat role biasa).
create extension if not exists citext;
create extension if not exists pg_trgm;

begin;

create table if not exists public.auth_users (
  id uuid primary key default gen_random_uuid(),
  email citext not null,
  password_hash text not null default '',
  email_verified_at timestamptz,
  pending_email citext,
  signup_birth_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.auth_users add column if not exists signup_birth_date date;
create unique index if not exists auth_users_email_key on public.auth_users (lower(email::text));

create table if not exists public.sessions (
  id text primary key,                         -- sha256(token)
  user_id uuid not null references public.auth_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  reauth_at timestamptz,
  user_agent text,
  ip_hash text
);
create index if not exists sessions_user_idx on public.sessions (user_id, expires_at desc);

create table if not exists public.verification_codes (
  id uuid primary key default gen_random_uuid(),
  email citext not null,
  purpose text not null check (purpose in ('signup','reset','change_email')),
  code_hash text not null,
  payload jsonb not null default '{}'::jsonb,
  attempts smallint not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists verification_codes_email_idx on public.verification_codes (email, purpose, created_at desc);

create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  to_email citext not null,
  subject text not null,
  body text not null,
  meta jsonb not null default '{}'::jsonb,
  provider text not null default 'console',
  sent_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists email_outbox_to_idx on public.email_outbox (to_email, created_at desc);

create table if not exists public.idempotency_keys (
  user_id uuid not null,
  key text not null,
  scope text not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, scope, key)
);
create index if not exists idempotency_keys_created_idx on public.idempotency_keys (created_at);

-- Rate limit per bucket (window_start sudah di-floor oleh aplikasi).
comment on table public.auth_users is 'Kredensial login lokal; profiles.id = auth_users.id';

commit;
