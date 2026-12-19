import { NextResponse } from "next/server";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { getSupabase } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface FamilyRow {
  id: string;
  family_code: string;
  created_by: string;
  [key: string]: unknown;
}

interface MemberPinRow {
  id: string;
  pin_hash: string | null;
}

// POST /api/auth/family-login — sign in to a family vault with Family ID (+ optional PIN).
export async function POST(request: Request): Promise<NextResponse> {
  let body: { familyCode?: unknown; pin?: unknown };
  try {
    body = (await request.json()) as { familyCode?: unknown; pin?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const familyCode =
    typeof body.familyCode === "string"
      ? body.familyCode.trim().toUpperCase()
      : "";
  const pin =
    typeof body.pin === "string" || typeof body.pin === "number"
      ? String(body.pin).trim()
      : "";

  if (!familyCode) {
    return NextResponse.json(
      { error: "Family ID is required." },
      { status: 400 },
    );
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  try {
    const { data: family, error: familyError } = await supabase
      .from("families")
      .select("*")
      .eq("family_code", familyCode)
      .maybeSingle();

    if (familyError) {
      console.error("[MediLog] families lookup failed:", familyError);
      return NextResponse.json(
        { error: "Could not look up Family ID." },
        { status: 500 },
      );
    }
    if (!family) {
      return NextResponse.json(
        { error: "Family ID not found. Please check the code." },
        { status: 404 },
      );
    }

    const familyRow = family as FamilyRow;

    // Optional 4-digit PIN: must match one of this family's member PINs.
    if (pin) {
      let members: MemberPinRow[] | null = null;

      const byFamily = await supabase
        .from("family_members")
        .select("id, pin_hash")
        .eq("family_id", familyRow.id);

      if (!byFamily.error && byFamily.data) {
        members = byFamily.data as MemberPinRow[];
      } else {
        // Fallback when family_members has no family_id link: scope to creator.
        const byUser = await supabase
          .from("family_members")
          .select("id, pin_hash")
          .eq("user_id", familyRow.created_by);
        if (byUser.error) {
          console.error("[MediLog] family_members PIN lookup failed:", byUser.error);
          return NextResponse.json(
            { error: "Could not verify PIN." },
            { status: 500 },
          );
        }
        members = (byUser.data ?? []) as MemberPinRow[];
      }

      const matched = (members ?? []).some(
        (m) => Boolean(m.pin_hash) && verifyPassword(pin, m.pin_hash as string),
      );
      if (!matched) {
        return NextResponse.json(
          { error: "Incorrect 4-digit PIN for this Family ID." },
          { status: 401 },
        );
      }
    }

    const res = NextResponse.json({ ok: true, family: familyRow });
    res.cookies.set(
      SESSION_COOKIE_NAME,
      createSessionToken(familyRow.created_by),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 30 * 24 * 3600,
      },
    );
    return res;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not sign in with Family ID.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
