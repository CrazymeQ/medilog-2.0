import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getUserByUserId } from "@/lib/users";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const session = readSessionToken(token);
  if (!session) {
    return NextResponse.json(
      { error: "Invalid or expired session." },
      { status: 401 },
    );
  }

  const user = await getUserByUserId(session.userId);
  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 401 });
  }

  return NextResponse.json({ user });
}
