'use client';

import { useState } from 'react';
import Link from 'next/link';

export interface SignupPayload {
  name: string;
  email: string;
  password: string;
  phone?: string;
  dob?: string;
  sex?: string;
  bloodGroup?: string;
  chronicConditions: string[];
  allergies: string[];
  consents: {
    storage: boolean;
    aiExtraction: boolean;
    reminders: boolean;
  };
}

interface SignupViewProps {
  onSubmit: (payload: SignupPayload) => Promise<{ ok: boolean; error?: string }>;
}

const CONDITION_CHIPS = [
  'Diabetes',
  'Hypertension',
  'Thyroid',
  'Asthma',
  'Heart Condition',
  'Drug Allergy',
];

const BLOOD_GROUPS = ['Unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: 'bg-slate-200' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-red-500' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: 'Good', color: 'bg-teal-500' };
  return { score: 4, label: 'Strong', color: 'bg-emerald-600' };
}

export function SignupView({ onSubmit }: SignupViewProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [dob, setDob] = useState('');
  const [sex, setSex] = useState('');
  const [bloodGroup, setBloodGroup] = useState('Unknown');
  const [conditions, setConditions] = useState<string[]>([]);
  const [allergyText, setAllergyText] = useState('');

  const [consentStorage, setConsentStorage] = useState(true);
  const [consentAi, setConsentAi] = useState(true);
  const [consentReminders, setConsentReminders] = useState(true);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const strength = getPasswordStrength(password);

  function toggleCondition(chip: string) {
    setConditions((prev) =>
      prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip]
    );
  }

  function handleNextStep(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError('Please enter your full name.');
    if (!email.trim() || !email.includes('@')) return setError('Please enter a valid email address.');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    setStep(2);
  }

  async function handleFinalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!consentStorage) {
      return setError('Encrypted storage consent is required to create your vault.');
    }

    setLoading(true);
    try {
      const allergies = allergyText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await onSubmit({
        name: name.trim(),
        email: email.trim(),
        password,
        phone: phone.trim() ? `+91${phone.replace(/\D/g, '').slice(-10)}` : undefined,
        dob: dob || undefined,
        sex: sex || undefined,
        bloodGroup: bloodGroup !== 'Unknown' ? bloodGroup : undefined,
        chronicConditions: conditions,
        allergies,
        consents: {
          storage: consentStorage,
          aiExtraction: consentAi,
          reminders: consentReminders,
        },
      });

      if (!res.ok) {
        setError(res.error || 'Could not create account. Please try again.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unexpected error while creating your vault.');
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
            One calm vault for your entire family&rsquo;s health.
          </h1>
          <p className="text-teal-100/85 text-base leading-relaxed max-w-md mb-10">
            Upload prescriptions or lab reports via web or Telegram. Built for 10-second doctor visits with zero clutter.
          </p>

          <div className="space-y-4">
            {[
              { title: 'Zero ads or pharmacy spam', desc: 'Purely a patient-owned encrypted vault. Never sold.' },
              { title: 'Family profiles with PIN locks', desc: 'Separate timelines for parents, spouse, and kids.' },
              { title: 'DPDP Act 2023 compliant', desc: 'Purpose-bound consent & one-click permanent erasure.' },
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
        <div className="w-full max-w-[480px]">
          {/* Mobile Logo */}
          <div className="flex lg:hidden items-center gap-2.5 mb-8">
            <div className="w-9 h-9 rounded-xl bg-[#0F766E] text-white flex items-center justify-center font-display font-bold">M</div>
            <span className="font-display font-bold text-xl text-slate-900">MediLog</span>
          </div>

          <div className="bg-white rounded-3xl p-6 sm:p-10 border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-8px_rgba(15,23,42,0.06)]">
            {/* 2-Step Progress Bar */}
            <div className="mb-6">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                <span className={step === 1 ? 'text-[#0F766E]' : 'text-slate-500'}>Step 1 · Account</span>
                <span className={step === 2 ? 'text-[#0F766E]' : 'text-slate-400'}>Step 2 · Health Profile & Consent</span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0F766E] rounded-full transition-all duration-300"
                  style={{ width: step === 1 ? '50%' : '100%' }}
                />
              </div>
            </div>

            {error && (
              <div className="mb-5 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {step === 1 ? (
              <form onSubmit={handleNextStep} className="space-y-4">
                <div className="mb-6">
                  <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Create your family vault</h2>
                  <p className="text-sm text-slate-500 mt-1">Takes under a minute. Free & private.</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ayush Sahu"
                    className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-slate-50/60 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-[#0F766E] focus:bg-white transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-slate-50/60 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-[#0F766E] focus:bg-white transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Mobile Number <span className="text-slate-400 font-normal normal-case">(optional)</span>
                  </label>
                  <div className="flex items-center h-12 rounded-xl border border-slate-200 bg-slate-50/60 focus-within:ring-2 focus-within:ring-teal-600/20 focus-within:border-[#0F766E] focus-within:bg-white transition overflow-hidden">
                    <span className="px-3.5 text-xs font-semibold text-slate-500 border-r border-slate-200 tabular">+91</span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="98765 43210"
                      className="flex-1 h-full px-3.5 bg-transparent text-slate-900 text-sm tabular focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">Password</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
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
                  {password.length > 0 && (
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex-1 grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((bar) => (
                          <div
                            key={bar}
                            className={`h-1 rounded-full transition-colors ${
                              bar <= strength.score ? strength.color : 'bg-slate-200'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-[11px] font-medium text-slate-500">{strength.label}</span>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full h-12 mt-2 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white font-semibold text-sm transition shadow-sm flex items-center justify-center gap-2"
                >
                  Continue to Health Profile
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </button>
              </form>
            ) : (
              <form onSubmit={handleFinalSubmit} className="space-y-4">
                <div className="mb-4">
                  <h2 className="font-display text-xl font-bold text-slate-900 tracking-tight">Clinical baseline & consent</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Helps tailor lab reference ranges & doctor summaries (optional — editable anytime).
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Date of Birth</label>
                    <input
                      type="date"
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50/60 text-slate-900 text-xs tabular focus:outline-none focus:border-[#0F766E] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Biological Sex</label>
                    <select
                      value={sex}
                      onChange={(e) => setSex(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50/60 text-slate-900 text-xs focus:outline-none focus:border-[#0F766E] focus:bg-white"
                    >
                      <option value="">Prefer not to say</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Blood Group</label>
                  <select
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50/60 text-slate-900 text-xs focus:outline-none focus:border-[#0F766E] focus:bg-white"
                  >
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Known Conditions / Flags <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {CONDITION_CHIPS.map((chip) => {
                      const active = conditions.includes(chip);
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => toggleCondition(chip)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                            active
                              ? 'bg-teal-50 border-[#0F766E] text-[#0F766E]'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          {chip}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Specific Allergies <span className="text-slate-400 font-normal">(comma-separated, optional)</span>
                  </label>
                  <input
                    type="text"
                    value={allergyText}
                    onChange={(e) => setAllergyText(e.target.value)}
                    placeholder="e.g. Penicillin, Sulfa drugs"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 text-slate-900 text-xs focus:outline-none focus:border-[#0F766E] focus:bg-white"
                  />
                </div>

                {/* DPDP Act 2023 Consent */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">DPDP Act 2023 Consent</p>
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentStorage}
                      onChange={(e) => setConsentStorage(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-[#0F766E]"
                    />
                    <span>I consent to encrypted storage of my family&rsquo;s health records. <strong className="text-slate-900">(Required)</strong></span>
                  </label>
                  <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentAi}
                      onChange={(e) => setConsentAi(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-[#0F766E]"
                    />
                    <span>Allow AI-assisted OCR extraction to organize prescriptions & lab reports.</span>
                  </label>
                  <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentReminders}
                      onChange={(e) => setConsentReminders(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-[#0F766E]"
                    />
                    <span>Enable medication & follow-up reminders.</span>
                  </label>
                </div>

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => { setError(null); setStep(1); }}
                    className="h-12 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition"
                  >
                    ← Back
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 h-12 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white font-semibold text-sm transition shadow-sm"
                  >
                    {loading ? 'Creating Vault…' : 'Create Health Vault'}
                  </button>
                </div>
              </form>
            )}

            <div className="mt-6 pt-5 border-t border-slate-100 text-center">
              <p className="text-xs text-slate-500">
                Already have a vault?{' '}
                <Link href="/login" className="font-semibold text-[#0F766E] hover:underline">
                  Sign in
                </Link>
              </p>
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
