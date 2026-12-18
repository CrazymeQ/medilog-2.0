import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  readSessionToken,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { findUserByUserId } from "@/lib/users";
import { ALLOWED_SHARE_MINUTES, createShareLink } from "@/lib/share";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? readSessionToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  let body: { password?: string; expiresInMinutes?: number };
  try {
    body = (await request.json()) as {
      password?: string;
      expiresInMinutes?: number;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const password = typeof body.password === "string" ? body.password : "";
  const expiresInMinutes = Number(body.expiresInMinutes);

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

  const user = await findUserByUserId(session.userId);
  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 401 });
  }
  if (!verifyPassword(password, user.password_hash)) {
    return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
  }

  try {
    const link = await createShareLink({
      userId: user.user_id,
      expiresInMinutes,
      createdVia: "web",
    });

    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      new URL(request.url).origin;

    return NextResponse.json({
      token: link.token,
      url: `${origin}/share/${link.token}`,
      expires_at: link.expires_at,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create share link.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
