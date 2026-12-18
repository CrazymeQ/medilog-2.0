// Family member resolution helpers (server + data-layer use).
// Keeps member_id wiring consistent across upload, extract, medications and
// the Telegram bot while staying backward compatible when Supabase is off.

import { getSupabase } from "./data";

export interface FamilyMemberRow {
  id: string;
  user_id: string;
  name: string;
  relation: string;
  dob: string | null;
  pin_hash: string | null;
  is_default: boolean;
  created_at: string;
}

export interface ResolvedMember {
  id: string;
  name: string;
}

/**
 * Returns the user's default (Self) family member, creating it (and
 * backfilling orphaned records) on first use if the user has none yet.
 */
export async function ensureDefaultMember(
  userId: string,
): Promise<FamilyMemberRow | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  const { data: existing, error } = await supabase
    .from("family_members")
    .select("*")
    .eq("user_id", userId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(1);

  if (!error && existing && existing.length > 0) {
    return existing[0] as FamilyMemberRow;
  }

  // No family profile yet — create the default Self profile.
  const { data: created, error: insertError } = await supabase
    .from("family_members")
    .insert({
      user_id: userId,
      name: "Self",
      relation: "Self",
      is_default: true,
    })
    .select("*")
    .single();

  if (insertError || !created) {
    console.error(
      "[MediLog] family_members default insert failed:",
      insertError,
    );
    return null;
  }

  const self = created as FamilyMemberRow;

  // Backfill existing records that have no member_id yet.
  const { error: docErr } = await supabase
    .from("documents")
    .update({ member_id: self.id })
    .eq("user_id", userId)
    .is("member_id", null);
  if (docErr) {
    console.error("[MediLog] documents member_id backfill failed:", docErr);
  }

  const { error: medErr } = await supabase
    .from("medications")
    .update({ member_id: self.id })
    .eq("user_id", userId)
    .is("member_id", null);
  if (medErr) {
    console.error("[MediLog] medications member_id backfill failed:", medErr);
  }

  const { data: userDocs, error: docsErr } = await supabase
    .from("documents")
    .select("id")
    .eq("user_id", userId);
  if (docsErr) {
    console.error("[MediLog] documents lookup for backfill failed:", docsErr);
  }
  const docIds = ((userDocs ?? []) as { id: string }[]).map((d) => d.id);

  if (docIds.length > 0) {
    const { error: medDocErr } = await supabase
      .from("medications")
      .update({ member_id: self.id })
      .in("document_id", docIds)
      .is("member_id", null);
    if (medDocErr) {
      console.error("[MediLog] medications document backfill failed:", medDocErr);
    }

    const { error: labErr } = await supabase
      .from("lab_results")
      .update({ member_id: self.id })
      .in("document_id", docIds)
      .is("member_id", null);
    if (labErr) {
      console.error("[MediLog] lab_results member_id backfill failed:", labErr);
    }
  }

  return self;
}

/**
 * Resolve the member a record should belong to:
 *  1. explicit memberId when it belongs to the user,
 *  2. member name hint (case-insensitive) when it matches one of the user's
 *     family profiles (used by the Telegram caption tag),
 *  3. otherwise the user's default Self member.
 */
export async function resolveMemberForUser(
  userId: string,
  requestedMemberId?: string | null,
  memberNameHint?: string | null,
): Promise<ResolvedMember | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  if (requestedMemberId) {
    const { data, error } = await supabase
      .from("family_members")
      .select("id, name, user_id")
      .eq("id", requestedMemberId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!error && data) {
      return { id: (data as { id: string }).id, name: (data as { name: string }).name };
    }
  }

  if (memberNameHint) {
    const hint = memberNameHint.trim().replace(/^#/, "").replace(/:$/, "").toLowerCase();
    if (hint) {
      const { data, error } = await supabase
        .from("family_members")
        .select("id, name")
        .eq("user_id", userId);
      if (!error && data) {
        const match = (data as { id: string; name: string }[]).find(
          (m) => m.name.trim().toLowerCase() === hint,
        );
        if (match) return { id: match.id, name: match.name };
      }
    }
  }

  const fallback = await ensureDefaultMember(userId);
  if (!fallback) return null;
  return { id: fallback.id, name: fallback.name };
}

export async function listFamilyMembers(
  userId: string,
): Promise<FamilyMemberRow[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("family_members")
    .select("*")
    .eq("user_id", userId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) {
    console.error("[MediLog] family_members list failed:", error);
    return [];
  }
  return (data ?? []) as FamilyMemberRow[];
}
