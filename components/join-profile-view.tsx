'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthTrustPanel } from '@/components/auth-trust-panel';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface InviteInfo {
  active?: boolean;
  inviterName?: string;
  familyName?: string;
  memberName?: string;
  relation?: string;
  bloodGroup?: string | null;
  reportCount?: number;
  accessScope?: 'self_only' | 'family_member';
  expiresAt?: string;
}

interface JoinProfileViewProps {
  token: string;
}

function fieldErrorClass(hasErr: boolean): string {
  return hasErr
    ? 'border-red-500 bg-red-50/60 ring-2 ring-red-500/20 focus:bg-white focus:border-red-500'
    : 'border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#0F766E]';
}

export function JoinProfileView({ token }: JoinProfileViewProps) {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [inactive, setInactive] = useState(false);

  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<'email' | 'password' | 'consent' | 'form', string>>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await fetch(`/api/invites/${encodeURIComponent(token)}`);
        const data = (await res.json().catch(() => null)) as InviteInfo | null;
        if (!alive) return;
        if (!res.ok || !data?.active) {
          setInactive(true);
        } else {
          setInfo(data);
        }
      } catch {
        if (alive) setInactive(true);
      } finally {
        if (alive) setLoading(false);
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, [token]);

  function clearError(field: 'email' | 'password' | 'consent' | 'form') {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function handleClaim() {
    const errs: Partial<Record<'email' | 'password' | 'consent', string>> = {};
    if (!EMAIL_REGEX.test(email.trim())) {
      errs.email = 'Please enter a valid email address.';
    }
    if (!password || password.length < 6) {
      errs.password = 'Password must be at least 6 characters.';
    }
    if (mode === 'new' && !consent) {
      errs.consent = 'Please accept the DPDP Act 2023 consent checkbox.';
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setBusy(true);
    try {
      const res = await fetch(`/api/invites/${encodeURIComponent(token)}/claim`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode,
          email: email.trim(),
          password,
          dpdpConsent: consent,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (res.status === 410) {
        setInactive(true);
        return;
      }
      if (!res.ok || !data?.ok) {
        setErrors({ form: data?.error || 'Could not claim this profile. Please try again.' });
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setErrors({ form: 'Something went wrong. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-[100dvh] grid lg:grid-cols-12 bg-[#F6F8F9] text-[#0F172A]">
        <AuthTrustPanel subtitle="Profile key links are single-use and expire automatically so your family’s medical history stays protected." />
        <section className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
          <div className="w-full max-w-[460px] bg-white rounded-3xl border border-slate-200/80 p-8 text-center text-sm text-slate-500">
            Verifying your Profile Key…
          </div>
        </section>
      </div>
    );
  }

  if (inactive || !info) {
    return (
      <div className="min-h-[100dvh] grid lg:grid-cols-12 bg-[#F6F8F9] text-[#0F172A]">
        <AuthTrustPanel subtitle="Profile key links are single-use and expire automatically so your family’s medical history stays protected." />
        <section className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
          <div className="w-full max-w-[460px] bg-white rounded-3xl border border-slate-200/80 p-8 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-12px_rgba(15,23,42,0.12)] text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 mx-auto flex items-center justify-center text-xl">
              🔒
            </div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              This Profile Key is no longer active
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              It was either already claimed, revoked by the family admin, or expired.
              Ask your family admin to generate a fresh link from{' '}
              <strong>+ Family</strong>.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <Link
                href="/login"
                className="h-10 px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold inline-flex items-center"
              >
                Go to Sign In
              </Link>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const memberName = info.memberName || 'Your';
  const firstName = memberName.split(' ')[0];
  const inviterName = info.inviterName || 'Your family admin';

  return (
    <div className="min-h-[100dvh] grid lg:grid-cols-12 bg-[#F6F8F9] text-[#0F172A]">
      <AuthTrustPanel
        subtitle={`${inviterName} already organised your health timeline. Set up your private login below to unlock your records securely.`}
      />

      <section className="lg:col-span-7 flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[480px] bg-white rounded-3xl border border-slate-200/80 p-8 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-12px_rgba(15,23,42,0.12)] space-y-5">
          {/* Verified Profile Key Banner */}
          <div className="p-4 rounded-2xl bg-teal-50/70 border border-teal-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#0B4F4A] text-white text-[10px] font-bold uppercase tracking-wider">
                🔑 Verified Profile Key
              </span>
              <span className="text-[11px] font-semibold text-[#0F766E] tabular">
                {info.reportCount ?? 0} reports ready
              </span>
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              {inviterName} shared your{' '}
              <span className="text-[#0F766E]">{memberName}</span> profile
            </h2>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              <strong>Privacy lock active:</strong> Zero medical records are shown until
              you claim this profile with your own password.{' '}
              {info.accessScope === 'self_only'
                ? 'Access is strictly scoped to your own profile.'
                : 'Includes shared caregiver access to the family vault.'}
            </p>
          </div>

          {/* Non-sensitive metadata chips */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
              Family: {info.familyName || 'Family Vault'}
            </span>
            {info.relation && (
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                Relation: {info.relation}
              </span>
            )}
            {info.bloodGroup && (
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                Blood: {info.bloodGroup}
              </span>
            )}
          </div>

          {/* New vs Existing toggle */}
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('new');
                setErrors({});
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                mode === 'new'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Set Up My Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('existing');
                setErrors({});
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                mode === 'existing'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              I Have an Account
            </button>
          </div>

          <div className="space-y-3.5">
            {errors.consent && (
              <div className="p-3 rounded-xl bg-red-50/60 border border-red-500 ring-2 ring-red-500/20 text-red-700 text-xs font-medium">
                {errors.consent}
              </div>
            )}
            {errors.form && (
              <div className="p-3 rounded-xl bg-red-50/60 border border-red-500 ring-2 ring-red-500/20 text-red-700 text-xs font-medium">
                {errors.form}
              </div>
            )}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Your Email *
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearError('email');
                }}
                placeholder="you@example.com"
                className={`w-full h-10 px-3.5 rounded-xl border ${fieldErrorClass(
                  Boolean(errors.email),
                )} text-sm focus:outline-none transition`}
              />
              {errors.email && (
                <p className="text-[11px] font-semibold text-red-600 mt-1">
                  {errors.email}
                </p>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                {mode === 'new' ? 'Create Password *' : 'Your Password *'}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearError('password');
                }}
                placeholder="••••••••"
                className={`w-full h-10 px-3.5 rounded-xl border ${fieldErrorClass(
                  Boolean(errors.password),
                )} text-sm focus:outline-none transition`}
              />
              {errors.password && (
                <p className="text-[11px] font-semibold text-red-600 mt-1">
                  {errors.password}
                </p>
              )}
            </div>

            {mode === 'new' && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => {
                    setConsent(e.target.checked);
                    clearError('consent');
                  }}
                  className="mt-0.5 accent-[#0F766E]"
                />
                <span>
                  I consent under the <strong>DPDP Act 2023</strong> to access my
                  encrypted health records and AI-extracted summaries on MediLog.
                </span>
              </label>
            )}

            <button
              type="button"
              onClick={handleClaim}
              disabled={busy}
              className="w-full h-11 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white text-sm font-semibold transition shadow-sm"
            >
              {busy
                ? 'Claiming Profile…'
                : `Claim ${firstName}’s Profile & Open Vault →`}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default JoinProfileView;
