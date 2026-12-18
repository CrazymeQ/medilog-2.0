import { GoogleGenAI } from "@google/genai";
import type { DocumentType, ExtractedDocument, LabStatus } from "./types";

// Model chain: primary first, then fallback if the primary fails or is unavailable.
const PRIMARY_MODEL = "gemini-3.8-flash";
const DEFAULT_FALLBACK_MODEL = "gemini-3.5-flash-lite";

export const GEMINI_MODELS = [PRIMARY_MODEL, DEFAULT_FALLBACK_MODEL] as const;

function getModelChain(): string[] {
  const fallback =
    process.env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL;
  return fallback && fallback !== PRIMARY_MODEL
    ? [PRIMARY_MODEL, fallback]
    : [PRIMARY_MODEL];
}

const DOCUMENT_TYPES = ["prescription", "lab_report", "other"] as const;
const LAB_STATUSES = ["normal", "borderline", "high", "low"] as const;

const EXTRACTION_PROMPT = `You are MediLog's medical document extraction engine. Analyze the attached image of a medical document (prescription, lab report, or other).

Return ONLY a valid JSON object — no markdown fences, no commentary — matching exactly this schema:

{
  "document_type": "prescription" | "lab_report" | "other",
  "document_date": "YYYY-MM-DD" | null,
  "doctor_or_lab_name": "string" | null,
  "has_doctor_signature": boolean,
  "diagnosis_or_summary": "string",
  "medications": [
    { "name": "string", "dosage": "string", "frequency": "string", "duration": "string" }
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
- Use [] (empty array) when there are no medications or lab_results.
- Use null for a missing date or name.
- Keep all values as short strings; do not invent data that is not visible in the image.`;

export interface ExtractionResult {
  document: ExtractedDocument;
  model: string;
}

/**
 * Runs the Gemini extraction pipeline (primary → fallback) and returns the
 * normalised, strict-schema document plus the model that produced it.
 *
 * `imageData` must be raw base64 (no `data:...;base64,` prefix).
 */
export async function extractDocumentFromImage(
  imageData: string,
  mimeType: string,
): Promise<ExtractionResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const models = getModelChain();

  let lastError: unknown = null;
  for (const model of models) {
    try {
      const isPdf = mimeType === "application/pdf";
      const mediaPart = isPdf
        ? { type: "document", data: imageData, mime_type: mimeType }
        : { type: "image", data: imageData, mime_type: mimeType };
      const result = await ai.interactions.create({
        model,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        input: [
          { type: "text", text: EXTRACTION_PROMPT },
          mediaPart,
        ] as any,
      });

      const text = result?.output_text;
      if (!text || !text.trim()) {
        const status = result?.status ?? "unknown";
        const errDetail =
          result?.errors
            ?.map((e) =>
              typeof e === "string"
                ? e
                : (e as { message?: string }).message ?? JSON.stringify(e),
            )
            .join("; ") ?? "";
        throw new Error(
          `Empty or failed response from model ${model} (status: ${status})${errDetail ? `: ${errDetail}` : ""}.`,
        );
      }

      console.log(`[MediLog] extraction succeeded with ${model}`);
      return { document: parseExtracted(text), model };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const transient =
        /\b429\b|\b503\b|RESOURCE_EXHAUSTED|UNAVAILABLE|rate.?limit/i.test(msg);
      console.error(
        `[MediLog] extraction failed with ${model}${transient ? " (rate-limit/transient)" : ""}:`,
        err,
      );
    }
  }

  const message =
    lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(
    `Gemini extraction failed with all models (${models.join(", ")}). ${message}`,
  );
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
      }))
    : [];

  const labResults = Array.isArray(obj.lab_results)
    ? obj.lab_results.map((l) => ({
        test_name: asString((l as Record<string, unknown>)?.test_name),
        value: asString((l as Record<string, unknown>)?.value),
        unit: asString((l as Record<string, unknown>)?.unit),
        reference_range: asString(
          (l as Record<string, unknown>)?.reference_range,
        ),
        status: (LAB_STATUSES.includes(
          (l as Record<string, unknown>)?.status as LabStatus,
        )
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
