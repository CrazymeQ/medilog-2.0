-- ============================================================
-- MediLog Phase 7 — expiring doctor-share links
-- `share_links` was introduced in Phase 5 (002_phase5_users_and_b2.sql);
-- this migration is idempotent and ensures it exists with indexes.
-- Run in Supabase SQL Editor if not already applied.
-- ============================================================

create table if not exists share_links (
  token text primary key,
  user_id text not null references app_users(user_id) on delete cascade,
  expires_at timestamptz not null,
  created_via text not null default 'web',
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists share_links_user_idx on share_links (user_id);
create index if not exists share_links_expires_idx on share_links (expires_at);
