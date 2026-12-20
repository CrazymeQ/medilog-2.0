-- ============================================================
-- MediLog Phase 8 — selective Doctor Share
-- Adds the nullable `selected_document_ids` array to `share_links`.
-- Run in the Supabase SQL Editor if not already applied.
-- ============================================================

alter table public.share_links
  add column if not exists selected_document_ids uuid[];
