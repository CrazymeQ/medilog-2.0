import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getDocumentsForUser } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function sessionUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return readSessionToken(token)?.userId ?? null;
}

// GET /api/lab-results?memberId=<optional> — flattened lab results for the user.
export async function GET(request: Request): Promise<NextResponse> {
  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const memberId = new URL(request.url).searchParams.get("memberId")?.trim() || null;
  const documents = await getDocumentsForUser(userId, memberId);

  const labResults = documents.flatMap((doc) =>
    doc.labResults.map((lab) => ({
      ...lab,
      document_id: doc.id,
      document_title: doc.title,
      member_id: lab.memberId ?? doc.memberId ?? null,
      memberId: lab.memberId ?? doc.memberId ?? null,
    })),
  );

  return NextResponse.json({ labResults });
}
