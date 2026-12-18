import { NextResponse } from "next/server";
import {
  createSessionToken,
  hashPassword,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { createUser, findUserByEmail } from "@/lib/users";

export const runtime = "nodejs";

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

export async function POST(request: Request): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError(400, "Invalid JSON body.");
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const mobile =
    typeof body.mobile_no === "string" ? body.mobile_no.trim() : "";
  const telegram =
    typeof body.telegram_username === "string"
      ? body.telegram_username.trim()
      : "";
  const sex = typeof body.sex === "string" ? body.sex.trim() : "";
  const medical =
    typeof body.medical_conditions === "string"
      ? body.medical_conditions.trim()
      : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!name) return jsonError(400, "Full name is required.");
  if (!email || !email.includes("@")) {
    return jsonError(400, "A valid email address is required.");
  }
  if (!mobile) return jsonError(400, "Mobile number is required.");
  if (password.length < 8) {
    return jsonError(400, "Password must be at least 8 characters.");
  }

  let age: number | null = null;
  if (body.age !== null && body.age !== undefined && body.age !== "") {
    const n = Number(body.age);
    if (!Number.isNaN(n)) age = n;
  }

  try {
    const existing = await findUserByEmail(email);
    if (existing) {
      return jsonError(409, "An account with this email already exists.");
    }

    const user = await createUser({
      name,
      age,
      sex: sex || null,
      medical_conditions: medical || null,
      email,
      mobile_no: mobile,
      telegram_username: telegram || null,
      password_hash: hashPassword(password),
    });

    const res = NextResponse.json({ user });
    setSessionCookie(res, createSessionToken(user.user_id));
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Registration failed.";
    if (message.includes("already exists")) return jsonError(409, message);
    return jsonError(500, message);
  }
}
