export type DocumentType = "prescription" | "lab_report" | "other";
export type LabStatus = "normal" | "borderline" | "high" | "low";
export type RecordSource = "seed" | "upload" | "telegram";

export interface Patient {
  id: string;
  fullName: string;
  age: number | null;
  bloodType: string | null;
}

// A logged-in app user. Never includes password_hash.
export interface SafeUser {
  user_id: string;
  name: string;
  age: number | null;
  sex: string | null;
  medical_conditions: string | null;
  email: string;
  mobile_no: string;
  telegram_username: string | null;
  telegram_verified_until: string | null;
  created_at: string;
}

export interface Medication {
  id: string;
  documentId: string | null;
  name: string;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  userId?: string | null;
  isManual?: boolean;
  takenAt?: string | null;
  notes?: string | null;
  verificationStatus?: string | null;
  memberId?: string | null;
  genericSalt?: string | null;
  pillsRemaining?: number | null;
}

export interface LabResult {
  id: string;
  documentId: string;
  testName: string;
  value: string | null;
  unit: string | null;
  referenceRange: string | null;
  status: LabStatus | null;
  testDate: string | null; // YYYY-MM-DD
  memberId?: string | null;
}

export interface Document {
  id: string;
  patientId: string;
  documentType: DocumentType;
  title: string | null;
  documentDate: string | null; // YYYY-MM-DD
  doctorOrLabName: string | null;
  diagnosisOrSummary: string | null;
  imageUrl: string | null;
  rawText: string | null;
  extractedJson: Record<string, unknown> | null;
  confidenceNote: string | null;
  source: RecordSource;
  createdAt: string;
  userId?: string | null;
  memberId?: string | null;
  clinicalCodes?: unknown[] | null;
  followUpDate?: string | null;
  b2ObjectKey?: string | null;
  fileMimeType?: string | null;
  verificationStatus?: string | null;
  medications: Medication[];
  labResults: LabResult[];
}

// ---- Structured shape returned by /api/extract (Phase 2) ----
export interface ExtractedMedication {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  generic_salt?: string | null;
}

export interface ExtractedLabResult {
  test_name: string;
  value: string;
  unit: string;
  reference_range: string;
  status: LabStatus;
}

export interface ExtractedDocument {
  document_type: DocumentType;
  document_date: string | null;
  doctor_or_lab_name: string | null;
  has_doctor_signature: boolean;
  diagnosis_or_summary: string;
  medications: ExtractedMedication[];
  lab_results: ExtractedLabResult[];
  confidence_note: string;
  patient_name?: string | null;
  follow_up_date?: string | null;
  clinical_codes?: { system: "ICD-10" | "SNOMED-CT"; code: string; label: string }[] | null;
}

// ---- Payload for saving a new record (data layer) ----
export interface NewRecord {
  documentType: DocumentType;
  title?: string | null;
  documentDate?: string | null;
  doctorOrLabName?: string | null;
  diagnosisOrSummary?: string | null;
  imageUrl?: string | null;
  rawText?: string | null;
  extractedJson?: Record<string, unknown> | null;
  confidenceNote?: string | null;
  source: Exclude<RecordSource, "seed">;
  userId?: string | null;
  memberId?: string | null;
  clinicalCodes?: unknown[] | null;
  followUpDate?: string | null;
  b2ObjectKey?: string | null;
  fileMimeType?: string | null;
  verificationStatus?: string | null;
  medications: Omit<Medication, "id" | "documentId">[];
  labResults: Omit<LabResult, "id" | "documentId">[];
}
