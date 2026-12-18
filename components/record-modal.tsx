"use client";

import {
  ExternalLink,
  FlaskConical,
  Pill,
  Stethoscope,
  X,
} from "lucide-react";
import type { Document, LabStatus } from "@/lib/types";
import VerificationBadge from "./verification-badge";

function formatDate(date: string | null): string {
  if (!date) return "No date";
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

function statusBadge(status: LabStatus | null): string {
  switch (status) {
    case "high":
      return "bg-red-100 text-red-700";
    case "low":
      return "bg-blue-100 text-blue-700";
    case "borderline":
      return "bg-amber-100 text-amber-700";
    default:
      return "bg-emerald-100 text-emerald-700";
  }
}

interface RecordModalProps {
  document: Document | null;
  onClose: () => void;
}

export default function RecordModal({ document, onClose }: RecordModalProps) {
  if (!document) return null;

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="mx-auto my-4 max-w-2xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              {document.title ?? document.documentType}
              <VerificationBadge status={document.verificationStatus} />
            </h2>
            <p className="text-sm text-slate-500">
              {document.doctorOrLabName} · {formatDate(document.documentDate)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close record"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-6 p-6">
          {document.imageUrl && (
            <img
              src={document.imageUrl}
              alt="Document"
              className="max-h-72 w-full rounded-lg border border-slate-200 object-contain"
            />
          )}

          {document.b2ObjectKey && (
            <a
              href={`/api/documents/${document.id}/file`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-blue-600 hover:bg-blue-50"
            >
              <ExternalLink className="h-4 w-4" />
              View original file (stored privately)
            </a>
          )}

          {document.diagnosisOrSummary && (
            <div>
              <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">
                Diagnosis / Summary
              </h3>
              <p className="text-sm text-slate-700">
                {document.diagnosisOrSummary}
              </p>
            </div>
          )}

          {document.medications.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                <Pill className="h-4 w-4 text-blue-600" />
                Medications
              </h3>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {document.medications.map((m) => (
                  <li key={m.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium text-slate-900">{m.name}</p>
                        <p className="text-sm text-slate-500">
                          {[m.dosage, m.frequency, m.duration]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        {m.isManual && m.takenAt && (
                          <p className="mt-1 text-xs text-slate-500">
                            Taken {formatDateTime(m.takenAt)}
                            {m.notes ? ` · ${m.notes}` : ""}
                          </p>
                        )}
                      </div>
                      <VerificationBadge status={m.verificationStatus} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {document.labResults.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                <FlaskConical className="h-4 w-4 text-blue-600" />
                Lab Results
              </h3>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {document.labResults.map((l) => (
                  <li
                    key={l.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div>
                      <p className="font-medium text-slate-900">{l.testName}</p>
                      <p className="text-sm text-slate-500">
                        {l.value} {l.unit}
                        {l.referenceRange ? ` · ref ${l.referenceRange}` : ""}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusBadge(l.status)}`}
                    >
                      {l.status ?? "normal"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {document.confidenceNote && (
            <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-500">
              <span className="font-medium text-slate-600">
                Confidence note:{" "}
              </span>
              {document.confidenceNote}
            </div>
          )}

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Stethoscope className="h-3.5 w-3.5" />
            <span>
              Source:{" "}
              {document.source === "seed"
                ? "seeded demo record"
                : document.source === "telegram"
                  ? "Telegram bot"
                  : "uploaded document"}
            </span>
          </div>
        </div>

        <div className="border-t border-slate-200 px-6 py-4 text-right">
          <button
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
