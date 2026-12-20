"use client";

import { useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, Loader2, Lock, Search, X } from "lucide-react";

const VALIDITY_OPTIONS = [
  { label: "15 min", minutes: 15 },
  { label: "1 hour", minutes: 60 },
  { label: "24 hours", minutes: 1440 },
  { label: "7 days", minutes: 10080 },
];

export interface ShareReportDoc {
  id: string;
  title?: string | null;
  fileName?: string | null;
  file_name?: string | null;
  documentType?: string | null;
  document_type?: string | null;
  documentDate?: string | null;
  document_date?: string | null;
  createdAt?: string | null;
  created_at?: string | null;
  doctorOrLabName?: string | null;
  doctorName?: string | null;
  diagnosisOrSummary?: string | null;
  summary?: string | null;
  notes?: string | null;
  status?: string | null;
  severity?: string | null;
  labResults?: any[];
  lab_results?: any[];
}

interface ShareModalProps {
  // Demo mode: share the fixed demo patient summary.
  patientId?: string;
  // Logged-in mode: create an expiring link via /api/share.
  userId?: string;
  // Active family member + their reports (logged-in selective picker).
  memberId?: string | null;
  documents?: ShareReportDoc[];
  onClose: () => void;
}

type ReportSeverity = "flagged" | "borderline" | "normal";

function getReportSeverity(doc: ShareReportDoc): ReportSeverity {
  const direct = String(doc?.status || doc?.severity || "").toLowerCase();
  if (["high", "low", "critical", "flagged"].includes(direct)) return "flagged";
  if (["borderline", "warning"].includes(direct)) return "borderline";
  const labs = Array.isArray(doc?.lab_results || doc?.labResults)
    ? doc.lab_results || doc.labResults || []
    : [];
  if (
    labs.some((l: any) =>
      ["high", "low", "critical", "flagged"].includes(String(l?.status || "").toLowerCase()),
    )
  ) {
    return "flagged";
  }
  if (
    labs.some((l: any) =>
      ["borderline", "warning"].includes(String(l?.status || "").toLowerCase()),
    )
  ) {
    return "borderline";
  }
  return "normal";
}

function getReportDateMs(doc: ShareReportDoc): number {
  const raw =
    doc?.documentDate ||
    doc?.document_date ||
    doc?.createdAt ||
    doc?.created_at;
  const ms = raw ? new Date(raw).getTime() : NaN;
  return Number.isNaN(ms) ? 0 : ms;
}

function formatDate(ms: number): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function docTitle(doc: ShareReportDoc): string {
  return (
    doc?.title ||
    doc?.fileName ||
    doc?.file_name ||
    doc?.diagnosisOrSummary ||
    doc?.summary ||
    "Medical Report"
  );
}

function isPrescription(doc: ShareReportDoc): boolean {
  const t = String(doc?.documentType || doc?.document_type || "").toLowerCase();
  return t.includes("presc") || t === "rx";
}

export default function ShareModal({
  patientId,
  userId,
  memberId,
  documents = [],
  onClose,
}: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [password, setPassword] = useState("");
  const [expiresInMinutes, setExpiresInMinutes] = useState(15);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [sharedCount, setSharedCount] = useState<number | null>(null);

  // Selective report picker state
  const [pickerMode, setPickerMode] = useState<"all" | "specific">("all");
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const docs = useMemo(() => {
    return [...documents]
      .map((doc) => ({
        doc,
        ms: getReportDateMs(doc),
        severity: getReportSeverity(doc),
      }))
      .sort((a, b) => b.ms - a.ms);
  }, [documents]);

  const searchableDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(({ doc }) => {
      const hay = [
        docTitle(doc),
        doc.doctorOrLabName,
        doc.doctorName,
        doc.diagnosisOrSummary,
        doc.summary,
        doc.notes,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [docs, search]);

  const selectedCount = useMemo(
    () => docs.filter(({ doc }) => selectedIds[doc.id]).length,
    [docs, selectedIds],
  );

  const effectiveCount = pickerMode === "all" ? docs.length : selectedCount;

  function toggleDoc(id: string) {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function selectMany(predicate: (item: { doc: ShareReportDoc; ms: number; severity: ReportSeverity }) => boolean) {
    const next: Record<string, boolean> = {};
    for (const item of docs) {
      if (predicate(item)) next[item.doc.id] = true;
    }
    setSelectedIds(next);
  }

  function selectAll() {
    selectMany(() => true);
  }

  function selectLastMonths(months: number) {
    const cutoff = Date.now() - months * 30 * 86400000;
    selectMany((item) => item.ms >= cutoff);
  }

  function selectFlagged() {
    selectMany((item) => item.severity !== "normal");
  }

  function clearSelection() {
    setSelectedIds({});
  }

  async function handleCreate() {
    if (userId && pickerMode === "specific" && selectedCount === 0) {
      setError("Select at least one report to share.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const chosenIds =
        pickerMode === "specific"
          ? docs.filter(({ doc }) => selectedIds[doc.id]).map(({ doc }) => doc.id)
          : null;

      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          password,
          expiresInMinutes,
          ...(memberId ? { memberId } : {}),
          ...(chosenIds ? { documentIds: chosenIds } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create share link.");
        setBusy(false);
        return;
      }
      setShareUrl(data.url);
      setExpiresAt(data.expires_at);
      setSharedCount(chosenIds ? chosenIds.length : null);
      setPassword("");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable — leave the field for manual copy
    }
  }

  function handleWhatsApp() {
    if (!shareUrl) return;
    const msg = `Hi Doctor, here is my MediLog read-only health summary: ${shareUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
  }

  const demoUrl = patientId ? `${origin}/share/${patientId}` : null;
  const finalUrl = (shareUrl ?? demoUrl) as string | null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200/80 shadow-2xl max-h-[92dvh] overflow-y-auto pb-safe">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 flex items-start justify-between gap-3 sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-slate-100">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
              Doctor Share
            </span>
            <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
              Share with Doctor
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Doctor scans the QR or opens the link — no app or login needed.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700 shrink-0"
            aria-label="Close share modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Logged-in flow: scope picker + password + validity */}
        {userId && !shareUrl && (
          <div className="p-6 space-y-4">
            {/* Report scope selector */}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                Which reports to share?
              </p>
              <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setPickerMode("all")}
                  className={`py-2 rounded-lg text-xs font-semibold transition ${
                    pickerMode === "all"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  All Reports ({docs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPickerMode("specific")}
                  className={`py-2 rounded-lg text-xs font-semibold transition ${
                    pickerMode === "specific"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  Choose Specific Reports
                </button>
              </div>

              {pickerMode === "specific" && (
                <div className="mt-3 rounded-2xl border border-teal-200/80 bg-teal-50/40 p-3 space-y-2.5">
                  {/* Quick selection chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: "Select All", fn: selectAll },
                      { label: "Last 6 Months", fn: () => selectLastMonths(6) },
                      { label: "Last 1 Year", fn: () => selectLastMonths(12) },
                      { label: "Flagged Only", fn: selectFlagged },
                      { label: "Clear", fn: clearSelection },
                    ].map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={chip.fn}
                        className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white border border-teal-200 text-[#0B4F4A] hover:bg-teal-50 transition"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>

                  {/* Search */}
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search reports by title, lab, or summary…"
                      className="w-full h-9 pl-9 pr-3 rounded-xl bg-white border border-slate-200 text-xs focus:outline-none focus:border-[#0F766E]"
                    />
                  </div>

                  {/* Scrollable checklist */}
                  <div className="max-h-64 overflow-y-auto rounded-xl bg-white border border-slate-200 divide-y divide-slate-100">
                    {searchableDocs.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-6">
                        {docs.length === 0
                          ? "No reports available for this profile yet."
                          : "No reports match your search."}
                      </p>
                    ) : (
                      searchableDocs.map(({ doc, ms, severity }) => {
                        const rx = isPrescription(doc);
                        const checked = Boolean(selectedIds[doc.id]);
                        return (
                          <label
                            key={doc.id}
                            className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition ${
                              checked ? "bg-teal-50/60" : "hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDoc(doc.id)}
                              className="h-4 w-4 accent-[#0F766E] shrink-0"
                            />
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                severity === "flagged"
                                  ? "bg-red-500"
                                  : severity === "borderline"
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                              }`}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs font-semibold text-slate-900 truncate">
                                {docTitle(doc)}
                              </span>
                              <span className="block text-[11px] text-slate-400 tabular">
                                {formatDate(ms)}
                              </span>
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                                rx
                                  ? "bg-slate-100 text-slate-600"
                                  : "bg-teal-50 text-[#0F766E]"
                              }`}
                            >
                              {rx ? "RX" : "LAB"}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>

                  {/* Live counter */}
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#0B4F4A] tabular">
                      Sharing {selectedCount} of {docs.length} reports
                    </span>
                    {selectedCount === 0 && (
                      <span className="text-[11px] font-semibold text-red-600">
                        Select at least one report
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Confirm your password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm focus:bg-white focus:border-[#0F766E] focus:outline-none transition"
                autoComplete="current-password"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Link valid for
              </label>
              <div className="grid grid-cols-4 gap-2">
                {VALIDITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.minutes}
                    type="button"
                    onClick={() => setExpiresInMinutes(opt.minutes)}
                    className={`h-9 rounded-xl px-2 text-xs font-semibold transition ${
                      expiresInMinutes === opt.minutes
                        ? "bg-[#0F766E] text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <p className="rounded-xl border border-red-500 bg-red-50/60 ring-2 ring-red-500/20 px-3 py-2 text-xs font-medium text-red-700">
                {error}
              </p>
            )}

            <button
              onClick={handleCreate}
              disabled={busy || !password || effectiveCount === 0}
              className="flex w-full h-11 items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#0D655E] disabled:opacity-50 transition"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              {busy ? "Creating link…" : "Generate Share Link"}
            </button>
          </div>
        )}

        {/* Generated link (logged-in) or demo link */}
        {finalUrl && (
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {shareUrl && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-[11px] font-semibold text-[#0B4F4A]">
                  {sharedCount !== null
                    ? `Includes ${sharedCount} selected report${sharedCount === 1 ? "" : "s"}`
                    : `All ${docs.length} report${docs.length === 1 ? "" : "s"}`}
                </span>
              )}
              {expiresAt && (
                <span className="text-[11px] text-slate-500 tabular">
                  Expires{" "}
                  {new Date(expiresAt).toLocaleString("en-IN", {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              )}
            </div>

            <div className="flex justify-center rounded-2xl bg-[#F6F8F9] border border-slate-200 p-6">
              <QRCodeSVG value={finalUrl} size={184} fgColor="#0B4F4A" />
            </div>

            <div className="flex items-center gap-2 rounded-xl bg-[#F6F8F9] border border-slate-200 p-2">
              <input
                readOnly
                value={finalUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full bg-transparent px-2 py-1 text-xs text-slate-600 focus:outline-none"
              />
              <button
                onClick={handleCopy}
                className="flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copied" : "Copy Link"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleWhatsApp}
                className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
              >
                WhatsApp
              </button>
              <a
                href={finalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 h-10 rounded-xl bg-[#0B4F4A] hover:bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center justify-center transition"
              >
                Open Doctor View →
              </a>
            </div>
          </div>
        )}

        <div className="px-6 pb-6">
          <button
            onClick={onClose}
            className="w-full h-10 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
