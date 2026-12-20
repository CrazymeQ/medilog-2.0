// Server-side family membership helpers for the Profile Key / invite system.
import { getSupabase } from "./data";

export interface FamilyContext {
  familyId: string;
  familyCode: string;
  familyName: string;
  adminUserId: string | null;
  adminName: string;
  role: "admin" | "member";
  accessScope: "self_only" | "family_member";
  linkedMemberId: string | null;
}

interface FamilyRow {
  id: string;
  family_code: string;
  name?: string | null;
  created_by?: string | null;
  admin_user_id?: string | null;
}

interface FamilyUserRow {
  family_id: string;
  user_id: string;
  access_scope?: string | null;
  role?: string | null;
}

/**
 * Resolves the family context for a signed-in app user.
 * 1. family_users membership row (set when joining via invite / signup)
 * 2. families.created_by = userId (legacy owner)
 * 3. family_members.family_id of a member linked to this user
 */
export async function resolveFamilyContext(
  userId: string | null | undefined,
): Promise<FamilyContext | null> {
  if (!userId) return null;
  const supabase = getSupabase();
  if (!supabase) return null;

  let family: FamilyRow | null = null;
  let role: "admin" | "member" = "member";
  let accessScope: "self_only" | "family_member" = "family_member";

  const { data: fu } = await supabase
    .from("family_users")
    .select("family_id, user_id, access_scope, role")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();

  if (fu) {
    const row = fu as FamilyUserRow;
    const { data: fam } = await supabase
      .from("families")
      .select("*")
      .eq("id", row.family_id)
      .maybeSingle();
    if (fam) {
      family = fam as FamilyRow;
      accessScope = row.access_scope === "self_only" ? "self_only" : "family_member";
      role = row.role === "admin" ? "admin" : "member";
    }
  }

  if (!family) {
    const { data: owned } = await supabase
      .from("families")
      .select("*")
      .eq("created_by", userId)
      .limit(1)
      .maybeSingle();
    if (owned) {
      family = owned as FamilyRow;
      role = "admin";
      accessScope = "family_member";
    }
  }

  if (!family) {
    const { data: linked } = await supabase
      .from("family_members")
      .select("family_id")
      .eq("linked_user_id", userId)
      .not("family_id", "is", null)
      .limit(1)
      .maybeSingle();
    const fid = (linked as { family_id?: string } | null)?.family_id;
    if (fid) {
      const { data: fam } = await supabase
        .from("families")
        .select("*")
        .eq("id", fid)
        .maybeSingle();
      if (fam) family = fam as FamilyRow;
    }
  }

  if (!family) return null;

  const adminId = family.created_by || family.admin_user_id || null;
  let adminName = "";
  if (adminId) {
    const { data: admin } = await supabase
      .from("app_users")
      .select("name")
      .eq("user_id", adminId)
      .maybeSingle();
    adminName = (admin as { name?: string } | null)?.name || "";
  }
  if (adminId && adminId === userId) role = "admin";

  let linkedMemberId: string | null = null;
  const { data: ownMember } = await supabase
    .from("family_members")
    .select("id")
    .eq("linked_user_id", userId)
    .limit(1)
    .maybeSingle();
  linkedMemberId = (ownMember as { id?: string } | null)?.id || null;

  return {
    familyId: family.id,
    familyCode: family.family_code,
    familyName: family.name || `${adminName || "Family"} Vault`,
    adminUserId: adminId,
    adminName,
    role,
    accessScope,
    linkedMemberId,
  };
}
