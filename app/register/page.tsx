"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HeartPulse, Loader2, UserPlus } from "lucide-react";

const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100";
const labelCls = "mb-1 block text-sm font-medium text-slate-700";
const hintCls = "mt-1 block text-xs text-slate-400";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: "",
    age: "",
    sex: "",
    medical_conditions: "",
    email: "",
    mobile_no: "",
    telegram_username: "",
    password: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function update(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Registration failed.");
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
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
            <HeartPulse className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Create your account</h1>
            <p className="text-sm text-slate-500">MediLog 2.0</p>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div>
            <label className={labelCls}>Full Name</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              className={inputCls}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Age</label>
              <input
                type="number"
                value={form.age}
                onChange={(e) => update("age", e.target.value)}
                className={inputCls}
                min={0}
              />
            </div>
            <div>
              <label className={labelCls}>Sex</label>
              <select
                value={form.sex}
                onChange={(e) => update("sex", e.target.value)}
                className={inputCls}
              >
                <option value="">Select…</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelCls}>Physical / Medical Conditions (optional)</label>
            <input
              type="text"
              value={form.medical_conditions}
              onChange={(e) => update("medical_conditions", e.target.value)}
              className={inputCls}
              placeholder="e.g. Type 2 Diabetes, Hypertension"
            />
          </div>

          <div>
            <label className={labelCls}>Email Address</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
              className={inputCls}
              autoComplete="email"
              required
            />
          </div>

          <div>
            <label className={labelCls}>Mobile Number</label>
            <input
              type="tel"
              value={form.mobile_no}
              onChange={(e) => update("mobile_no", e.target.value)}
              className={inputCls}
              required
            />
            <span className={hintCls}>Family members can share a mobile number.</span>
          </div>

          <div>
            <label className={labelCls}>Telegram Username (optional)</label>
            <input
              type="text"
              value={form.telegram_username}
              onChange={(e) => update("telegram_username", e.target.value)}
              className={inputCls}
              placeholder="yourusername"
            />
            <span className={hintCls}>Without the @ symbol.</span>
          </div>

          <div>
            <label className={labelCls}>Password</label>
            <input
              type="password"
              value={form.password}
              onChange={(e) => update("password", e.target.value)}
              className={inputCls}
              autoComplete="new-password"
              required
              minLength={8}
            />
            <span className={hintCls}>At least 8 characters.</span>
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            {busy ? "Creating account…" : "Create Account"}
          </button>

          <p className="text-center text-sm text-slate-500">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-blue-600 hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}
