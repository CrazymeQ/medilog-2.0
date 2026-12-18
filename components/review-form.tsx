"use client";

import { useState } from "react";
import {
  AlertTriangle,
  FlaskConical,
  Pill,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type {
  DocumentType,
  ExtractedDocument,
  ExtractedLabResult,
  ExtractedMedication,
  LabStatus,
} from "@/lib/types";

const DOCUMENT_TYPES: DocumentType[] = ["prescription", "lab_report", "other"];
const LAB_STATUSES: LabStatus[] = ["normal", "borderline", "high", "low"];

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100";
const labelCls = "mb-1 block text-xs font-medium text-slate-500";

interface ReviewFormProps {
  imageUrl: string;
  initial: ExtractedDocument;
  saving: boolean;
  onConfirm: (edited: ExtractedDocument) => void;
  onCancel: () => void;
}

export default function ReviewForm({
  imageUrl,
  initial,
  saving,
  onConfirm,
  onCancel,
}: ReviewFormProps) {
  const [documentType, setDocumentType] = useState<DocumentType>(
    initial.document_type,
  );
  const [documentDate, setDocumentDate] = useState(initial.document_date ?? "");
  const [doctorOrLabName, setDoctorOrLabName] = useState(
    initial.doctor_or_lab_name ?? "",
  );
  const [hasDoctorSignature, setHasDoctorSignature] = useState(
    initial.has_doctor_signature ?? false,
  );
  const [summary, setSummary] = useState(initial.diagnosis_or_summary ?? "");
  const [medications, setMedications] = useState<ExtractedMedication[]>(
    initial.medications ?? [],
  );
  const [labResults, setLabResults] = useState<ExtractedLabResult[]>(
    initial.lab_results ?? [],
  );

  function updateMedication(
    index: number,
    patch: Partial<ExtractedMedication>,
  ) {
    setMedications((prev) =>
      prev.map((m, i) => (i === index ? { ...m, ...patch } : m)),
    );
  }

  function updateLab(index: number, patch: Partial<ExtractedLabResult>) {
    setLabResults((prev) =>
      prev.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    );
  }

  function handleConfirm() {
    onConfirm({
      document_type: documentType,
      document_date: documentDate.trim() || null,
      doctor_or_lab_name: doctorOrLabName.trim() || null,
      has_doctor_signature: hasDoctorSignature,
      diagnosis_or_summary: summary.trim(),
      medications,
      lab_results: labResults,
      confidence_note: initial.confidence_note,
    });
  }

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="mx-auto my-4 max-w-6xl rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Review extracted record
            </h2>
            <p className="text-sm text-slate-500">
              Verify and edit the AI draft before saving to the timeline.
            </p>
          </div>
          <button
            onClick={onCancel}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close review"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Disclaimer */}
        <div className="mx-6 mt-4 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <p className="text-sm text-amber-800">
            <span className="font-semibold">AI-extracted draft for review.</span>{" "}
            Please verify all details against the original document; this is not
            medical advice.
          </p>
        </div>

        {/* Split screen */}
        <div className="grid gap-6 p-6 md:grid-cols-2">
          {/* Left: image */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">
              Uploaded document
            </p>
            <img
              src={imageUrl}
              alt="Uploaded document"
              className="max-h-[70vh] w-full rounded-lg object-contain"
            />
          </div>

          {/* Right: editable form */}
          <div className="space-y-5">
            {/* Core fields */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Document type</label>
                <select
                  value={documentType}
                  onChange={(e) =>
                    setDocumentType(e.target.value as DocumentType)
                  }
                  className={inputCls}
                >
                  {DOCUMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace("_", " ")}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Document date</label>
                <input
                  type="date"
                  value={documentDate}
                  onChange={(e) => setDocumentDate(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Doctor / Lab name</label>
              <input
                type="text"
                value={doctorOrLabName}
                onChange={(e) => setDoctorOrLabName(e.target.value)}
                placeholder="e.g. Dr. Anitha Sharma, City Clinic"
                className={inputCls}
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={hasDoctorSignature}
                onChange={(e) => setHasDoctorSignature(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Doctor signature / stamp visible on document
            </label>

            <div>
              <label className={labelCls}>Diagnosis / Summary</label>
              <textarea
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                rows={2}
                placeholder="e.g. Type 2 Diabetes Mellitus"
                className={`${inputCls} resize-y`}
              />
            </div>

            {/* Medications */}
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <Pill className="h-4 w-4 text-blue-600" />
                  Medications ({medications.length})
                </h3>
                <button
                  onClick={() =>
                    setMedications((prev) => [
                      ...prev,
                      { name: "", dosage: "", frequency: "", duration: "" },
                    ])
                  }
                  className="flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>

              {medications.length === 0 ? (
                <p className="text-sm text-slate-400">
                  No medications extracted. Click “Add” to enter one.
                </p>
              ) : (
                <div className="space-y-3">
                  {medications.map((m, i) => (
                    <div
                      key={i}
                      className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="col-span-2">
                        <label className={labelCls}>Name</label>
                        <input
                          type="text"
                          value={m.name}
                          onChange={(e) =>
                            updateMedication(i, { name: e.target.value })
                          }
                          placeholder="Medicine name"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Dosage</label>
                        <input
                          type="text"
                          value={m.dosage}
                          onChange={(e) =>
                            updateMedication(i, { dosage: e.target.value })
                          }
                          placeholder="e.g. 500 mg"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Frequency</label>
                        <input
                          type="text"
                          value={m.frequency}
                          onChange={(e) =>
                            updateMedication(i, { frequency: e.target.value })
                          }
                          placeholder="e.g. Twice daily"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Duration</label>
                        <input
                          type="text"
                          value={m.duration}
                          onChange={(e) =>
                            updateMedication(i, { duration: e.target.value })
                          }
                          placeholder="e.g. 30 days"
                          className={inputCls}
                        />
                      </div>
                      <div className="flex items-end justify-end">
                        <button
                          onClick={() =>
                            setMedications((prev) =>
                              prev.filter((_, idx) => idx !== i),
                            )
                          }
                          className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          aria-label="Remove medication"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Lab results */}
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <FlaskConical className="h-4 w-4 text-blue-600" />
                  Lab results ({labResults.length})
                </h3>
                <button
                  onClick={() =>
                    setLabResults((prev) => [
                      ...prev,
                      {
                        test_name: "",
                        value: "",
                        unit: "",
                        reference_range: "",
                        status: "normal",
                      },
                    ])
                  }
                  className="flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>

              {labResults.length === 0 ? (
                <p className="text-sm text-slate-400">
                  No lab results extracted. Click “Add” to enter one.
                </p>
              ) : (
                <div className="space-y-3">
                  {labResults.map((l, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <div className="col-span-2">
                          <label className={labelCls}>Test name</label>
                          <input
                            type="text"
                            value={l.test_name}
                            onChange={(e) =>
                              updateLab(i, { test_name: e.target.value })
                            }
                            placeholder="e.g. HbA1c"
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Value</label>
                          <input
                            type="text"
                            value={l.value}
                            onChange={(e) =>
                              updateLab(i, { value: e.target.value })
                            }
                            placeholder="e.g. 7.2"
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Unit</label>
                          <input
                            type="text"
                            value={l.unit}
                            onChange={(e) =>
                              updateLab(i, { unit: e.target.value })
                            }
                            placeholder="e.g. %"
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Reference range</label>
                          <input
                            type="text"
                            value={l.reference_range}
                            onChange={(e) =>
                              updateLab(i, { reference_range: e.target.value })
                            }
                            placeholder="e.g. 4.0 – 5.6"
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Status</label>
                          <select
                            value={l.status}
                            onChange={(e) =>
                              updateLab(i, {
                                status: e.target.value as LabStatus,
                              })
                            }
                            className={inputCls}
                          >
                            {LAB_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="mt-2 flex justify-end">
                        <button
                          onClick={() =>
                            setLabResults((prev) =>
                              prev.filter((_, idx) => idx !== i),
                            )
                          }
                          className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          aria-label="Remove lab result"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
          <button
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving…" : "Confirm & Save to Timeline"}
          </button>
        </div>
      </div>
    </div>
  );
}
