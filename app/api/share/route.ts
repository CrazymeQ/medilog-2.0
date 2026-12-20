import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  readSessionToken,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { getSupabase } from "@/lib/data";
import { findUserByUserId } from "@/lib/users";
import { ALLOWED_SHARE_MINUTES, createShareLink } from "@/lib/share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request): Promise<NextResponse> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? readSessionToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  let body: {
    password?: string;
    expiresInMinutes?: number;
    memberId?: string | null;
    documentIds?: string[] | null;
  };
  try {
    body = (await request.json()) as {
      password?: string;
      expiresInMinutes?: number;
      memberId?: string | null;
      documentIds?: string[] | null;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const password = typeof body.password === "string" ? body.password : "";
  const expiresInMinutes = Number(body.expiresInMinutes);
  const memberId =
    typeof body.memberId === "string" && body.memberId.trim()
      ? body.memberId.trim()
      : null;

  if (!password) {
    return NextResponse.json(
      { error: "Password is required to create a share link." },
      { status: 400 },
    );
  }
  if (!ALLOWED_SHARE_MINUTES.includes(expiresInMinutes)) {
    return NextResponse.json(
      { error: "Invalid share link validity." },
      { status: 400 },
    );
  }

  // ---- Resolve selective report scope ----
  let selectedDocumentIds: string[] | null = null;
  if (Array.isArray(body.documentIds)) {
    if (body.documentIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one report to share." },
        { status: 400 },
      );
    }
    const cleaned = Array.from(
      new Set(
        body.documentIds
          .filter((id): id is string => typeof id === "string")
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    );
    if (cleaned.length === 0) {
      return NextResponse.json(
        { error: "Select at least one report to share." },
        { status: 400 },
      );
    }
    if (!cleaned.every((id) => UUID_RE.test(id))) {
      return NextResponse.json(
        { error: "One or more selected reports are invalid." },
        { status: 400 },
      );
    }
    selectedDocumentIds = cleaned;
  }

  const user = await findUserByUserId(session.userId);
  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 401 });
  }
  if (!verifyPassword(password, user.password_hash)) {
    return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  if (selectedDocumentIds) {
    // Verify every selected document belongs to this user (and member, if given).
    let query = supabase
      .from("documents")
      .select("id")
      .eq("user_id", user.user_id)
      .in("id", selectedDocumentIds);
    if (memberId) query = query.eq("member_id", memberId);
    const { data: owned, error: ownErr } = await query;
    if (ownErr) {
      console.error("[MediLog] share document ownership check failed:", ownErr);
      return NextResponse.json(
        { error: "Could not verify the selected reports." },
        { status: 500 },
      );
    }
    const ownedIds = new Set(
      ((owned ?? []) as { id: string }[]).map((d) => d.id),
    );
    const unowned = selectedDocumentIds.filter((id) => !ownedIds.has(id));
    if (unowned.length > 0) {
      return NextResponse.json(
        { error: "One or more selected reports do not belong to your vault." },
        { status: 403 },
      );
    }
  }

  try {
    const link = await createShareLink({
      userId: user.user_id,
      expiresInMinutes,
      createdVia: "web",
      selectedDocumentIds,
    });

    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      new URL(request.url).origin;

    const url = memberId
      ? `${origin}/share/${link.token}?memberId=${encodeURIComponent(memberId)}`
      : `${origin}/share/${link.token}`;

    return NextResponse.json({
      token: link.token,
      url,
      expires_at: link.expires_at,
      selectedCount: selectedDocumentIds ? selectedDocumentIds.length : null,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create share link.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
