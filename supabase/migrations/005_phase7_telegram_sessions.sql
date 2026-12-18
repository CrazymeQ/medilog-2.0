-- ============================================================
-- MediLog Phase 7 — Telegram conversation state
-- Tracks per-chat pending state (password prompt, profile
-- selection, share-link validity selection).
-- Run in Supabase SQL Editor AFTER 004_phase7_share_links.sql.
-- ============================================================

create table if not exists telegram_sessions (
  chat_id bigint primary key,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
