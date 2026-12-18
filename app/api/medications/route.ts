import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import {
  getManualMedicationsForUser,
  saveManualMedication,
} from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function sessionUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return readSessionToken(token)?.userId ?? null;
}

// GET /api/medications?memberId=<optional> — manual medication logs for the user.
export async function GET(request: Request): Promise<NextResponse> {
  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const memberId = new URL(request.url).searchParams.get("memberId")?.trim() || null;
  const meds = await getManualMedicationsForUser(userId, memberId);

  return NextResponse.json({
    medications: meds.map((m) => ({ ...m, member_id: m.memberId ?? null })),
  });
}

// POST /api/medications — log a manual medication dose for a member.
export async function POST(request: Request): Promise<NextResponse> {
  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) {
    return NextResponse.json({ error: "Medicine name is required." }, { status: 400 });
  }

  const dosage =
    typeof body.dosage === "string" && body.dosage.trim()
      ? body.dosage.trim()
      : null;
  const notes =
    typeof body.notes === "string" && body.notes.trim()
      ? body.notes.trim()
      : null;
  const memberId =
    typeof body.memberId === "string" && body.memberId.trim()
      ? body.memberId.trim()
      : null;

  let takenAt = new Date().toISOString();
  if (typeof body.takenAt === "string" && body.takenAt.trim()) {
    const parsed = new Date(body.takenAt);
    if (!Number.isNaN(parsed.getTime())) takenAt = parsed.toISOString();
  }

  try {
    const saved = await saveManualMedication({
      userId,
      memberId,
      name,
      dosage,
      takenAt,
      notes,
    });
    return NextResponse.json(
      { medication: { ...saved, member_id: saved.memberId ?? null } },
      { status: 201 },
    );
  } catch (err) {
    console.error("[MediLog] medications POST failed:", err);
    const message =
      err instanceof Error ? err.message : "Failed to save manual medicine log.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
