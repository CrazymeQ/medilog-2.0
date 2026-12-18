"use client";

import { useMemo, useState } from "react";
import { FlaskConical, FileText, Pill, Search, Stethoscope } from "lucide-react";
import type { Document } from "@/lib/types";
import VerificationBadge from "./verification-badge";

type Filter = "all" | "prescription" | "lab_report";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "prescription", label: "Prescriptions" },
  { key: "lab_report", label: "Lab Reports" },
];

function typeBadge(documentType: Document["documentType"]) {
  if (documentType === "prescription") {
    return "bg-blue-100 text-blue-700";
  }
  if (documentType === "lab_report") {
    return "bg-violet-100 text-violet-700";
  }
  return "bg-slate-100 text-slate-600";
}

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

interface TimelineProps {
  documents: Document[];
  onSelect: (doc: Document) => void;
}

export default function Timeline({ documents, onSelect }: TimelineProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((doc) => {
      const matchesFilter = filter === "all" || doc.documentType === filter;
      if (!matchesFilter) return false;
      if (!q) return true;
      const haystack = [
        doc.title,
        doc.diagnosisOrSummary,
        doc.doctorOrLabName,
        ...doc.medications.map(
          (m) => `${m.name} ${m.dosage} ${m.frequency} ${m.duration}`,
        ),
        ...doc.labResults.map(
          (l) =>
            `${l.testName} ${l.value} ${l.unit} ${l.referenceRange} ${l.status}`,
        ),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [documents, filter, query]);

  return (
    <section className="mt-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-semibold text-slate-900">
          Health Timeline
        </h2>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search records, meds, tests…"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
        </div>
      </div>

      {/* Filter tabs */}
      <div className="mt-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const count =
            f.key === "all"
              ? documents.length
              : documents.filter((d) => d.documentType === f.key).length;
          return (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                filter === f.key
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {f.label}
              <span className="ml-1.5 text-xs opacity-60">{count}</span>
            </button>
          );
        })}
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm text-slate-500">
            {documents.length === 0
              ? "No record available"
              : query
                ? "No records match your search."
                : "No records in this category yet."}
          </p>
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {filtered.map((doc) => (
            <li key={doc.id}>
              <button
                onClick={() => onSelect(doc)}
                className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-200 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 rounded-lg bg-slate-100 p-2 text-slate-500">
                      {doc.documentType === "prescription" ? (
                        <Stethoscope className="h-4 w-4" />
                      ) : doc.documentType === "lab_report" ? (
                        <FlaskConical className="h-4 w-4" />
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <p className="font-medium text-slate-900">
                        {doc.title ?? doc.documentType}
                      </p>
                      <p className="text-sm text-slate-500">
                        {doc.doctorOrLabName} · {formatDate(doc.documentDate)}
                      </p>
                      {doc.diagnosisOrSummary && (
                        <p className="mt-1 text-sm text-slate-600">
                          {doc.diagnosisOrSummary}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {doc.medications.length > 0 && (
                          <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5">
                            <Pill className="h-3 w-3" />
                            {doc.medications.length} meds
                          </span>
                        )}
                        {doc.labResults.length > 0 && (
                          <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5">
                            <FlaskConical className="h-3 w-3" />
                            {doc.labResults.length} results
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium uppercase tracking-wide ${typeBadge(doc.documentType)}`}
                    >
                      {doc.documentType.replace("_", " ")}
                    </span>
                    <VerificationBadge status={doc.verificationStatus} />
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
