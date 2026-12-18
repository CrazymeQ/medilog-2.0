-- ============================================================
-- MediLog Phase 6 — manual medicine logging support
-- Run in Supabase SQL Editor AFTER `002_phase5_users_and_b2.sql`.
-- Safe to re-run (IF NOT EXISTS).
-- ============================================================

-- Manual medicine logs belong to a user and can carry free-text notes.
alter table medications add column if not exists user_id text references app_users(user_id) on delete cascade;
alter table medications add column if not exists notes text;

create index if not exists medications_user_idx on medications (user_id);

-- Backfill seeded demo records that carry a doctor/lab name as verified
update documents
set verification_status = 'verified'
where user_id is null
  and doctor_or_lab_name is not null
  and verification_status = 'unverified';

update medications m
set verification_status = 'verified'
where m.document_id in (
  select id from documents where verification_status = 'verified'
)
and m.verification_status = 'unverified';
