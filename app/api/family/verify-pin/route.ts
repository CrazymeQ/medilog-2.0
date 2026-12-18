import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  readSessionToken,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { getSupabase } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function sessionUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return readSessionToken(token)?.userId ?? null;
}

// POST /api/family/verify-pin — unlock a PIN-protected family profile.
export async function POST(request: Request): Promise<NextResponse> {
  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  let body: { memberId?: unknown; pin?: unknown };
  try {
    body = (await request.json()) as { memberId?: unknown; pin?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const memberId =
    typeof body.memberId === "string" ? body.memberId.trim() : "";
  const pin =
    typeof body.pin === "string" || typeof body.pin === "number"
      ? String(body.pin).trim()
      : "";

  if (!memberId) {
    return NextResponse.json(
      { error: "memberId is required." },
      { status: 400 },
    );
  }
  if (!pin) {
    return NextResponse.json({ error: "PIN is required." }, { status: 400 });
  }

  const { data: member, error } = await supabase
    .from("family_members")
    .select("id, user_id, pin_hash")
    .eq("id", memberId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("[MediLog] family_members verify lookup failed:", error);
    return NextResponse.json(
      { error: "Failed to verify PIN." },
      { status: 500 },
    );
  }

  if (!member) {
    return NextResponse.json({ ok: false, error: "Invalid member or PIN." }, {
      status: 401,
    });
  }

  const pinHash = (member as { pin_hash: string | null }).pin_hash;
  if (!pinHash || !verifyPassword(pin, pinHash)) {
    return NextResponse.json({ ok: false, error: "Incorrect PIN." }, {
      status: 401,
    });
  }

  return NextResponse.json({ ok: true });
}
