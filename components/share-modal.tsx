"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, Loader2, Lock, X } from "lucide-react";

const VALIDITY_OPTIONS = [
  { label: "15 min", minutes: 15 },
  { label: "1 hour", minutes: 60 },
  { label: "24 hours", minutes: 1440 },
  { label: "7 days", minutes: 10080 },
];

interface ShareModalProps {
  // Demo mode: share the fixed demo patient summary.
  patientId?: string;
  // Logged-in mode: create an expiring link via /api/share.
  userId?: string;
  onClose: () => void;
}

export default function ShareModal({ patientId, userId, onClose }: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [password, setPassword] = useState("");
  const [expiresInMinutes, setExpiresInMinutes] = useState(15);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  async function handleCreate() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password, expiresInMinutes }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create share link.");
        setBusy(false);
        return;
      }
      setShareUrl(data.url);
      setExpiresAt(data.expires_at);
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

  const demoUrl = patientId ? `${origin}/share/${patientId}` : null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl max-h-[90dvh] overflow-y-auto pb-safe">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Share with Doctor
            </h2>
            <p className="text-sm text-slate-500">
              Doctor scans the QR or opens the link — no app or login needed.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close share modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Logged-in flow: re-verify password + choose validity */}
        {userId && !shareUrl && (
          <div className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">
                Confirm your password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                autoComplete="current-password"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">
                Link valid for
              </label>
              <div className="grid grid-cols-4 gap-2">
                {VALIDITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.minutes}
                    type="button"
                    onClick={() => setExpiresInMinutes(opt.minutes)}
                    className={`rounded-lg px-2 py-1.5 text-xs font-medium ${
                      expiresInMinutes === opt.minutes
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}

            <button
              onClick={handleCreate}
              disabled={busy || !password}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              {busy ? "Creating link…" : "Create Share Link"}
            </button>
          </div>
        )}

        {/* Generated link (logged-in) or demo link */}
        {(shareUrl || demoUrl) && (
          <>
            <div className="mt-5 flex justify-center rounded-xl border border-slate-200 bg-white p-6">
              <QRCodeSVG value={(shareUrl ?? demoUrl) as string} size={192} fgColor="#0f172a" />
            </div>

            {expiresAt && (
              <p className="mt-3 text-center text-xs text-slate-500">
                Expires{" "}
                {new Date(expiresAt).toLocaleString("en-IN", {
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </p>
            )}

            <div className="mt-5 flex items-center gap-2">
              <input
                readOnly
                value={(shareUrl ?? demoUrl) as string}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600"
              />
              <button
                onClick={handleCopy}
                className="flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700"
              >
                {copied ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </>
        )}

        <button
          onClick={onClose}
          className="mt-5 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
        >
          Close
        </button>
      </div>
    </div>
  );
}
