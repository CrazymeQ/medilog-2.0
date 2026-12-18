"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Database,
  FileText,
  HeartPulse,
  Loader2,
  LogOut,
  Pill,
  Plus,
  RefreshCw,
  Share2,
  Upload,
  User,
  X,
} from "lucide-react";
import {
  getDocuments,
  getDocumentsForUser,
  getManualMedicationsForUser,
  getPatient,
  isSupabaseConfigured,
  resetDemoData,
  saveManualMedication,
  saveRecord,
} from "@/lib/data";
import Link from "next/link";
import { compressImage } from "@/lib/image";
import { computeVerificationStatus } from "@/lib/verification";
import type {
  Document,
  DocumentType,
  ExtractedDocument,
  Medication,
  Patient,
  SafeUser,
} from "@/lib/types";
import ReviewForm from "./review-form";
import Timeline from "./timeline";
import RecordModal from "./record-modal";
import LabTrendChart from "./lab-trend-chart";
import ShareModal from "./share-modal";
import ManualMedModal from "./manual-med-modal";
import VerificationBadge from "./verification-badge";

function deriveTitle(t: DocumentType): string {
  if (t === "prescription") return "Prescription";
  if (t === "lab_report") return "Lab Report";
  return "Document";
}

function formatDate(date: string | null): string {
  if (!date) return "—";
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function MediLogApp() {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [dataSource, setDataSource] = useState<"supabase" | "seed">("seed");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [reviewImage, setReviewImage] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExtractedDocument | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [selected, setSelected] = useState<Document | null>(null);
  const [showShare, setShowShare] = useState(false);

  const [currentUser, setCurrentUser] = useState<SafeUser | null>(null);
  const [uploadImage, setUploadImage] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);
  const [manualMeds, setManualMeds] = useState<Medication[]>([]);
  const [showManualMed, setShowManualMed] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchCurrentUser = useCallback(async (): Promise<SafeUser | null> => {
    try {
      const res = await fetch("/api/auth/me");
      if (!res.ok) return null;
      const data = (await res.json()) as { user?: SafeUser };
      return data.user ?? null;
    } catch {
      return null;
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const user = await fetchCurrentUser();
      setCurrentUser(user);
      setDataSource(isSupabaseConfigured() ? "supabase" : "seed");

      if (user) {
        // Authenticated: only the user's own records — never demo data.
        setPatient(null);
        const [docs, medsLog] = await Promise.all([
          getDocumentsForUser(user.user_id),
          getManualMedicationsForUser(user.user_id),
        ]);
        setDocuments(docs);
        setManualMeds(medsLog);
      } else {
        // Demo mode (logged out): Rajan's seeded records.
        const [p, docs] = await Promise.all([getPatient(), getDocuments()]);
        setPatient(p);
        setDocuments(docs);
        setManualMeds([]);
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }, [fetchCurrentUser]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeMedications = Array.from(
    new Set(documents.flatMap((d) => d.medications.map((m) => m.name))),
  ).filter(Boolean);

  const latestDate = documents.reduce<string | null>((acc, d) => {
    if (!d.documentDate) return acc;
    if (!acc) return d.documentDate;
    return d.documentDate > acc ? d.documentDate : acc;
  }, null);

  async function handleLoadDemo() {
    setLoading(true);
    setLoadError(null);
    try {
      const { patient: p, documents: d } = await resetDemoData();
      setPatient(p);
      setDocuments(d);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Failed to load demo data.");
    } finally {
      setLoading(false);
    }
  }

  async function handleFileSelected(file: File) {
    setExtractError(null);
    setExtracting(true);
    try {
      const { base64, mimeType } = await compressImage(file);
      const preview = `data:${mimeType};base64,${base64}`;
      setReviewImage(preview);
      setUploadImage({ base64, mimeType });

      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Extraction failed.");
      }
      setDraft(json as ExtractedDocument);
    } catch (e) {
      setExtractError(e instanceof Error ? e.message : "Extraction failed.");
      setReviewImage(null);
      setDraft(null);
      setUploadImage(null);
    } finally {
      setExtracting(false);
    }
  }

  async function handleConfirmSave(edited: ExtractedDocument) {
    setSaving(true);
    try {
      const saved = await saveRecord({
        documentType: edited.document_type,
        title: deriveTitle(edited.document_type),
        documentDate: edited.document_date,
        doctorOrLabName: edited.doctor_or_lab_name,
        diagnosisOrSummary: edited.diagnosis_or_summary,
        imageUrl: reviewImage,
        extractedJson: edited as unknown as Record<string, unknown>,
        confidenceNote: edited.confidence_note,
        source: "upload",
        userId: currentUser?.user_id ?? null,
        fileMimeType: uploadImage?.mimeType ?? null,
        verificationStatus: computeVerificationStatus(edited),
        medications: edited.medications.map((m) => ({
          name: m.name,
          dosage: m.dosage,
          frequency: m.frequency,
          duration: m.duration,
        })),
        labResults: edited.lab_results.map((l) => ({
          testName: l.test_name,
          value: l.value,
          unit: l.unit,
          referenceRange: l.reference_range,
          status: l.status,
          testDate: edited.document_date ?? null,
        })),
      });

      // When logged in, upload the original file to B2 and link its key.
      if (currentUser && uploadImage && saved.id) {
        try {
          const res = await fetch(`/api/documents/${saved.id}/file`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              imageBase64: uploadImage.base64,
              mimeType: uploadImage.mimeType,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as { b2_object_key?: string };
            saved.b2ObjectKey = data.b2_object_key;
          }
        } catch {
          // B2 upload is best-effort; the record is already saved.
        }
      }

      setDocuments((prev) => [saved, ...prev]);
      setDraft(null);
      setReviewImage(null);
      setUploadImage(null);
      setExtractError(null);
    } catch (e) {
      setExtractError(e instanceof Error ? e.message : "Failed to save record.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.href = "/login";
  }

  async function handleSaveManualMed(data: {
    name: string;
    dosage: string;
    takenAt: string;
    notes: string;
  }) {
    if (!currentUser) return;
    setManualSaving(true);
    try {
      const saved = await saveManualMedication({
        userId: currentUser.user_id,
        name: data.name,
        dosage: data.dosage || null,
        takenAt: new Date(data.takenAt).toISOString(),
        notes: data.notes || null,
      });
      setManualMeds((prev) => [saved, ...prev]);
      setShowManualMed(false);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Failed to save medicine log.");
    } finally {
      setManualSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Patient banner */}
        <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-700">
              <User className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                {currentUser
                  ? currentUser.name
                  : patient
                    ? `${patient.fullName}, ${patient.age}`
                    : "MediLog"}
              </h1>
              {currentUser ? (
                <p className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                  {currentUser.age != null && <span>Age {currentUser.age}</span>}
                  {currentUser.sex && <span>{currentUser.sex}</span>}
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-500">
                    {currentUser.user_id}
                  </span>
                  {currentUser.medical_conditions && (
                    <span className="flex items-center gap-1">
                      <HeartPulse className="h-4 w-4 text-rose-500" />
                      {currentUser.medical_conditions}
                    </span>
                  )}
                </p>
              ) : (
                <p className="flex items-center gap-2 text-sm text-slate-500">
                  <HeartPulse className="h-4 w-4 text-rose-500" />
                  Blood type {patient?.bloodType ?? "—"}
                  <span className="hidden text-slate-300 sm:inline">·</span>
                  <span className="flex items-center gap-1">
                    <Database className="h-3.5 w-3.5" />
                    Data source:{" "}
                    {dataSource === "supabase" ? "Supabase" : "Seeded demo data"}
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!currentUser && (
              <button
                onClick={handleLoadDemo}
                disabled={loading}
                className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw className="h-4 w-4" />
                Load Demo Patient (Rajan, 58)
              </button>
            )}
            <button
              onClick={() => {
                if (currentUser || patient) setShowShare(true);
              }}
              disabled={!currentUser && !patient}
              className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <Share2 className="h-4 w-4" />
              Share with Doctor
            </button>
            {currentUser && (
              <button
                onClick={() => setShowManualMed(true)}
                className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-4 w-4" />
                Log Medicine Taken
              </button>
            )}
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <Upload className="h-4 w-4" />
              Upload Document
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelected(file);
                e.target.value = "";
              }}
            />
          </div>
        </header>

        {/* Session / auth actions */}
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          {currentUser ? (
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                You&apos;re signed in
              </p>
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" />
                Logout
              </button>
            </div>
          ) : (
            <p className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
              Browsing demo mode.
              <Link href="/login" className="font-medium text-blue-600 hover:underline">
                Sign in
              </Link>
              <span className="text-slate-300">·</span>
              <Link href="/register" className="font-medium text-blue-600 hover:underline">
                Register
              </Link>
            </p>
          )}
        </section>

        {/* Error banner */}
        {(loadError || extractError) && (
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
            <p className="flex-1 text-sm text-red-700">
              {loadError ?? extractError}
            </p>
            <button
              onClick={() => {
                setLoadError(null);
                setExtractError(null);
              }}
              className="text-red-400 hover:text-red-600"
              aria-label="Dismiss error"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Summary cards */}
        <section className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">
                Active Medications
              </p>
              <Pill className="h-5 w-5 text-blue-500" />
            </div>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {loading ? "…" : activeMedications.length}
            </p>
            <p className="mt-1 truncate text-xs text-slate-400">
              {activeMedications.slice(0, 4).join(", ") ||
                "No medications recorded"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">
                Latest Record
              </p>
              <CalendarDays className="h-5 w-5 text-blue-500" />
            </div>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {loading ? "…" : formatDate(latestDate)}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Most recent document date
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">
                Total Records
              </p>
              <FileText className="h-5 w-5 text-blue-500" />
            </div>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {loading ? "…" : documents.length}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Prescriptions, lab reports & documents
            </p>
          </div>
        </section>

        {/* Lab trend chart */}
        {!loading && <LabTrendChart documents={documents} />}

        {/* Manually logged medicines */}
        {currentUser && manualMeds.length > 0 && (
          <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Pill className="h-4 w-4 text-blue-600" />
              Medicine Log
            </h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {manualMeds.map((m) => (
                <li
                  key={m.id}
                  className="flex items-start justify-between gap-3 py-2.5"
                >
                  <div>
                    <p className="font-medium text-slate-900">{m.name}</p>
                    <p className="text-sm text-slate-500">
                      {m.dosage ? `${m.dosage} · ` : ""}
                      Taken {m.takenAt ? formatDateTime(m.takenAt) : "—"}
                    </p>
                    {m.notes && (
                      <p className="mt-0.5 text-xs text-slate-500">{m.notes}</p>
                    )}
                  </div>
                  <VerificationBadge status={m.verificationStatus} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Timeline */}
        {loading ? (
          <div className="mt-12 flex items-center justify-center gap-2 text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="text-sm">Loading records…</span>
          </div>
        ) : (
          <Timeline documents={documents} onSelect={setSelected} />
        )}
      </div>

      {/* Extraction overlay */}
      {extracting && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-white px-10 py-8 shadow-2xl">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
            <p className="text-sm font-medium text-slate-700">
              Extracting with Gemini…
            </p>
            <p className="text-xs text-slate-400">
              This usually takes a few seconds
            </p>
          </div>
        </div>
      )}

      {/* Review overlay */}
      {draft && reviewImage && (
        <ReviewForm
          imageUrl={reviewImage}
          initial={draft}
          saving={saving}
          onConfirm={handleConfirmSave}
          onCancel={() => {
            setDraft(null);
            setReviewImage(null);
          }}
        />
      )}

      {/* Share with doctor modal */}
      {showShare && (currentUser || patient) && (
        <ShareModal
          userId={currentUser?.user_id}
          patientId={currentUser ? undefined : patient?.id}
          onClose={() => setShowShare(false)}
        />
      )}

      {/* Manual medicine log modal */}
      {showManualMed && (
        <ManualMedModal
          saving={manualSaving}
          onSave={handleSaveManualMed}
          onClose={() => setShowManualMed(false)}
        />
      )}

      {/* Record detail modal */}
      <RecordModal document={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
