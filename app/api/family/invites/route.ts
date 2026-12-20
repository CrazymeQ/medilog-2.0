import crypto from "crypto";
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

interface MemberRow {
  id: string;
  name: string;
  relation: string | null;
  dob?: string | null;
  blood_group?: string | null;
  is_default?: boolean | null;
  linked_user_id?: string | null;
  user_id?: string | null;
}

interface InviteRow {
  id: string;
  member_id: string | null;
  token: string;
  status: string;
  access_scope: string | null;
  expires_at: string;
  created_at?: string;
}

function daysLeft(iso: string): number {
  const ms = new Date(iso).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86400000));
}

// GET /api/family/invites — members + latest invite + report counts.
export async function GET(): Promise<NextResponse> {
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

  const { data: membersData, error: membersErr } = await supabase
    .from("family_members")
    .select("*")
    .eq("family_id", ctx.familyId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });
  if (membersErr) {
    console.error("[MediLog] invites members lookup failed:", membersErr);
    return NextResponse.json({ error: "Failed to load family members." }, { status: 500 });
  }
  const members = (membersData ?? []) as MemberRow[];
  const memberIds = members.map((m) => m.id);

  const [{ data: invitesData }, { data: docsData }] = await Promise.all([
    supabase
      .from("family_invites")
      .select("*")
      .eq("family_id", ctx.familyId)
      .order("created_at", { ascending: false }),
    memberIds.length
      ? supabase.from("documents").select("member_id").in("member_id", memberIds)
      : Promise.resolve({ data: [] as { member_id: string | null }[] }),
  ]);

  const invites = (invitesData ?? []) as InviteRow[];
  const latestByMember = new Map<string, InviteRow>();
  for (const inv of invites) {
    if (!inv.member_id) continue;
    if (!latestByMember.has(inv.member_id)) latestByMember.set(inv.member_id, inv);
  }

  const counts = new Map<string, number>();
  for (const d of (docsData ?? []) as { member_id: string | null }[]) {
    if (d.member_id) counts.set(d.member_id, (counts.get(d.member_id) ?? 0) + 1);
  }

  return NextResponse.json({
    family: {
      id: ctx.familyId,
      familyCode: ctx.familyCode,
      name: ctx.familyName,
      adminName: ctx.adminName,
      role: ctx.role,
    },
    members: members.map((m) => {
      const inv = latestByMember.get(m.id) || null;
      return {
        id: m.id,
        name: m.name,
        relation: m.relation || "",
        dob: m.dob ?? null,
        bloodGroup: m.blood_group ?? null,
        role: ctx.adminUserId && m.linked_user_id === ctx.adminUserId ? "admin" : "member",
        linked: Boolean(m.linked_user_id),
        reportCount: counts.get(m.id) ?? 0,
        invite: inv
          ? {
              id: inv.id,
              token: inv.token,
              status: inv.status,
              accessScope: inv.access_scope || "self_only",
              expiresAt: inv.expires_at,
              daysLeft: daysLeft(inv.expires_at),
            }
          : null,
      };
    }),
  });
}

// POST /api/family/invites — generate a unique single-use profile key.
export async function POST(request: Request): Promise<NextResponse> {
  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  let body: { memberId?: unknown; accessScope?: unknown };
  try {
    body = (await request.json()) as { memberId?: unknown; accessScope?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const memberId = typeof body.memberId === "string" ? body.memberId.trim() : "";
  const accessScope =
    body.accessScope === "family_member" ? "family_member" : "self_only";
  if (!memberId) {
    return NextResponse.json({ error: "memberId is required." }, { status: 400 });
  }

  const ctx = await resolveFamilyContext(userId);
  if (!ctx) {
    return NextResponse.json({ error: "No family found for this account." }, { status: 404 });
  }

  const { data: member, error: memberErr } = await supabase
    .from("family_members")
    .select("id, name, relation, family_id, linked_user_id")
    .eq("id", memberId)
    .maybeSingle();
  if (memberErr) {
    console.error("[MediLog] invite member lookup failed:", memberErr);
    return NextResponse.json({ error: "Failed to verify family member." }, { status: 500 });
  }
  const m = member as
    | { id: string; name: string; relation?: string | null; family_id?: string | null; linked_user_id?: string | null }
    | null;
  if (!m || (m.family_id && m.family_id !== ctx.familyId)) {
    return NextResponse.json({ error: "Member does not belong to your family." }, { status: 403 });
  }

  // Revoke any previous pending invites for this member.
  const { error: revokeErr } = await supabase
    .from("family_invites")
    .update({ status: "revoked" })
    .eq("member_id", memberId)
    .eq("status", "pending");
  if (revokeErr) {
    console.error("[MediLog] revoke pending invites failed:", revokeErr);
  }

  const token = crypto.randomBytes(24).toString("base64url").slice(0, 32);
  const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();

  const inviteRow: Record<string, unknown> = {
    family_id: ctx.familyId,
    member_id: memberId,
    token,
    access_scope: accessScope,
    status: "pending",
    expires_at: expiresAt,
    invited_by: userId,
  };

  let insertedInvite = await supabase
    .from("family_invites")
    .insert(inviteRow)
    .select("*")
    .single();
  if (
    insertedInvite.error &&
    String(insertedInvite.error.message || "").includes("invited_by")
  ) {
    // Deployed schema without the optional `invited_by` column.
    delete inviteRow.invited_by;
    insertedInvite = await supabase
      .from("family_invites")
      .insert(inviteRow)
      .select("*")
      .single();
  }
  const invite = insertedInvite.data;
  const inviteErr = insertedInvite.error;
  if (inviteErr || !invite) {
    console.error("[MediLog] family_invites insert failed:", inviteErr);
    return NextResponse.json(
      { error: inviteErr?.message || "Failed to generate profile key." },
      { status: 500 },
    );
  }

  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    new URL(request.url).origin;

  return NextResponse.json(
    {
      invite,
      inviteUrl: `${origin}/join/${(invite as { token: string }).token}`,
      memberName: m.name,
      relation: m.relation || "",
    },
    { status: 201 },
  );
}
