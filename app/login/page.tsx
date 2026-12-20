'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'personal' | 'family'>('personal');

  // Personal login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Family ID login state
  const [familyCode, setFamilyCode] = useState('');
  const [pin, setPin] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handlePersonalLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const ident = email.trim();
    if (!ident || (!ident.includes('@') && !/^ML-/i.test(ident))) {
      setError('Enter a valid email address or User ID (e.g. ML-XXXXXXXX).');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: email.trim(), email: email.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Invalid email or password.');
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleFamilyLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!familyCode.trim()) {
      setError('Please enter your Family ID (e.g. MED-4829).');
      return;
    }
    if (!/^MED-[A-Z0-9]{4}$/.test(familyCode.trim().toUpperCase())) {
      setError('Family ID must look like MED-4829.');
      return;
    }
    if (pin && !/^\d{4}$/.test(pin)) {
      setError('PIN must be exactly 4 digits.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/family-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          familyCode: familyCode.trim().toUpperCase(),
          pin: pin.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not sign in with this Family ID.');
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-[100dvh] grid lg:grid-cols-12 bg-[#F6F8F9] text-[#0F172A]">
      {/* Left Brand & Trust Column */}
      <div className="hidden lg:flex lg:col-span-5 bg-[#0B4F4A] text-white p-12 flex-col justify-between relative overflow-hidden">
        <div className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-teal-400/10 blur-3xl pointer-events-none" />
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-14">
            <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center border border-white/20">
              <svg className="w-5 h-5 text-teal-100" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-3-3v6m-7 4h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <span className="font-display font-bold text-xl tracking-tight">MediLog</span>
          </div>

          <h1 className="font-display text-4xl font-bold leading-tight tracking-tight mb-5">
            Your family&rsquo;s health history, ready in 10 seconds.
          </h1>
          <p className="text-teal-100/85 text-base leading-relaxed max-w-md mb-10">
            Snap any prescription or lab report—or forward it on Telegram. We organise medicines, vitals, and trends into a calm, doctor-ready timeline.
          </p>

          <div className="space-y-4">
            {[
              { title: 'Zero pharmacy or ad clutter', desc: 'Purely a patient-owned vault. No ads, no data selling.' },
              { title: 'Human-verified AI extraction', desc: 'Low-confidence fields are flagged before anything is saved.' },
              { title: 'DPDP Act 2023 controls', desc: 'Purpose-bound consent & one-click permanent record erasure.' },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-3.5">
                <div className="w-6 h-6 rounded-full bg-teal-400/20 flex items-center justify-center text-teal-200 mt-0.5 text-xs font-bold shrink-0">
                  ✓
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">{item.title}</p>
                  <p className="text-xs text-teal-100/70">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 pt-8 border-t border-white/10 flex items-center justify-between text-xs text-teal-100/70">
          <span>Encrypted storage & signed sessions</span>
          <span className="px-2.5 py-1 rounded-full bg-white/10 text-white font-medium">India First</span>
        </div>
      </div>

      {/* Right Auth Form Column */}
      <div className="lg:col-span-7 flex items-center justify-center p-4 sm:p-12">
        <div className="w-full max-w-[440px]">
          {/* Mobile Logo */}
          <div className="flex lg:hidden items-center gap-2.5 mb-8">
            <div className="w-9 h-9 rounded-xl bg-[#0F766E] text-white flex items-center justify-center font-display font-bold">M</div>
            <span className="font-display font-bold text-xl text-slate-900">MediLog</span>
          </div>

          <div className="bg-white rounded-3xl p-6 sm:p-10 border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-8px_rgba(15,23,42,0.06)]">
            <div className="mb-6">
              <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Welcome back</h2>
              <p className="text-sm text-slate-500 mt-1">Sign in with your account or your shared Family ID.</p>
            </div>

            {/* Segmented Mode Switcher */}
            <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-2 gap-1 mb-6">
              <button
                type="button"
                onClick={() => { setMode('personal'); setError(null); }}
                className={`h-9 rounded-lg text-xs font-semibold transition ${
                  mode === 'personal'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Personal Login
              </button>
              <button
                type="button"
                onClick={() => { setMode('family'); setError(null); }}
                className={`h-9 rounded-lg text-xs font-semibold transition ${
                  mode === 'family'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Family ID
              </button>
            </div>

            {error && (
              <div className="mb-5 px-4 py-3 rounded-xl bg-red-50/60 border border-red-500 ring-2 ring-red-500/20 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {mode === 'personal' ? (
              <form onSubmit={handlePersonalLogin} className="space-y-4">
                <div>
                  <label htmlFor="email" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Email or Username
                  </label>
                  <input
                    id="email"
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-slate-50/60 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-[#0F766E] focus:bg-white transition"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="password" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Password
                    </label>
                  </div>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••"
                      className="w-full h-12 pl-4 pr-16 rounded-xl border border-slate-200 bg-slate-50/60 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-[#0F766E] focus:bg-white transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 hover:text-slate-800"
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white font-semibold text-sm transition shadow-sm flex items-center justify-center gap-2"
                >
                  {loading ? 'Signing in…' : 'Sign in to Vault'}
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </button>
              </form>
            ) : (
              <form onSubmit={handleFamilyLogin} className="space-y-4">
                <div>
                  <label htmlFor="family-code" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Family ID
                  </label>
                  <input
                    id="family-code"
                    type="text"
                    required
                    value={familyCode}
                    onChange={(e) => setFamilyCode(e.target.value.toUpperCase())}
                    placeholder="MED-4829"
                    className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-slate-50/60 text-slate-900 font-mono tracking-widest uppercase text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-[#0F766E] focus:bg-white transition"
                  />
                </div>

                <div>
                  <label htmlFor="family-pin" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    4-Digit Profile PIN <span className="text-slate-400 font-normal normal-case">(optional)</span>
                  </label>
                  <input
                    id="family-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-slate-50/60 text-slate-900 text-base tracking-[0.4em] tabular focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-[#0F766E] focus:bg-white transition"
                  />
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    Enter your PIN to jump straight to your profile, or leave blank for unlocked profiles.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white font-semibold text-sm transition shadow-sm flex items-center justify-center gap-2"
                >
                  {loading ? 'Verifying Family ID…' : 'Sign in with Family ID'}
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </button>
              </form>
            )}

            {/* Prominent Create Account Section */}
            <div className="mt-6 pt-5 border-t border-slate-100">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 text-center mb-3">
                New to MediLog?
              </p>
              <Link
                href="/signup"
                className="w-full h-11 rounded-xl border-2 border-[#0F766E]/25 bg-teal-50/40 hover:bg-teal-50 hover:border-[#0F766E] text-[#0F766E] font-semibold text-sm flex items-center justify-center gap-2 transition"
              >
                Create Account
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
              </Link>
              <div className="mt-3 text-center">
                <Link href="/demo" className="text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline">
                  Explore interactive demo without signing in
                </Link>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 text-center mt-5">
            MediLog organizes records for reference only and does not provide medical advice.
          </p>
        </div>
      </div>
    </div>
  );
}
