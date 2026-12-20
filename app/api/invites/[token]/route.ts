import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface InviteRow {
  id: string;
  family_id: string;
  member_id: string | null;
  token: string;
  status: string;
  access_scope: string | null;
  expires_at: string;
  invited_by?: string | null;
}

// GET /api/invites/[token] — non-sensitive metadata for a Profile Key.
export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }
  const { token: rawToken } = await context.params;
  const token = (rawToken || "").trim();
  if (!token) {
    return NextResponse.json({ error: "Profile key token is required." }, { status: 400 });
  }

  const { data: invite, error } = await supabase
    .from("family_invites")
    .select("*")
    .eq("token", token)
    .maybeSingle();
  if (error) {
    console.error("[MediLog] invite token lookup failed:", error);
    return NextResponse.json({ error: "Failed to verify profile key." }, { status: 500 });
  }
  const inv = invite as InviteRow | null;

  const expired =
    !inv ||
    inv.status !== "pending" ||
    new Date(inv.expires_at).getTime() <= Date.now();
  if (expired) {
    return NextResponse.json(
      {
        active: false,
        error: "This Profile Key is no longer active.",
      },
      { status: 410 },
    );
  }

  const [{ data: family }, { data: member }, { data: inviter }] = await Promise.all([
    supabase.from("families").select("*").eq("id", inv.family_id).maybeSingle(),
    inv.member_id
      ? supabase
          .from("family_members")
          .select("id, name, relation, blood_group")
          .eq("id", inv.member_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    inv.invited_by
      ? supabase
          .from("app_users")
          .select("name")
          .eq("user_id", inv.invited_by)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const fam = family as
    | { id: string; name?: string | null; family_code?: string; created_by?: string | null }
    | null;
  const mem = member as
    | { id: string; name: string; relation?: string | null; blood_group?: string | null }
    | null;

  let inviterName = (inviter as { name?: string } | null)?.name || "";
  if (!inviterName && fam?.created_by) {
    const { data: admin } = await supabase
      .from("app_users")
      .select("name")
      .eq("user_id", fam.created_by)
      .maybeSingle();
    inviterName = (admin as { name?: string } | null)?.name || "";
  }

  let reportCount = 0;
  if (inv.member_id) {
    const { count } = await supabase
      .from("documents")
      .select("id", { count: "exact", head: true })
      .eq("member_id", inv.member_id);
    reportCount = count ?? 0;
  }

  return NextResponse.json({
    active: true,
    inviterName: inviterName || "Your family admin",
    familyName: fam?.name || "Family Vault",
    memberName: mem?.name || "Your",
    relation: mem?.relation || "",
    bloodGroup: mem?.blood_group || null,
    reportCount,
    accessScope: inv.access_scope === "family_member" ? "family_member" : "self_only",
    expiresAt: inv.expires_at,
  });
}
