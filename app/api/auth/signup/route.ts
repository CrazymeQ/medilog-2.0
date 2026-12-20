import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  createSessionToken,
  hashPassword,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getSupabase } from "@/lib/data";
import { createUser, findUserByEmail } from "@/lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_RE = /^[6-9]\d{9}$/;
const FAMILY_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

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

function generateInviteToken(): string {
  return crypto.randomBytes(24).toString("base64url").slice(0, 32);
}

function generateFamilyCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += FAMILY_CODE_CHARS[crypto.randomInt(FAMILY_CODE_CHARS.length)];
  }
  return `MED-${code}`;
}

function ageFromDob(dob?: string | null): number | null {
  if (!dob) return null;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return age > 0 && age < 130 ? age : null;
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function strList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => String(x).trim()).filter(Boolean);
}

function originOf(request: Request): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    new URL(request.url).origin
  );
}

interface InitialMemberInput {
  name: string;
  relation: string;
  inviteLink: boolean;
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError(400, "Invalid JSON body.");
  }

  const mode = str(body.mode) === "join" ? "join" : "fresh";
  const fullName = str(body.fullName) || str(body.name);
  const email = str(body.email).toLowerCase();
  const mobile = str(body.mobile).replace(/[\s\-()]/g, "");
  const password = typeof body.password === "string" ? body.password : "";
  const dob = str(body.dob) || null;
  const sex = str(body.sex) || null;
  const bloodGroup = str(body.bloodGroup) || null;
  const allergies = strList(body.allergies);
  const conditions = strList(body.conditions);
  const dpdpConsent = Boolean(body.dpdpConsent);
  const familyCodeRaw = str(body.familyCode).toUpperCase();
  const claimMemberId = str(body.claimMemberId);
  const initialMembersRaw = Array.isArray(body.initialMembers)
    ? (body.initialMembers as Record<string, unknown>[])
    : [];

  if (fullName.length < 2) {
    return jsonError(400, "Full name is required (at least 2 characters).");
  }
  if (!EMAIL_RE.test(email)) {
    return jsonError(400, "Please enter a valid email address.");
  }
  if (mobile && !MOBILE_RE.test(mobile)) {
    return jsonError(
      400,
      "Invalid mobile number. Enter a valid 10-digit number starting with 6–9.",
    );
  }
  if (password.length < 8) {
    return jsonError(400, "Password must be at least 8 characters long.");
  }
  if (!dpdpConsent) {
    return jsonError(
      400,
      "Please accept the DPDP Act 2023 consent to continue.",
    );
  }
  if (mode === "join" && !familyCodeRaw) {
    return jsonError(400, "Family ID is required to join an existing family.");
  }

  const supabase = getSupabase();
  if (!supabase) {
    return jsonError(503, "Supabase is not configured.");
  }

  try {
    const existing = await findUserByEmail(email);
    if (existing) {
      return jsonError(409, "An account with this email already exists.");
    }
  } catch {
    // fall through; createUser will re-check the unique constraint
  }

  // ---- Resolve family for join mode (before creating the user) ----
  let joinFamily: { id: string; family_code: string; created_by?: string } | null =
    null;
  if (mode === "join") {
    const { data: fam, error: famErr } = await supabase
      .from("families")
      .select("*")
      .ilike("family_code", familyCodeRaw)
      .maybeSingle();
    if (famErr) {
      console.error("[MediLog] signup family lookup failed:", famErr);
      return jsonError(500, "Could not verify the Family ID.");
    }
    if (!fam) {
      return jsonError(404, "Family ID not found. Please check the code.");
    }
    joinFamily = fam as {
      id: string;
      family_code: string;
      created_by?: string;
    };
  }

  // ---- Create the app user ----
  const conditionText = [
    conditions.length ? `Conditions: ${conditions.join(", ")}` : "",
    allergies.length ? `Allergies: ${allergies.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" | ");

  let user: { user_id: string; name: string };
  try {
    user = await createUser({
      name: fullName,
      age: ageFromDob(dob),
      sex,
      medical_conditions: conditionText || null,
      email,
      mobile_no: mobile,
      telegram_username: null,
      password_hash: hashPassword(password),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create account.";
    if (message.toLowerCase().includes("already exists")) {
      return jsonError(409, "An account with this email already exists.");
    }
    return jsonError(500, message);
  }

  const userId = user.user_id;
  const origin = originOf(request);

  // Best-effort insert of a family_members row (tolerates optional columns
  // that may not exist in every deployed schema).
  async function insertMember(row: Record<string, unknown>): Promise<{
    id: string | null;
    error: string | null;
  }> {
    const { data, error } = await supabase!
      .from("family_members")
      .insert(row)
      .select("*")
      .single();
    if (!error && data) return { id: (data as { id: string }).id, error: null };
    // Retry with only the guaranteed base columns.
    const baseRow: Record<string, unknown> = {
      user_id: row.user_id,
      name: row.name,
      relation: row.relation,
      dob: row.dob ?? null,
      pin_hash: null,
      is_default: Boolean(row.is_default),
    };
    const retry = await supabase!
      .from("family_members")
      .insert(baseRow)
      .select("*")
      .single();
    if (!retry.error && retry.data) {
      return { id: (retry.data as { id: string }).id, error: null };
    }
    console.error("[MediLog] family_members insert failed:", error, retry.error);
    return { id: null, error: retry.error?.message ?? "insert failed" };
  }

  const generatedInvites: {
    token: string;
    url: string;
    memberId: string | null;
    memberName: string;
    relation: string;
  }[] = [];

  try {
    if (mode === "join" && joinFamily) {
      // Attach the user to the existing family.
      const { error: fuErr } = await supabase.from("family_users").insert({
        family_id: joinFamily.id,
        user_id: userId,
        access_scope: "family_member",
        role: "member",
      });
      if (fuErr) {
        console.error("[MediLog] family_users insert failed:", fuErr);
      }

      if (claimMemberId && claimMemberId !== "new") {
        const { data: claimed, error: claimErr } = await supabase
          .from("family_members")
          .update({ linked_user_id: userId })
          .eq("id", claimMemberId)
          .eq("family_id", joinFamily.id)
          .is("linked_user_id", null)
          .select("*")
          .maybeSingle();
        if (claimErr) {
          console.error("[MediLog] claim member update failed:", claimErr);
        }
        if (!claimed) {
          // Claim target no longer unclaimed — create a fresh member row.
          await insertMember({
            user_id: userId,
            family_id: joinFamily.id,
            name: fullName,
            relation: "Self",
            is_default: true,
            linked_user_id: userId,
          });
        }
      } else {
        await insertMember({
          user_id: userId,
          family_id: joinFamily.id,
          name: fullName,
          relation: "Self",
          is_default: true,
          linked_user_id: userId,
        });
      }

      const res = NextResponse.json({
        ok: true,
        familyCode: joinFamily.family_code,
        generatedInvites: [],
      });
      setSessionCookie(res, createSessionToken(userId));
      return res;
    }

    // ---- Fresh family ----
    let familyId: string | null = null;
    let familyCode = "";
    for (let attempt = 0; attempt < 6 && !familyId; attempt++) {
      const candidate = generateFamilyCode();
      const { data: fam, error: famErr } = await supabase
        .from("families")
        .insert({
          family_code: candidate,
          name: `${fullName}'s Family`,
          created_by: userId,
        })
        .select("*")
        .single();
      if (!famErr && fam) {
        familyId = (fam as { id: string }).id;
        familyCode = (fam as { family_code?: string }).family_code || candidate;
        break;
      }
      // Could be a unique collision on family_code — retry.
      if (famErr && famErr.code !== "23505") {
        console.error("[MediLog] families insert failed:", famErr);
        break;
      }
    }

    if (!familyId) {
      return jsonError(500, "Could not create the family space.");
    }

    // Owner rows: family_users + default Self family_member.
    const { error: ownerErr } = await supabase.from("family_users").insert({
      family_id: familyId,
      user_id: userId,
      access_scope: "family_member",
      role: "admin",
    });
    if (ownerErr) {
      console.error("[MediLog] family_users owner insert failed:", ownerErr);
    }

    await insertMember({
      user_id: userId,
      family_id: familyId,
      name: fullName,
      relation: "Self",
      dob,
      sex,
      blood_group: bloodGroup,
      is_default: true,
      linked_user_id: userId,
    });

    // Initial household members added during signup.
    const initialMembers: InitialMemberInput[] = initialMembersRaw
      .map((m) => ({
        name: str(m.name),
        relation: str(m.relation) || "Other",
        inviteLink: Boolean(m.inviteLink),
      }))
      .filter((m) => m.name.length > 0);

    for (const member of initialMembers) {
      const inserted = await insertMember({
        user_id: userId,
        family_id: familyId,
        name: member.name,
        relation: member.relation,
        is_default: false,
        linked_user_id: null,
      });
      if (!member.inviteLink) continue;
      const token = generateInviteToken();
      const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
      const inviteRow: Record<string, unknown> = {
        family_id: familyId,
        member_id: inserted.id,
        token,
        access_scope: "self_only",
        status: "pending",
        expires_at: expiresAt,
        invited_by: userId,
      };
      let invInsert = await supabase
        .from("family_invites")
        .insert(inviteRow)
        .select("*")
        .maybeSingle();
      if (
        invInsert.error &&
        String(invInsert.error.message || "").includes("invited_by")
      ) {
        delete inviteRow.invited_by;
        invInsert = await supabase
          .from("family_invites")
          .insert(inviteRow)
          .select("*")
          .maybeSingle();
      }
      const inv = invInsert.data;
      const invErr = invInsert.error;
      if (invErr) {
        console.error("[MediLog] family_invites insert failed:", invErr);
        continue;
      }
      generatedInvites.push({
        token: (inv as { token?: string } | null)?.token || token,
        url: `${origin}/join/${(inv as { token?: string } | null)?.token || token}`,
        memberId: inserted.id,
        memberName: member.name,
        relation: member.relation,
      });
    }

    const res = NextResponse.json({
      ok: true,
      familyCode,
      generatedInvites,
    });
    setSessionCookie(res, createSessionToken(userId));
    return res;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to finish signup.";
    console.error("[MediLog] signup failed:", err);
    return jsonError(500, message);
  }
}
