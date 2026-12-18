import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DEMO_PATIENT, SEED_DOCUMENTS } from "./seed";
import type {
  Document,
  DocumentType,
  LabResult,
  LabStatus,
  Medication,
  NewRecord,
  Patient,
} from "./types";

// In-memory fallback store. Used when Supabase env vars are not set,
// so the app previews instantly with Rajan's seeded records.
let memoryDocs: Document[] = structuredClone(SEED_DOCUMENTS);
let memoryManualMeds: Medication[] = [];

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

function getClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL as string,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
  );
}

// ---- Supabase row -> domain object mappers ----
/* eslint-disable @typescript-eslint/no-explicit-any */
function mapPatient(row: any): Patient {
  return {
    id: row.id,
    fullName: row.full_name,
    age: row.age ?? null,
    bloodType: row.blood_type ?? null,
  };
}

function mapDocument(row: any): Document {
  return {
    id: row.id,
    patientId: row.patient_id,
    documentType: row.document_type,
    title: row.title ?? null,
    documentDate: row.document_date ?? null,
    doctorOrLabName: row.doctor_or_lab_name ?? null,
    diagnosisOrSummary: row.diagnosis_or_summary ?? null,
    imageUrl: row.image_url ?? null,
    rawText: row.raw_text ?? null,
    extractedJson: row.extracted_json ?? null,
    confidenceNote: row.confidence_note ?? null,
    source: row.source,
    createdAt: row.created_at,
    userId: row.user_id ?? null,
    memberId: row.member_id ?? null,
    clinicalCodes: row.clinical_codes ?? null,
    followUpDate: row.follow_up_date ?? null,
    b2ObjectKey: row.b2_object_key ?? null,
    fileMimeType: row.file_mime_type ?? null,
    verificationStatus: row.verification_status ?? "unverified",
    medications: [],
    labResults: [],
  };
}

function mapMedication(row: any): Medication {
  return {
    id: row.id,
    documentId: row.document_id ?? null,
    name: row.name,
    dosage: row.dosage ?? null,
    frequency: row.frequency ?? null,
    duration: row.duration ?? null,
    userId: row.user_id ?? null,
    memberId: row.member_id ?? null,
    isManual: row.is_manual ?? false,
    takenAt: row.taken_at ?? null,
    notes: row.notes ?? null,
    verificationStatus: row.verification_status ?? "unverified",
    genericSalt: row.generic_salt ?? null,
    pillsRemaining: row.pills_remaining ?? null,
  };
}

function mapLabResult(row: any): LabResult {
  return {
    id: row.id,
    documentId: row.document_id,
    testName: row.test_name,
    value: row.value ?? null,
    unit: row.unit ?? null,
    referenceRange: row.reference_range ?? null,
    status: row.status ?? null,
    testDate: row.test_date ?? null,
    memberId: row.member_id ?? null,
  };
}

// Resolve the default (Self) family member for a user, creating it on first
// use if the user has no family_members row yet. Returns null when Supabase
// is unavailable or the insert fails.
async function resolveDefaultMemberId(
  supabase: SupabaseClient,
  userId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("family_members")
    .select("id, is_default")
    .eq("user_id", userId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(1);
  if (!error && data && data.length > 0) {
    return (data[0] as { id: string }).id;
  }
  const { data: created, error: insertError } = await supabase
    .from("family_members")
    .insert({ user_id: userId, name: "Self", relation: "Self", is_default: true })
    .select("id")
    .single();
  if (insertError || !created) {
    console.error("[MediLog] Could not resolve default family member:", insertError);
    return null;
  }
  return (created as { id: string }).id;
}

// Resolve a caller-supplied memberId against the user's family members,
// falling back to the default Self member when omitted or invalid.
async function resolveMemberIdForUser(
  supabase: SupabaseClient,
  userId: string | null | undefined,
  requestedMemberId?: string | null,
): Promise<string | null> {
  if (requestedMemberId && userId) {
    const { data, error } = await supabase
      .from("family_members")
      .select("id")
      .eq("id", requestedMemberId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!error && data) return (data as { id: string }).id;
  }
  if (!userId) return null;
  return resolveDefaultMemberId(supabase, userId);
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function byDateDesc(a: Document, b: Document): number {
  const da = a.documentDate ?? "";
  const db = b.documentDate ?? "";
  if (da === db) return 0;
  return da > db ? -1 : 1;
}

export async function getPatient(): Promise<Patient> {
  const supabase = getClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("patients")
      .select("*")
      .eq("id", DEMO_PATIENT.id)
      .single();
    if (!error && data) return mapPatient(data);
  }
  return DEMO_PATIENT;
}

export async function getDocuments(
  memberId?: string | null,
): Promise<Document[]> {
  const supabase = getClient();
  if (supabase) {
    let query = supabase
      .from("documents")
      .select("*")
      .order("document_date", { ascending: false, nullsFirst: false });
    if (memberId) query = query.eq("member_id", memberId);
    const { data: docs, error } = await query;

    if (!error && docs && docs.length > 0) {
      const ids = docs.map((d) => d.id);
      const [{ data: meds }, { data: labs }] = await Promise.all([
        supabase.from("medications").select("*").in("document_id", ids),
        supabase.from("lab_results").select("*").in("document_id", ids),
      ]);

      return docs.map((d) => {
        const document = mapDocument(d);
        document.medications = (meds ?? [])
          .filter((m) => m.document_id === d.id)
          .map(mapMedication);
        document.labResults = (labs ?? [])
          .filter((l) => l.document_id === d.id)
          .map(mapLabResult);
        return document;
      });
    }
  }

  const memoryResult = memberId
    ? memoryDocs.filter((d) => d.memberId === memberId)
    : memoryDocs;
  return [...memoryResult].sort(byDateDesc);
}

export async function getDocumentsForUser(
  userId: string,
  memberId?: string | null,
): Promise<Document[]> {
  const supabase = getClient();
  if (!supabase) return [];

  let query = supabase
    .from("documents")
    .select("*")
    .eq("user_id", userId)
    .order("document_date", { ascending: false, nullsFirst: false });
  if (memberId) query = query.eq("member_id", memberId);
  const { data: docs, error } = await query;

  if (error || !docs || docs.length === 0) return [];

  const ids = docs.map((d) => d.id);
  const [{ data: meds }, { data: labs }] = await Promise.all([
    supabase.from("medications").select("*").in("document_id", ids),
    supabase.from("lab_results").select("*").in("document_id", ids),
  ]);

  return docs.map((d) => {
    const document = mapDocument(d);
    document.medications = (meds ?? [])
      .filter((m) => m.document_id === d.id)
      .map(mapMedication);
    document.labResults = (labs ?? [])
      .filter((l) => l.document_id === d.id)
      .map(mapLabResult);
    return document;
  });
}

export async function getDocument(id: string): Promise<Document | null> {
  const docs = await getDocuments();
  return docs.find((d) => d.id === id) ?? null;
}

export async function getDocumentById(id: string): Promise<Document | null> {
  const supabase = getClient();
  if (supabase) {
    const { data: row, error } = await supabase
      .from("documents")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error || !row) return null;
    const document = mapDocument(row);
    const [{ data: meds }, { data: labs }] = await Promise.all([
      supabase.from("medications").select("*").eq("document_id", id),
      supabase.from("lab_results").select("*").eq("document_id", id),
    ]);
    document.medications = (meds ?? []).map(mapMedication);
    document.labResults = (labs ?? []).map(mapLabResult);
    return document;
  }
  return memoryDocs.find((d) => d.id === id) ?? null;
}

export async function updateDocumentFile(
  id: string,
  fields: { b2ObjectKey: string; fileMimeType: string; memberId?: string | null },
): Promise<void> {
  const supabase = getClient();
  if (supabase) {
    const patch: Record<string, unknown> = {
      b2_object_key: fields.b2ObjectKey,
      file_mime_type: fields.fileMimeType,
    };
    if (fields.memberId !== undefined) patch.member_id = fields.memberId;
    const { error } = await supabase.from("documents").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
    return;
  }
  memoryDocs = memoryDocs.map((d) =>
    d.id === id
      ? {
          ...d,
          b2ObjectKey: fields.b2ObjectKey,
          fileMimeType: fields.fileMimeType,
          ...(fields.memberId !== undefined ? { memberId: fields.memberId } : {}),
        }
      : d,
  );
}

export async function updateDocumentExtraction(
  id: string,
  input: {
    docFields: {
      documentType?: DocumentType;
      title?: string | null;
      documentDate?: string | null;
      doctorOrLabName?: string | null;
      diagnosisOrSummary?: string | null;
      extractedJson?: Record<string, unknown> | null;
      confidenceNote?: string | null;
      verificationStatus?: string | null;
      memberId?: string | null;
      clinicalCodes?: unknown[] | null;
      followUpDate?: string | null;
    };
    medications?: Omit<Medication, "id" | "documentId">[];
    labResults?: Omit<LabResult, "id" | "documentId">[];
  },
): Promise<void> {
  const supabase = getClient();
  if (supabase) {
    const patch: Record<string, unknown> = {};
    if (input.docFields.documentType !== undefined) patch.document_type = input.docFields.documentType;
    if (input.docFields.title !== undefined) patch.title = input.docFields.title;
    if (input.docFields.documentDate !== undefined) patch.document_date = input.docFields.documentDate;
    if (input.docFields.doctorOrLabName !== undefined) patch.doctor_or_lab_name = input.docFields.doctorOrLabName;
    if (input.docFields.diagnosisOrSummary !== undefined) patch.diagnosis_or_summary = input.docFields.diagnosisOrSummary;
    if (input.docFields.extractedJson !== undefined) patch.extracted_json = input.docFields.extractedJson;
    if (input.docFields.confidenceNote !== undefined) patch.confidence_note = input.docFields.confidenceNote;
    if (input.docFields.verificationStatus !== undefined) patch.verification_status = input.docFields.verificationStatus;
    if (input.docFields.memberId !== undefined) patch.member_id = input.docFields.memberId;
    if (input.docFields.clinicalCodes !== undefined) patch.clinical_codes = input.docFields.clinicalCodes;
    if (input.docFields.followUpDate !== undefined) patch.follow_up_date = input.docFields.followUpDate;

    // Resolve the member this document belongs to so child rows inherit it.
    let memberId: string | null = input.docFields.memberId ?? null;
    if (memberId === null) {
      const { data: row } = await supabase
        .from("documents")
        .select("member_id, user_id")
        .eq("id", id)
        .maybeSingle();
      if (row) {
        const existing = row as { member_id: string | null; user_id: string | null };
        memberId = existing.member_id ?? null;
        if (!memberId && existing.user_id) {
          memberId = await resolveDefaultMemberId(supabase, existing.user_id);
        }
      }
    }
    if (memberId && patch.member_id === undefined) {
      patch.member_id = memberId;
    }

    if (Object.keys(patch).length > 0) {
      const { error } = await supabase.from("documents").update(patch).eq("id", id);
      if (error) throw new Error(error.message);
    }

    if (input.medications) {
      await supabase.from("medications").delete().eq("document_id", id);
      if (input.medications.length > 0) {
        await supabase.from("medications").insert(
          input.medications.map((m) => ({
            document_id: id,
            member_id: m.memberId ?? memberId,
            name: m.name,
            dosage: m.dosage ?? null,
            frequency: m.frequency ?? null,
            duration: m.duration ?? null,
            verification_status: input.docFields.verificationStatus ?? "unverified",
            generic_salt: m.genericSalt ?? null,
          })),
        );
      }
    }
    if (input.labResults) {
      await supabase.from("lab_results").delete().eq("document_id", id);
      if (input.labResults.length > 0) {
        await supabase.from("lab_results").insert(
          input.labResults.map((l) => ({
            document_id: id,
            member_id: l.memberId ?? memberId,
            test_name: l.testName,
            value: l.value ?? null,
            unit: l.unit ?? null,
            reference_range: l.referenceRange ?? null,
            status: l.status ?? null,
            test_date: l.testDate ?? null,
          })),
        );
      }
    }
    return;
  }

  memoryDocs = memoryDocs.map((d) => {
    if (d.id !== id) return d;
    const nextMemberId = input.docFields.memberId ?? d.memberId ?? null;
    return {
      ...d,
      ...(input.docFields.documentType !== undefined ? { documentType: input.docFields.documentType } : {}),
      ...(input.docFields.title !== undefined ? { title: input.docFields.title } : {}),
      ...(input.docFields.documentDate !== undefined ? { documentDate: input.docFields.documentDate } : {}),
      ...(input.docFields.doctorOrLabName !== undefined ? { doctorOrLabName: input.docFields.doctorOrLabName } : {}),
      ...(input.docFields.diagnosisOrSummary !== undefined ? { diagnosisOrSummary: input.docFields.diagnosisOrSummary } : {}),
      ...(input.docFields.extractedJson !== undefined ? { extractedJson: input.docFields.extractedJson } : {}),
      ...(input.docFields.confidenceNote !== undefined ? { confidenceNote: input.docFields.confidenceNote } : {}),
      ...(input.docFields.verificationStatus !== undefined ? { verificationStatus: input.docFields.verificationStatus } : {}),
      ...(input.docFields.memberId !== undefined ? { memberId: input.docFields.memberId } : {}),
      ...(input.docFields.clinicalCodes !== undefined ? { clinicalCodes: input.docFields.clinicalCodes } : {}),
      ...(input.docFields.followUpDate !== undefined ? { followUpDate: input.docFields.followUpDate } : {}),
      ...(input.medications
        ? { medications: input.medications.map((m) => ({ ...m, id: randomId(), documentId: id, memberId: m.memberId ?? nextMemberId })) }
        : {}),
      ...(input.labResults
        ? { labResults: input.labResults.map((l) => ({ ...l, id: randomId(), documentId: id, memberId: l.memberId ?? nextMemberId })) }
        : {}),
    };
  });
}

export async function saveRecord(input: NewRecord): Promise<Document> {
  const supabase = getClient();

  if (supabase) {
    // Member inheritance: explicit memberId → default Self member → null.
    let memberId: string | null = null;
    if (input.memberId) {
      if (input.userId) {
        const { data, error } = await supabase
          .from("family_members")
          .select("id")
          .eq("id", input.memberId)
          .eq("user_id", input.userId)
          .maybeSingle();
        if (!error && data) memberId = (data as { id: string }).id;
      }
    }
    if (!memberId && input.userId) {
      memberId = await resolveMemberIdForUser(supabase, input.userId);
    }

    const { data: doc, error } = await supabase
      .from("documents")
      .insert({
        patient_id: DEMO_PATIENT.id,
        document_type: input.documentType,
        title: input.title ?? null,
        document_date: input.documentDate ?? null,
        doctor_or_lab_name: input.doctorOrLabName ?? null,
        diagnosis_or_summary: input.diagnosisOrSummary ?? null,
        image_url: input.imageUrl ?? null,
        raw_text: input.rawText ?? null,
        extracted_json: input.extractedJson ?? null,
        confidence_note: input.confidenceNote ?? null,
        source: input.source,
        user_id: input.userId ?? null,
        member_id: memberId,
        clinical_codes: input.clinicalCodes ?? null,
        follow_up_date: input.followUpDate ?? null,
        b2_object_key: input.b2ObjectKey ?? null,
        file_mime_type: input.fileMimeType ?? null,
        verification_status: input.verificationStatus ?? "unverified",
      })
      .select()
      .single();

    if (error || !doc) {
      throw new Error(error?.message ?? "Failed to save document");
    }

    const documentId = doc.id;

    if (input.medications.length > 0) {
      await supabase.from("medications").insert(
        input.medications.map((m) => ({
          document_id: documentId,
          member_id: m.memberId ?? memberId,
          name: m.name,
          dosage: m.dosage ?? null,
          frequency: m.frequency ?? null,
          duration: m.duration ?? null,
          generic_salt: m.genericSalt ?? null,
          verification_status: input.verificationStatus ?? "unverified",
        })),
      );
    }

    if (input.labResults.length > 0) {
      await supabase.from("lab_results").insert(
        input.labResults.map((l) => ({
          document_id: documentId,
          member_id: l.memberId ?? memberId,
          test_name: l.testName,
          value: l.value ?? null,
          unit: l.unit ?? null,
          reference_range: l.referenceRange ?? null,
          status: l.status ?? null,
          test_date: l.testDate ?? null,
        })),
      );
    }

    const saved = await getDocumentById(documentId);
    if (!saved) throw new Error("Saved document could not be re-read");
    return saved;
  }

  // Memory fallback
  const documentId = randomId();
  const document: Document = {
    id: documentId,
    patientId: DEMO_PATIENT.id,
    documentType: input.documentType,
    title: input.title ?? null,
    documentDate: input.documentDate ?? null,
    doctorOrLabName: input.doctorOrLabName ?? null,
    diagnosisOrSummary: input.diagnosisOrSummary ?? null,
    imageUrl: input.imageUrl ?? null,
    rawText: input.rawText ?? null,
    extractedJson: input.extractedJson ?? null,
    confidenceNote: input.confidenceNote ?? null,
    source: input.source,
    createdAt: new Date().toISOString(),
    userId: input.userId ?? null,
    memberId: input.memberId ?? null,
    clinicalCodes: input.clinicalCodes ?? null,
    followUpDate: input.followUpDate ?? null,
    b2ObjectKey: input.b2ObjectKey ?? null,
    fileMimeType: input.fileMimeType ?? null,
    verificationStatus: input.verificationStatus ?? "unverified",
    medications: input.medications.map((m) => ({
      id: randomId(),
      documentId,
      name: m.name,
      dosage: m.dosage ?? null,
      frequency: m.frequency ?? null,
      duration: m.duration ?? null,
      memberId: m.memberId ?? input.memberId ?? null,
      genericSalt: m.genericSalt ?? null,
      pillsRemaining: m.pillsRemaining ?? null,
      verificationStatus: input.verificationStatus ?? "unverified",
    })),
    labResults: input.labResults.map((l) => ({
      id: randomId(),
      documentId,
      testName: l.testName,
      value: l.value ?? null,
      unit: l.unit ?? null,
      referenceRange: l.referenceRange ?? null,
      status: l.status ?? null,
      testDate: l.testDate ?? null,
      memberId: l.memberId ?? input.memberId ?? null,
    })),
  };

  memoryDocs = [document, ...memoryDocs];
  return document;
}

// ---- Manual medicine logging (Phase 6) ----

export interface ManualMedicationInput {
  userId: string;
  memberId?: string | null;
  name: string;
  dosage?: string | null;
  takenAt: string; // ISO timestamp
  notes?: string | null;
}

export async function saveManualMedication(
  input: ManualMedicationInput,
): Promise<Medication> {
  const supabase = getClient();
  if (supabase) {
    const memberId = await resolveMemberIdForUser(
      supabase,
      input.userId,
      input.memberId,
    );
    const { data, error } = await supabase
      .from("medications")
      .insert({
        document_id: null,
        user_id: input.userId,
        member_id: memberId,
        name: input.name,
        dosage: input.dosage ?? null,
        is_manual: true,
        taken_at: input.takenAt,
        notes: input.notes ?? null,
        verification_status: "unverified",
      })
      .select()
      .single();
    if (error || !data) {
      throw new Error(error?.message ?? "Failed to save manual medicine log.");
    }
    return mapMedication(data);
  }

  const med: Medication = {
    id: randomId(),
    documentId: null,
    name: input.name,
    dosage: input.dosage ?? null,
    frequency: null,
    duration: null,
    userId: input.userId,
    memberId: input.memberId ?? null,
    isManual: true,
    takenAt: input.takenAt,
    notes: input.notes ?? null,
    verificationStatus: "unverified",
  };
  memoryManualMeds = [med, ...memoryManualMeds];
  return med;
}

export async function getManualMedicationsForUser(
  userId: string,
  memberId?: string | null,
): Promise<Medication[]> {
  const supabase = getClient();
  if (supabase) {
    let query = supabase
      .from("medications")
      .select("*")
      .eq("user_id", userId)
      .eq("is_manual", true)
      .order("taken_at", { ascending: false });
    if (memberId) query = query.eq("member_id", memberId);
    const { data, error } = await query;
    if (error || !data) return [];
    return data.map(mapMedication);
  }
  const mem = memoryManualMeds.filter((m) => m.userId === userId);
  return memberId ? mem.filter((m) => m.memberId === memberId) : mem;
}

function randomId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---- Optional Supabase auth (graceful no-op when not configured) ----

export function getSupabase(): SupabaseClient | null {
  return getClient();
}

export async function signIn(
  email: string,
  password: string,
): Promise<{ email: string } | { error: string }> {
  const supabase = getClient();
  if (!supabase) {
    return { error: "Supabase is not configured. Running in demo mode." };
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error) return { error: error.message };
  return { email: data.user?.email ?? email };
}

export async function signOut(): Promise<void> {
  const supabase = getClient();
  if (supabase) await supabase.auth.signOut();
}

export async function getCurrentUserEmail(): Promise<string | null> {
  const supabase = getClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.email ?? null;
}

// Resets the in-memory fallback store back to the seeded demo records.
export async function resetDemoData(): Promise<{
  patient: Patient;
  documents: Document[];
}> {
  memoryDocs = structuredClone(SEED_DOCUMENTS);
  return { patient: await getPatient(), documents: await getDocuments() };
}

// Re-exported for convenience elsewhere (e.g. reference ranges in Phase 4).
export type { LabStatus };
