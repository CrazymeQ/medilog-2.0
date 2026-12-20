import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface FamilyRow {
  id: string;
  family_code: string;
  name?: string | null;
  created_by?: string | null;
  admin_user_id?: string | null;
}

interface MemberRow {
  id: string;
  name: string;
  relation: string | null;
  blood_group?: string | null;
}

// GET /api/family/lookup?code=MED-XXXX — non-sensitive metadata only.
export async function GET(request: Request): Promise<NextResponse> {
  const code = (new URL(request.url).searchParams.get("code") || "").trim().toUpperCase();
  if (!code) {
    return NextResponse.json({ found: false, error: "Family code is required." }, { status: 400 });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const { data: family, error } = await supabase
    .from("families")
    .select("*")
    .ilike("family_code", code)
    .maybeSingle();

  if (error) {
    console.error("[MediLog] family lookup failed:", error);
    return NextResponse.json({ found: false, error: "Lookup failed." }, { status: 500 });
  }
  if (!family) {
    return NextResponse.json({ found: false }, { status: 404 });
  }

  const f = family as FamilyRow;
  const adminId = f.created_by || f.admin_user_id || null;

  let adminName = "";
  if (adminId) {
    const { data: admin } = await supabase
      .from("app_users")
      .select("name")
      .eq("user_id", adminId)
      .maybeSingle();
    adminName = (admin as { name?: string } | null)?.name || "";
  }

  const { data: members } = await supabase
    .from("family_members")
    .select("id, name, relation, blood_group")
    .eq("family_id", f.id)
    .is("linked_user_id", null);

  const list = (members ?? []) as MemberRow[];
  const counts: Record<string, number> = {};
  if (list.length > 0) {
    const { data: docs } = await supabase
      .from("documents")
      .select("member_id")
      .in("member_id", list.map((m) => m.id));
    for (const d of docs ?? []) {
      const id = (d as { member_id: string }).member_id;
      counts[id] = (counts[id] || 0) + 1;
    }
  }

  return NextResponse.json({
    found: true,
    family: {
      id: f.id,
      name: f.name || `${adminName || "Family"} Vault`,
      familyCode: f.family_code,
      adminName,
    },
    unclaimedMembers: list.map((m) => ({
      id: m.id,
      name: m.name,
      relation: m.relation || "",
      reportCount: counts[m.id] || 0,
    })),
  });
}
