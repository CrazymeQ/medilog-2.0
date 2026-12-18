-- ============================================================
-- MediLog Phase 5 — Multi-user auth, family profiles & B2 storage
-- Run this in the Supabase SQL Editor (Dashboard → SQL Editor → New query)
-- AFTER the Phase 1 `supabase/schema.sql` has been applied.
-- Safe to re-run: uses IF NOT EXISTS / add column if not exists.
-- ============================================================

-- ---- App users (multi-user, family profiles) ----
create table if not exists app_users (
  user_id text primary key,
  name text not null,
  age int,
  sex text,
  medical_conditions text,
  email text not null unique,
  mobile_no text not null, -- intentionally NOT unique: family members share a phone number
  telegram_username text,  -- stored lowercased, without leading '@'
  password_hash text not null,
  telegram_verified_until timestamptz,
  created_at timestamptz not null default now()
);

-- ---- documents: link to app_users + B2 storage + verification ----
alter table documents add column if not exists user_id text references app_users(user_id) on delete cascade;
alter table documents add column if not exists b2_object_key text;
alter table documents add column if not exists file_mime_type text;
alter table documents add column if not exists verification_status text not null default 'unverified';

create index if not exists documents_user_idx on documents (user_id);

-- ---- medications: manual flag + tracking + verification ----
alter table medications add column if not exists is_manual boolean not null default false;
alter table medications add column if not exists taken_at timestamptz;
alter table medications add column if not exists verification_status text not null default 'unverified';

-- ---- share_links: expiring QR tokens (Phase 7) ----
create table if not exists share_links (
  token text primary key,
  user_id text not null references app_users(user_id) on delete cascade,
  expires_at timestamptz not null,
  created_via text not null default 'web',
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists share_links_user_idx on share_links (user_id);
