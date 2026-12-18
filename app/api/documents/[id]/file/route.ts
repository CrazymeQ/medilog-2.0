import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getDocumentById, updateDocumentFile } from "@/lib/data";
import { getB2PresignedUrl, isB2Configured, uploadToB2 } from "@/lib/b2";
import { getShareLink, isShareLinkValid } from "@/lib/share";

export const runtime = "nodejs";

function extFromMime(mimeType: string): string {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "application/pdf") return "pdf";
  return "jpg";
}

function stripBase64Prefix(b64: string): string {
  const cleaned = b64.replace(/\s+/g, "");
  const comma = cleaned.indexOf(",");
  return comma !== -1 ? cleaned.slice(comma + 1) : cleaned;
}

async function sessionUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return readSessionToken(token)?.userId ?? null;
}

type Params = { params: Promise<{ id: string }> };

// Uploads a document's original file to B2 and stores its object key.
export async function POST(request: Request, { params }: Params) {
  const { id } = await params;

  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const doc = await getDocumentById(id);
  if (!doc) {
    return NextResponse.json({ error: "Record not found." }, { status: 404 });
  }
  if (doc.userId !== userId) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (!isB2Configured()) {
    return NextResponse.json(
      { error: "Backblaze B2 is not configured." },
      { status: 503 },
    );
  }

  let body: { imageBase64?: string; mimeType?: string; memberId?: string };
  try {
    body = (await request.json()) as {
      imageBase64?: string;
      mimeType?: string;
      memberId?: string;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { imageBase64, mimeType } = body;
  if (!imageBase64 || !mimeType) {
    return NextResponse.json(
      { error: "imageBase64 and mimeType are required." },
      { status: 400 },
    );
  }

  const buffer = Buffer.from(stripBase64Prefix(imageBase64), "base64");
  const objectKey = await uploadToB2({
    userId,
    recordId: id,
    buffer,
    mimeType,
    ext: extFromMime(mimeType),
  });

  if (!objectKey) {
    return NextResponse.json(
      { error: "B2 upload skipped (not configured)." },
      { status: 503 },
    );
  }

  await updateDocumentFile(id, {
    b2ObjectKey: objectKey,
    fileMimeType: mimeType,
    ...(body.memberId ? { memberId: body.memberId } : {}),
  });

  return NextResponse.json({
    b2_object_key: objectKey,
    member_id: body.memberId ?? doc.memberId ?? null,
  });
}

// Returns/redirects to a short-lived presigned B2 URL for a private file.
export async function GET(request: Request, { params }: Params) {
  const { id } = await params;

  let userId = await sessionUserId();

  // Doctor share view: allow access via a valid, non-expired share token.
  if (!userId) {
    const shareToken = new URL(request.url).searchParams.get("token");
    if (shareToken) {
      const link = await getShareLink(shareToken);
      if (isShareLinkValid(link)) {
        userId = link!.user_id;
      }
    }
  }

  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const doc = await getDocumentById(id);
  if (!doc) {
    return NextResponse.json({ error: "Record not found." }, { status: 404 });
  }
  if (!doc.b2ObjectKey) {
    return NextResponse.json(
      { error: "No stored file for this record." },
      { status: 404 },
    );
  }
  if (doc.userId !== userId) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (!isB2Configured()) {
    return NextResponse.json(
      { error: "Backblaze B2 is not configured." },
      { status: 503 },
    );
  }

  const url = await getB2PresignedUrl(doc.b2ObjectKey, 900);
  return NextResponse.redirect(url, 302);
}
