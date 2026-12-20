import { NextResponse } from "next/server";
import {
  createSessionToken,
  hashPassword,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { getSupabase } from "@/lib/data";
import {
  createUser,
  findUserByEmail,
  type UserRow,
} from "@/lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonError(status: number, error: string): NextResponse {
  return NextResponse.json({ error }, { status });
}

function setSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 24 * 3600,
  });
}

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

// POST /api/invites/[token]/claim — bind a profile key to a login.
export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError(400, "Invalid JSON body.");
  }

  const mode = body.mode === "existing" ? "existing" : "new";
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const dpdpConsent = Boolean(body.dpdpConsent);

  if (!EMAIL_RE.test(email)) {
    return jsonError(400, "Please enter a valid email address.");
  }
  if (mode === "new" && password.length < 6) {
    return jsonError(400, "Password must be at least 6 characters.");
  }
  if (mode === "new" && !dpdpConsent) {
    return jsonError(
      400,
      "Please accept the DPDP Act 2023 consent to continue.",
    );
  }
  if (mode === "existing" && !password) {
    return jsonError(400, "Password is required.");
  }

  const supabase = getSupabase();
  if (!supabase) {
    return jsonError(503, "Supabase is not configured.");
  }

  const { token: rawToken } = await context.params;
  const token = (rawToken || "").trim();
  if (!token) {
    return jsonError(400, "Profile key token is required.");
  }

  const { data: inviteData, error: inviteErr } = await supabase
    .from("family_invites")
    .select("*")
    .eq("token", token)
    .maybeSingle();
  if (inviteErr) {
    console.error("[MediLog] invite lookup failed:", inviteErr);
    return jsonError(500, "Could not verify this profile key.");
  }
  const invite = inviteData as InviteRow | null;
  if (
    !invite ||
    invite.status !== "pending" ||
    new Date(invite.expires_at).getTime() <= Date.now()
  ) {
    return jsonError(410, "This Profile Key is no longer active.");
  }
  if (!invite.member_id) {
    return jsonError(410, "This Profile Key has no profile attached.");
  }

  // ---- Resolve the user (create or verify credentials) ----
  let claimedUserId: string;

  if (mode === "new") {
    let existing: UserRow | null = null;
    try {
      existing = await findUserByEmail(email);
    } catch {
      existing = null;
    }
    if (existing) {
      return jsonError(409, "An account with this email already exists. Sign in instead.");
    }

    const { data: memberRow } = await supabase
      .from("family_members")
      .select("name")
      .eq("id", invite.member_id)
      .maybeSingle();
    const memberName =
      (memberRow as { name?: string } | null)?.name || "MediLog User";

    try {
      const created = await createUser({
        name: memberName,
        age: null,
        sex: null,
        medical_conditions: null,
        email,
        mobile_no: "",
        telegram_username: null,
        password_hash: hashPassword(password),
      });
      claimedUserId = created.user_id;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to create account.";
      if (message.toLowerCase().includes("already exists")) {
        return jsonError(409, "An account with this email already exists.");
      }
      return jsonError(500, message);
    }
  } else {
    const user = await findUserByEmail(email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return jsonError(401, "Invalid email or password.");
    }
    claimedUserId = user.user_id;
  }

  const accessScope =
    invite.access_scope === "family_member" ? "family_member" : "self_only";

  // ---- Link the member profile ----
  const { error: linkErr } = await supabase
    .from("family_members")
    .update({ linked_user_id: claimedUserId })
    .eq("id", invite.member_id);
  if (linkErr) {
    console.error("[MediLog] member link update failed:", linkErr);
    return jsonError(500, "Could not link your profile. Please try again.");
  }

  // ---- Add user to family_users honoring access_scope ----
  const { error: fuErr } = await supabase.from("family_users").upsert(
    {
      family_id: invite.family_id,
      user_id: claimedUserId,
      access_scope: accessScope,
      role: "member",
    },
    { onConflict: "family_id,user_id" },
  );
  if (fuErr) {
    // Fall back to a plain insert if the composite unique constraint is absent.
    const { error: fuInsertErr } = await supabase.from("family_users").insert({
      family_id: invite.family_id,
      user_id: claimedUserId,
      access_scope: accessScope,
      role: "member",
    });
    if (fuInsertErr && fuInsertErr.code !== "23505") {
      console.error("[MediLog] family_users claim insert failed:", fuInsertErr);
    }
  }

  // ---- Mark invite claimed ----
  const { error: claimErr } = await supabase
    .from("family_invites")
    .update({
      status: "claimed",
      claimed_by_user_id: claimedUserId,
      claimed_at: new Date().toISOString(),
    })
    .eq("id", invite.id)
    .eq("status", "pending");
  if (claimErr) {
    console.error("[MediLog] invite claim update failed:", claimErr);
    return jsonError(500, "Could not finalize profile claim. Please try again.");
  }

  const res = NextResponse.json({ ok: true, memberId: invite.member_id });
  setSessionCookie(res, createSessionToken(claimedUserId));
  return res;
}
