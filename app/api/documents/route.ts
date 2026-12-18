import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getDocumentsForUser, saveRecord } from "@/lib/data";
import { resolveMemberForUser } from "@/lib/family";
import { computeVerificationStatus } from "@/lib/verification";
import type { Document, DocumentType, LabStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DOCUMENT_TYPES: DocumentType[] = ["prescription", "lab_report", "other"];

async function sessionUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return readSessionToken(token)?.userId ?? null;
}

// Serialize a Document row with snake_case member_id alongside the mapped shape.
function withMemberId(doc: Document) {
  return {
    ...doc,
    member_id: doc.memberId ?? null,
    medications: doc.medications.map((m) => ({
      ...m,
      member_id: m.memberId ?? null,
    })),
    labResults: doc.labResults.map((l) => ({
      ...l,
      member_id: l.memberId ?? null,
    })),
  };
}

// GET /api/documents?memberId=<optional> — list the signed-in user's records.
export async function GET(request: Request): Promise<NextResponse> {
  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const memberId = new URL(request.url).searchParams.get("memberId")?.trim() || null;
  const documents = await getDocumentsForUser(userId, memberId);

  return NextResponse.json({ documents: documents.map(withMemberId) });
}

interface UploadBody {
  documentType?: unknown;
  title?: unknown;
  documentDate?: unknown;
  doctorOrLabName?: unknown;
  diagnosisOrSummary?: unknown;
  imageUrl?: unknown;
  rawText?: unknown;
  extractedJson?: unknown;
  confidenceNote?: unknown;
  hasDoctorSignature?: unknown;
  b2ObjectKey?: unknown;
  fileMimeType?: unknown;
  memberId?: unknown;
  clinicalCodes?: unknown;
  followUpDate?: unknown;
  medications?: unknown;
  labResults?: unknown;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

// POST /api/documents — save an uploaded/extracted document under a member.
export async function POST(request: Request): Promise<NextResponse> {
  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  let body: UploadBody;
  try {
    body = (await request.json()) as UploadBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const documentType = DOCUMENT_TYPES.includes(body.documentType as DocumentType)
    ? (body.documentType as DocumentType)
    : "other";

  const requestedMemberId = str(body.memberId);
  const member = await resolveMemberForUser(userId, requestedMemberId);

  const rawMeds = Array.isArray(body.medications) ? body.medications : [];
  const medications = rawMeds
    .map((m) => (m && typeof m === "object" ? (m as Record<string, unknown>) : null))
    .filter((m): m is Record<string, unknown> => m !== null)
    .map((m) => ({
      name: str(m.name) ?? "",
      dosage: str(m.dosage),
      frequency: str(m.frequency),
      duration: str(m.duration),
      genericSalt: str(m.genericSalt) ?? str(m.generic_salt),
      verificationStatus: "unverified",
    }))
    .filter((m) => m.name);

  const rawLabs = Array.isArray(body.labResults) ? body.labResults : [];
  const labResults = rawLabs
    .map((l) => (l && typeof l === "object" ? (l as Record<string, unknown>) : null))
    .filter((l): l is Record<string, unknown> => l !== null)
    .map((l) => ({
      testName: str(l.testName) ?? str(l.test_name) ?? "",
      value: str(l.value),
      unit: str(l.unit),
      referenceRange: str(l.referenceRange) ?? str(l.reference_range),
      status: (str(l.status) as LabStatus | null) ?? null,
      testDate: str(l.testDate) ?? str(l.test_date),
    }))
    .filter((l) => l.testName);

  const doctorOrLabName = str(body.doctorOrLabName);
  const verificationStatus =
    body.hasDoctorSignature === true || doctorOrLabName
      ? computeVerificationStatus({
          doctor_or_lab_name: doctorOrLabName,
          has_doctor_signature: body.hasDoctorSignature === true,
        })
      : "unverified";

  try {
    const saved = await saveRecord({
      documentType,
      title: str(body.title),
      documentDate: str(body.documentDate),
      doctorOrLabName,
      diagnosisOrSummary: str(body.diagnosisOrSummary),
      imageUrl: str(body.imageUrl),
      rawText: str(body.rawText),
      extractedJson:
        body.extractedJson && typeof body.extractedJson === "object"
          ? (body.extractedJson as Record<string, unknown>)
          : null,
      confidenceNote: str(body.confidenceNote),
      source: "upload",
      userId,
      memberId: member?.id ?? null,
      clinicalCodes: Array.isArray(body.clinicalCodes) ? body.clinicalCodes : null,
      followUpDate: str(body.followUpDate),
      b2ObjectKey: str(body.b2ObjectKey),
      fileMimeType: str(body.fileMimeType),
      verificationStatus,
      medications,
      labResults,
    });

    return NextResponse.json(
      { document: withMemberId(saved), member_id: saved.memberId ?? null },
      { status: 201 },
    );
  } catch (err) {
    console.error("[MediLog] documents POST failed:", err);
    const message = err instanceof Error ? err.message : "Failed to save document.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
