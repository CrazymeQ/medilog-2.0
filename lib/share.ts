import crypto from "crypto";
import { getSupabase } from "./data";

export interface ShareLink {
  token: string;
  user_id: string;
  expires_at: string;
  created_via: string;
  revoked: boolean;
  created_at: string;
  selected_document_ids?: string[] | null;
}

// Validity options offered on web + Telegram (minutes).
export const SHARE_VALIDITY_OPTIONS = [
  { label: "15 min", minutes: 15 },
  { label: "1 hour", minutes: 60 },
  { label: "24 hours", minutes: 1440 },
  { label: "7 days", minutes: 10080 },
] as const;

export const ALLOWED_SHARE_MINUTES: number[] = SHARE_VALIDITY_OPTIONS.map(
  (o) => o.minutes,
);

export function generateShareToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export async function createShareLink(input: {
  userId: string;
  expiresInMinutes: number;
  createdVia: string;
  selectedDocumentIds?: string[] | null;
}): Promise<ShareLink> {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Share links require Supabase.",
    );
  }
  const token = generateShareToken();
  const expiresAt = new Date(
    Date.now() + input.expiresInMinutes * 60_000,
  ).toISOString();

  const baseRow = {
    token,
    user_id: input.userId,
    expires_at: expiresAt,
    created_via: input.createdVia,
    revoked: false,
  };

  const hasSelection =
    Array.isArray(input.selectedDocumentIds) &&
    input.selectedDocumentIds.length > 0;

  let data: unknown = null;
  let error: { message?: string; code?: string } | null = null;

  if (hasSelection) {
    // Persist the selective share scope; if the column has not been added yet
    // (migration 006), retry without it so sharing keeps working.
    const withSelection = await supabase
      .from("share_links")
      .insert({
        ...baseRow,
        selected_document_ids: input.selectedDocumentIds,
      })
      .select()
      .single();
    if (!withSelection.error) {
      data = withSelection.data;
    } else if (
      String(withSelection.error.message || "").includes(
        "selected_document_ids",
      )
    ) {
      console.warn(
        "[MediLog] share_links.selected_document_ids column missing — apply supabase/migrations/006_phase8_share_selected_documents.sql",
      );
      const fallback = await supabase
        .from("share_links")
        .insert(baseRow)
        .select()
        .single();
      data = fallback.data;
      error = fallback.error;
    } else {
      error = withSelection.error;
    }
  } else {
    const inserted = await supabase
      .from("share_links")
      .insert(baseRow)
      .select()
      .single();
    data = inserted.data;
    error = inserted.error;
  }

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to create share link.");
  }
  return data as ShareLink;
}

export async function getShareLink(token: string): Promise<ShareLink | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("share_links")
    .select("*")
    .eq("token", token)
    .maybeSingle();
  if (error || !data) return null;
  return data as ShareLink;
}

export function isShareLinkValid(link: ShareLink | null): boolean {
  if (!link) return false;
  if (link.revoked) return false;
  return new Date(link.expires_at).getTime() > Date.now();
}

export function validityLabel(minutes: number): string {
  const opt = SHARE_VALIDITY_OPTIONS.find((o) => o.minutes === minutes);
  return opt ? opt.label : `${minutes} min`;
}
