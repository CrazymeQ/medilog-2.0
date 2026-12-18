"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HeartPulse, Loader2, LogIn } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed.");
        setBusy(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 fade-in">
      {/* Left 5 cols: deep clinical teal brand panel */}
      <div className="hidden lg:flex lg:col-span-5 bg-[#0B4F4A] text-white p-12 flex-col justify-between relative overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-teal-300/10 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-28 -right-24 w-[420px] h-[420px] rounded-full bg-emerald-400/10 blur-3xl pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-16">
            <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center border border-white/20 shadow-sm">
              <HeartPulse className="w-5 h-5 text-teal-100" />
            </div>
            <div>
              <span className="font-display font-bold text-xl tracking-tight block leading-none">
                MediLog
              </span>
              <span className="text-[11px] font-mono text-teal-200/75 tracking-wider uppercase">
                Vault 2.0 · 3D Atlas
              </span>
            </div>
          </div>

          <h1 className="font-display text-[38px] font-bold leading-[1.15] tracking-tight mb-5">
            Your family&apos;s health history, ready in 10 seconds.
          </h1>
          <p className="text-teal-100/80 text-[15px] leading-relaxed max-w-md mb-12">
            Snap any prescription or lab report—or forward it on Telegram. We organise
            medicines, vitals, and interactive 3D anatomical timelines into a calm,
            doctor-ready vault.
          </p>

          <div className="space-y-5">
            {[
              ["Zero pharmacy or ad clutter", "Purely a patient-owned vault. No ads, no data selling."],
              ["Human-verified AI extraction", "Low-confidence dosages are flagged before anything is locked."],
              ["DPDP Act 2023 controls", "Purpose-bound consent & one-click permanent record erasure."],
            ].map(([title, sub]) => (
              <div key={title} className="flex items-start gap-3.5">
                <div className="w-6 h-6 rounded-full bg-teal-400/20 border border-teal-300/30 flex items-center justify-center text-teal-200 mt-0.5 text-xs font-bold shrink-0">
                  ✓
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">{title}</p>
                  <p className="text-xs text-teal-100/70 mt-0.5">{sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 pt-8 border-t border-white/10 flex items-center justify-between text-xs text-teal-100/75">
          <span>AES-256 encrypted storage &amp; signed sessions</span>
          <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-white font-medium tracking-wide">
            India First
          </span>
        </div>
      </div>

      {/* Right 7 cols: auth form */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12 bg-[#F5F7F8]">
        <div className="w-full max-w-[440px]">
          <div className="flex lg:hidden items-center gap-2.5 mb-8">
            <div className="w-9 h-9 rounded-xl bg-[#0F766E] text-white flex items-center justify-center font-display font-bold">
              M
            </div>
            <span className="font-display font-bold text-xl text-slate-900">
              MediLog <span className="text-xs font-mono text-teal-700 font-medium">2.0</span>
            </span>
          </div>

          <div className="bg-white rounded-3xl p-8 sm:p-10 card-shadow border border-[#E2E8F0]">
            <div className="mb-8">
              <h2 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
                Welcome back
              </h2>
              <p className="text-sm text-[#64748B] mt-1.5">
                Sign in to access your 3D family health atlas.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label
                  htmlFor="identifier"
                  className="block text-[11px] font-semibold text-[#475569] uppercase tracking-wider mb-2"
                >
                  Email, User ID or Username
                </label>
                <input
                  id="identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@example.com or ML-XXXXXXXX"
                  autoComplete="username"
                  className="w-full h-12 px-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E] focus:bg-white transition"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-[11px] font-semibold text-[#475569] uppercase tracking-wider mb-2"
                >
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="w-full h-12 px-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E] focus:bg-white transition"
                />
              </div>

              {error && (
                <p className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy || !identifier || !password}
                className="w-full h-12 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] active:scale-[0.99] text-white font-semibold text-sm transition shadow-sm flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                {busy ? "Signing in…" : "Sign in to Vault"}
              </button>
            </form>

            <div className="mt-6 pt-6 border-t border-slate-100 text-center">
              <p className="text-xs text-[#64748B] leading-relaxed">
                Protected under{" "}
                <span className="font-medium text-[#0F172A]">DPDP Act 2023</span>{" "}
                purpose-bound consent.
                <br />
                New here?{" "}
                <Link
                  href="/register"
                  className="font-semibold text-[#0F766E] hover:underline"
                >
                  Create a family account
                </Link>
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#E2E8F0]" />
            <span className="text-xs text-[#94A3B8]">or</span>
            <div className="h-px flex-1 bg-[#E2E8F0]" />
          </div>

          <Link
            href="/demo"
            className="mt-4 flex w-full h-11 items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-medium text-[#475569] hover:bg-slate-50 transition"
          >
            Continue with Demo Patient (Rajan, 58)
          </Link>

          <p className="text-[11px] text-[#94A3B8] text-center mt-6">
            MediLog organizes clinical records for personal reference only and does not
            provide medical advice.
          </p>
        </div>
      </div>
    </div>
  );
}
