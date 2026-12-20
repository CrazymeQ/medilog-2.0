import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getSupabase } from "@/lib/data";
import { resolveFamilyContext } from "@/lib/family-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function sessionUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return readSessionToken(token)?.userId ?? null;
}

// DELETE /api/family/invites/[id] — revoke a pending profile key.
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }
  const ctx = await resolveFamilyContext(userId);
  if (!ctx) {
    return NextResponse.json({ error: "No family found for this account." }, { status: 404 });
  }

  const { id } = await context.params;
  const inviteId = (id || "").trim();
  if (!inviteId) {
    return NextResponse.json({ error: "Invite id is required." }, { status: 400 });
  }

  const { data: invite, error: inviteErr } = await supabase
    .from("family_invites")
    .select("id, family_id, status")
    .eq("id", inviteId)
    .maybeSingle();
  if (inviteErr) {
    console.error("[MediLog] invite lookup failed:", inviteErr);
    return NextResponse.json({ error: "Failed to revoke invite." }, { status: 500 });
  }
  const row = invite as { id: string; family_id: string; status: string } | null;
  if (!row || row.family_id !== ctx.familyId) {
    return NextResponse.json({ error: "Invite not found in your family." }, { status: 404 });
  }

  const { error: updateErr } = await supabase
    .from("family_invites")
    .update({ status: "revoked" })
    .eq("id", inviteId);
  if (updateErr) {
    console.error("[MediLog] invite revoke failed:", updateErr);
    return NextResponse.json({ error: "Failed to revoke invite." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
