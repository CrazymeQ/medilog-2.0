import { GoogleGenAI } from "@google/genai";
import type { DocumentType, ExtractedDocument, LabStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Model chain: primary first, then fallback if the primary fails or is unavailable.
const PRIMARY_MODEL = "gemini-3.8-flash";
const FALLBACK_MODEL = "gemini-3.5-flash-lite";
const MODELS = [PRIMARY_MODEL, FALLBACK_MODEL] as const;

const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

const DOCUMENT_TYPES = ["prescription", "lab_report", "other"] as const;
const LAB_STATUSES = ["normal", "borderline", "high", "low"] as const;

const EXTRACTION_PROMPT = `You are MediLog's medical document extraction engine. Analyze the attached image of a medical document (prescription, lab report, or other).

Return ONLY a valid JSON object — no markdown fences, no commentary — matching exactly this schema:

{
  "document_type": "prescription" | "lab_report" | "other",
  "document_date": "YYYY-MM-DD" | null,
  "doctor_or_lab_name": "string" | null,
  "patient_name": "string" | null,
  "follow_up_date": "YYYY-MM-DD" | null,
  "clinical_codes": [
    { "system": "ICD-10" | "SNOMED-CT", "code": "string", "label": "string" }
  ],
  "has_doctor_signature": boolean,
  "diagnosis_or_summary": "string",
  "medications": [
    { "name": "string", "dosage": "string", "frequency": "string", "duration": "string", "generic_salt": "string" }
  ],
  "lab_results": [
    { "test_name": "string", "value": "string", "unit": "string", "reference_range": "string", "status": "normal" | "borderline" | "high" | "low" }
  ],
  "confidence_note": "string"
}

Rules:
- document_type must be exactly "prescription", "lab_report", or "other".
- has_doctor_signature must be true only if a doctor's signature or stamp is visible on the document; otherwise false.
- status must be exactly "normal", "borderline", "high", or "low". Use "borderline" for values near the edge of the reference range.
- generic_salt is the active drug ingredient/salt name (e.g. "Metformin", "Atorvastatin") for each medication.
- follow_up_date is any advised follow-up/retest date mentioned on the document (YYYY-MM-DD), else null.
- clinical_codes are suggested billing/clinical classification codes (ICD-10 or SNOMED-CT) for the document's diagnosis or test; return [] if unsure.
- patient_name is the patient's name printed on the document, else null.
- Use [] (empty array) when there are no medications, lab_results or clinical_codes.
- Use null for a missing date or name.
- Keep all values as short strings; do not invent data that is not visible in the image.`;

function jsonError(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonError(
      500,
      "GEMINI_API_KEY is not configured. Add it to .env.local.",
    );
  }

  // ---- 1. Parse the image from multipart form-data or JSON body ----
  let imageBase64: string | null = null;
  let mimeType: string | null = null;
  let memberId: string | null = null;

  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!file || typeof file === "string") {
        return jsonError(
          400,
          "No file provided. Send multipart form-data with a 'file' field.",
        );
      }
      const buffer = Buffer.from(await (file as File).arrayBuffer());
      imageBase64 = buffer.toString("base64");
      mimeType = (file as File).type || null;
      const formMember = formData.get("memberId");
      if (typeof formMember === "string" && formMember.trim()) {
        memberId = formMember.trim();
      }
    } else {
      const body = (await request.json().catch(() => null)) as {
        imageBase64?: string;
        mimeType?: string;
        memberId?: string;
      } | null;
      if (!body || !body.imageBase64) {
        return jsonError(
          400,
          "No image provided. Send multipart form-data 'file', or JSON { imageBase64, mimeType }.",
        );
      }
      imageBase64 = body.imageBase64;
      mimeType = body.mimeType ?? null;
      if (typeof body.memberId === "string" && body.memberId.trim()) {
        memberId = body.memberId.trim();
      }
    }
  } catch {
    return jsonError(400, "Could not read the request body.");
  }

  if (!imageBase64) {
    return jsonError(400, "No image provided.");
  }

  if (
    !mimeType ||
    !ALLOWED_MIME_TYPES.includes(mimeType as (typeof ALLOWED_MIME_TYPES)[number])
  ) {
    return jsonError(
      400,
      `Unsupported image type "${mimeType ?? "unknown"}". Allowed: image/jpeg, image/png, image/webp.`,
    );
  }

  const imageData = stripBase64Prefix(imageBase64);
  if (!imageData) {
    return jsonError(400, "Invalid image data.");
  }

  // ---- 2. Call Gemini with automatic fallback ----
  const ai = new GoogleGenAI({ apiKey });

  let lastError: unknown = null;
  for (const model of MODELS) {
    try {
      const output = await runExtraction(ai, model, imageData, mimeType);
      return new Response(JSON.stringify({ ...output, member_id: memberId }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "x-medilog-model": model,
        },
      });
    } catch (err) {
      lastError = err;
      console.error(`[MediLog] extraction failed with ${model}:`, err);
    }
  }

  const message =
    lastError instanceof Error ? lastError.message : String(lastError);
  return jsonError(
    502,
    `Gemini extraction failed with all configured models (${MODELS.join(", ")}). ${message}`,
  );
}

async function runExtraction(
  ai: GoogleGenAI,
  model: string,
  imageData: string,
  mimeType: string,
): Promise<ExtractedDocument> {
  const result = await ai.interactions.create({
    model,
    input: [
      { type: "text", text: EXTRACTION_PROMPT },
      { type: "image", data: imageData, mime_type: mimeType },
    ],
  });

  const text = result?.output_text;
  if (!text || !text.trim()) {
    const status = result?.status ?? "unknown";
    const errDetail =
      result?.errors
        ?.map((e) => (typeof e === "string" ? e : (e as { message?: string }).message ?? JSON.stringify(e)))
        .join("; ") ?? "";
    throw new Error(
      `Empty or failed response from model ${model} (status: ${status})${errDetail ? `: ${errDetail}` : ""}.`,
    );
  }

  return parseExtracted(text);
}

// ---- JSON parsing / normalisation ----

function parseExtracted(raw: string): ExtractedDocument {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "")
    .trim();

  let json: unknown;
  try {
    json = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) {
      throw new Error("Model output did not contain a JSON object.");
    }
    try {
      json = JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      throw new Error("Could not parse model output as JSON.");
    }
  }

  return normalizeExtracted(json);
}

function normalizeExtracted(raw: unknown): ExtractedDocument {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    any
  >;

  const documentType = DOCUMENT_TYPES.includes(obj.document_type)
    ? (obj.document_type as DocumentType)
    : "other";

  const medications = Array.isArray(obj.medications)
    ? obj.medications.map((m) => ({
        name: asString((m as Record<string, unknown>)?.name),
        dosage: asString((m as Record<string, unknown>)?.dosage),
        frequency: asString((m as Record<string, unknown>)?.frequency),
        duration: asString((m as Record<string, unknown>)?.duration),
        generic_salt: asStringOrNull((m as Record<string, unknown>)?.generic_salt),
      }))
    : [];

  const clinicalCodes = Array.isArray(obj.clinical_codes)
    ? obj.clinical_codes
        .map((c) => {
          const row = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
          const system = asString(row.system).toUpperCase().includes("SNOMED")
            ? "SNOMED-CT"
            : "ICD-10";
          const code = asString(row.code).trim();
          const label = asString(row.label).trim();
          if (!code) return null;
          return { system: system as "ICD-10" | "SNOMED-CT", code, label };
        })
        .filter((c): c is { system: "ICD-10" | "SNOMED-CT"; code: string; label: string } => c !== null)
    : [];

  const labResults = Array.isArray(obj.lab_results)
    ? obj.lab_results.map((l) => ({
        test_name: asString((l as Record<string, unknown>)?.test_name),
        value: asString((l as Record<string, unknown>)?.value),
        unit: asString((l as Record<string, unknown>)?.unit),
        reference_range: asString((l as Record<string, unknown>)?.reference_range),
        status: (LAB_STATUSES.includes((l as Record<string, unknown>)?.status as LabStatus)
          ? ((l as Record<string, unknown>).status as LabStatus)
          : "normal") as LabStatus,
      }))
    : [];

  return {
    document_type: documentType,
    document_date: asDateOrNull(obj.document_date),
    doctor_or_lab_name: asStringOrNull(obj.doctor_or_lab_name),
    has_doctor_signature:
      obj.has_doctor_signature === true || obj.has_doctor_signature === "true",
    diagnosis_or_summary: asString(obj.diagnosis_or_summary),
    medications,
    lab_results: labResults,
    confidence_note: asString(obj.confidence_note),
    patient_name: asStringOrNull(obj.patient_name),
    follow_up_date: asDateOrNull(obj.follow_up_date),
    clinical_codes: clinicalCodes,
  };
}

function asString(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function asStringOrNull(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  return typeof value === "string" ? value : String(value);
}

function asDateOrNull(value: unknown): string | null {
  const s = asStringOrNull(value);
  if (!s) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return match ? match[0] : null;
}

function stripBase64Prefix(b64: string): string {
  const cleaned = b64.replace(/\s+/g, "");
  const comma = cleaned.indexOf(",");
  return comma !== -1 ? cleaned.slice(comma + 1) : cleaned;
}
