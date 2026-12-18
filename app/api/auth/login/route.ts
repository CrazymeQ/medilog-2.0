import { NextResponse } from "next/server";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { findUserByEmail, findUserByUserId, toSafeUser } from "@/lib/users";

export const runtime = "nodejs";

function jsonError(status: number, error: string): NextResponse {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError(400, "Invalid JSON body.");
  }

  const identifier =
    typeof body.identifier === "string" ? body.identifier.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!identifier || !password) {
    return jsonError(400, "Email / User ID and password are required.");
  }

  try {
    const user = identifier.startsWith("ML-")
      ? await findUserByUserId(identifier)
      : await findUserByEmail(identifier);

    if (!user) {
      return jsonError(401, "No account found with that email or user ID.");
    }
    if (!verifyPassword(password, user.password_hash)) {
      return jsonError(401, "Incorrect password.");
    }

    const res = NextResponse.json({ user: toSafeUser(user) });
    res.cookies.set(SESSION_COOKIE_NAME, createSessionToken(user.user_id), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 24 * 3600,
    });
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Login failed.";
    return jsonError(500, message);
  }
}
