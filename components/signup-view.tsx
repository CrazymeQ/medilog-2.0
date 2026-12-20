'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthTrustPanel } from '@/components/auth-trust-panel';

const ALLERGY_CHIPS = [
  'Penicillin / Sulfa',
  'NSAIDs / Aspirin',
  'Peanuts / Nuts',
  'Seafood',
  'Dust / Pollen',
  'Lactose',
];
const CONDITION_CHIPS = [
  'Diabetes',
  'Hypertension (BP)',
  'Thyroid',
  'Asthma',
  'High Cholesterol',
  'Migraine',
  'None',
];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-', 'Not sure'];
const RELATIONS = ['Father', 'Mother', 'Spouse', 'Child', 'Sibling', 'Other'];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

interface FamilyMatch {
  id: string;
  name: string;
  familyCode: string;
  adminName: string;
  unclaimedMembers: { id: string; name: string; relation: string; reportCount: number }[];
}

interface InitialMember {
  id: string;
  name: string;
  relation: string;
  inviteLink: boolean;
}

interface GeneratedInvite {
  token: string;
  url: string;
  memberId: string | null;
  memberName: string;
  relation: string;
}

type FieldErrors = Partial<
  Record<
    'familyCode' | 'fullName' | 'email' | 'mobile' | 'password' | 'step2' | 'step3',
    string
  >
>;

function passwordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: 'Enter a password', color: 'bg-slate-200' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const labels = ['Enter a password', 'Weak', 'Fair', 'Good', 'Strong'];
  const colors = ['bg-slate-200', 'bg-red-500', 'bg-amber-500', 'bg-teal-500', 'bg-emerald-600'];
  return { score, label: labels[score], color: colors[score] };
}

function fieldErrorClass(hasErr: boolean): string {
  return hasErr
    ? 'border-red-500 bg-red-50/60 ring-2 ring-red-500/20 focus:bg-white focus:border-red-500'
    : 'border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#0F766E]';
}

function copyToClipboard(text: string): void {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  } catch {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
  }
}

function buildInviteMessage(name: string, url: string): string {
  const firstName = String(name || 'there').split(' ')[0];
  return `Hi ${firstName}, I've organised your medical reports on MediLog. Tap this private key link to set up your login and view your profile: ${url}`;
}

export function SignupView() {
  const router = useRouter();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [mode, setMode] = useState<'fresh' | 'join'>('fresh');

  // Step 1 — account
  const [familyCode, setFamilyCode] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [matchedFamily, setMatchedFamily] = useState<FamilyMatch | null>(null);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [claimMemberId, setClaimMemberId] = useState<string>('new');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');

  // Step 2 — clinical baseline
  const [dob, setDob] = useState('');
  const [sex, setSex] = useState('');
  const [bloodGroup, setBloodGroup] = useState('Not sure');
  const [allergies, setAllergies] = useState<string[]>([]);
  const [customAllergy, setCustomAllergy] = useState('');
  const [conditions, setConditions] = useState<string[]>([]);
  const [dpdpVault, setDpdpVault] = useState(false);
  const [dpdpAi, setDpdpAi] = useState(false);

  // Step 3 — household quick-add
  const [initialMembers, setInitialMembers] = useState<InitialMember[]>([]);
  const [draftName, setDraftName] = useState('');
  const [draftRelation, setDraftRelation] = useState('Father');
  const [draftInviteLink, setDraftInviteLink] = useState(true);

  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [emailExists, setEmailExists] = useState(false);

  // Post-signup welcome
  const [completed, setCompleted] = useState<{
    familyCode: string;
    generatedInvites: GeneratedInvite[];
  } | null>(null);
  const [shareTarget, setShareTarget] = useState<GeneratedInvite | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const lookupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const totalSteps = mode === 'join' ? 2 : 3;
  const pwStats = passwordStrength(password);
  const customAllergies = useMemo(
    () => allergies.filter((a) => !ALLERGY_CHIPS.includes(a)),
    [allergies],
  );

  function clearError(field: keyof FieldErrors) {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function lookupFamily(codeRaw: string) {
    const code = codeRaw.trim().toUpperCase();
    setFamilyCode(code);
    clearError('familyCode');
    setLookupMessage(null);
    if (!code) {
      setMatchedFamily(null);
      return;
    }
    setLookupBusy(true);
    try {
      const res = await fetch(`/api/family/lookup?code=${encodeURIComponent(code)}`);
      const data = (await res.json().catch(() => null)) as
        | (FamilyMatch & { found?: boolean; family?: FamilyMatch; error?: string })
        | null;
      if (res.ok && data?.found && data.family) {
        setMatchedFamily({
          ...data.family,
          unclaimedMembers: data.unclaimedMembers || [],
        });
      } else {
        setMatchedFamily(null);
        if (code.length >= 6) {
          setLookupMessage(`No family found for ${code}. Please check the Family ID.`);
        }
      }
    } catch {
      setMatchedFamily(null);
    } finally {
      setLookupBusy(false);
    }
  }

  function handleFamilyCodeInput(val: string) {
    setFamilyCode(val.toUpperCase());
    clearError('familyCode');
    if (lookupTimer.current) clearTimeout(lookupTimer.current);
    const code = val.trim().toUpperCase();
    if (!code) {
      setMatchedFamily(null);
      setLookupMessage(null);
      return;
    }
    lookupTimer.current = setTimeout(() => {
      void lookupFamily(code);
    }, 450);
  }

  function selectClaimProfile(memberId: string) {
    setClaimMemberId(memberId);
    clearError('fullName');
    if (memberId !== 'new' && matchedFamily) {
      const m = matchedFamily.unclaimedMembers.find((x) => x.id === memberId);
      if (m) setFullName(m.name);
    }
  }

  function validateStep1(): boolean {
    const errs: FieldErrors = {};
    if (mode === 'join' && !matchedFamily) {
      errs.familyCode = 'Enter a valid Family ID (e.g. MED-4829).';
    }
    if (!fullName.trim() || fullName.trim().length < 2) {
      errs.fullName = 'Full name is required (at least 2 characters).';
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      errs.email = 'Please enter a valid email address (e.g. you@example.com).';
    }
    const cleanedMobile = mobile.replace(/[\s\-()]/g, '');
    if (cleanedMobile && !INDIAN_MOBILE_REGEX.test(cleanedMobile)) {
      errs.mobile =
        'Invalid mobile number. Enter a valid 10-digit number starting with 6–9.';
    }
    if (!password || password.length < 8) {
      errs.password = 'Password must be at least 8 characters long.';
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) return false;
    setStep(2);
    return true;
  }

  function validateStep2(): boolean {
    if (!dob || !sex) {
      setErrors({ step2: 'Please provide both Date of Birth and Biological Sex.' });
      return false;
    }
    if (!dpdpVault || !dpdpAi) {
      setErrors({
        step2: 'Please accept both DPDP Act 2023 consent checkboxes to continue.',
      });
      return false;
    }
    setErrors({});
    if (mode === 'join') {
      void submitSignup();
      return true;
    }
    setStep(3);
    return true;
  }

  function toggleAllergy(chip: string) {
    setAllergies((prev) =>
      prev.includes(chip) ? prev.filter((a) => a !== chip) : [...prev, chip],
    );
  }

  function addCustomAllergy() {
    const val = customAllergy.trim();
    if (!val) return;
    if (!allergies.includes(val)) setAllergies((prev) => [...prev, val]);
    setCustomAllergy('');
  }

  function removeCustomAllergy(idx: number) {
    const target = customAllergies[idx];
    if (target !== undefined) {
      setAllergies((prev) => prev.filter((a) => a !== target));
    }
  }

  function toggleCondition(chip: string) {
    if (chip === 'None') {
      setConditions((prev) => (prev.includes('None') ? [] : ['None']));
      return;
    }
    setConditions((prev) => {
      const filtered = prev.filter((c) => c !== 'None');
      return filtered.includes(chip)
        ? filtered.filter((c) => c !== chip)
        : [...filtered, chip];
    });
  }

  function addDraftMember() {
    const name = draftName.trim();
    if (!name) {
      setErrors({ step3: 'Please enter a name for the family member before adding.' });
      return;
    }
    setErrors({});
    setInitialMembers((prev) => [
      ...prev,
      {
        id: `init-${Date.now()}-${prev.length}`,
        name,
        relation: draftRelation,
        inviteLink: draftInviteLink,
      },
    ]);
    setDraftName('');
    setDraftRelation('Mother');
    setDraftInviteLink(true);
  }

  async function submitSignup() {
    setSubmitting(true);
    setSubmitError(null);
    setEmailExists(false);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode,
          familyCode: mode === 'join' ? familyCode.trim().toUpperCase() : undefined,
          claimMemberId: mode === 'join' ? claimMemberId : undefined,
          fullName: fullName.trim(),
          email: email.trim(),
          mobile: mobile.replace(/[\s\-()]/g, ''),
          password,
          dob,
          sex,
          bloodGroup,
          allergies,
          conditions,
          dpdpConsent: dpdpVault && dpdpAi,
          initialMembers: mode === 'fresh' ? initialMembers : [],
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        familyCode?: string;
        generatedInvites?: GeneratedInvite[];
      } | null;

      if (res.status === 409) {
        setEmailExists(true);
        setSubmitting(false);
        return;
      }
      if (!res.ok || !data?.ok) {
        setSubmitError(data?.error || 'Could not create account. Please try again.');
        setSubmitting(false);
        return;
      }

      const invites = data.generatedInvites || [];
      if (invites.length > 0) {
        setCompleted({ familyCode: data.familyCode || '', generatedInvites: invites });
      } else {
        router.push('/');
        router.refresh();
      }
    } catch {
      setSubmitError('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleCopyLink(invite: GeneratedInvite) {
    copyToClipboard(invite.url);
    setCopiedId(invite.memberId ?? invite.token);
    setTimeout(() => setCopiedId(null), 1800);
  }

  function handleShareAction(
    invite: GeneratedInvite,
    action: 'whatsapp' | 'message' | 'link' | 'system',
  ) {
    const msg = buildInviteMessage(invite.memberName, invite.url);
    if (action === 'whatsapp') {
      copyToClipboard(msg);
      window.open(
        `https://wa.me/?text=${encodeURIComponent(msg)}`,
        '_blank',
        'noopener,noreferrer',
      );
    } else if (action === 'message') {
      copyToClipboard(msg);
    } else if (action === 'link') {
      copyToClipboard(invite.url);
    } else if (action === 'system') {
      const shareData = { title: 'MediLog Private Profile Key', text: msg, url: invite.url };
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        navigator.share(shareData).catch(() => copyToClipboard(msg));
      } else {
        copyToClipboard(msg);
      }
    }
    setShareTarget(null);
  }

  // ---- Post-signup welcome screen with generated profile keys ----
  if (completed) {
    return (
      <div className="min-h-[100dvh] grid lg:grid-cols-12 bg-[#F6F8F9] text-[#0F172A]">
        <AuthTrustPanel subtitle="Your private vault is live. Share profile keys anytime so family members can view their own timelines." />
        <section className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
          <div className="w-full max-w-[540px] bg-white rounded-3xl border border-slate-200/80 p-8 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-12px_rgba(15,23,42,0.12)] space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center text-lg font-bold">
                ✓
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Welcome to MediLog, {fullName.trim().split(' ')[0] || 'there'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {completed.familyCode
                    ? `Your Family ID: ${completed.familyCode}`
                    : 'Your account is ready'}
                </p>
              </div>
            </div>

            {completed.generatedInvites.length > 0 && (
              <div className="rounded-2xl bg-teal-50/70 border border-teal-200 p-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-[#0B4F4A]">
                  Unique Profile Key Links Ready to Share
                </p>
                {completed.generatedInvites.map((invite) => (
                  <div
                    key={invite.token}
                    className="bg-white rounded-xl border border-teal-100 p-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900">
                        {invite.memberName}{' '}
                        <span className="text-slate-400 font-normal">
                          · {invite.relation}
                        </span>
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 truncate">
                        {invite.url}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyLink(invite)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700 transition"
                      >
                        {copiedId === (invite.memberId ?? invite.token) ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShareTarget(invite)}
                        className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-[11px] font-semibold text-white inline-flex items-center gap-1.5 shadow-sm transition"
                      >
                        Share Link
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  router.push('/');
                  router.refresh();
                }}
                className="flex-1 h-11 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-semibold transition"
              >
                Open My Vault →
              </button>
            </div>
          </div>
        </section>

        {shareTarget && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShareTarget(null);
            }}
          >
            <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-white to-teal-50/50">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
                    Private Profile Key
                  </span>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Share Link for {shareTarget.memberName}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShareTarget(null)}
                  className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>
              <div className="p-6 space-y-4">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Unique Single-Use Link
                  </p>
                  <p className="text-xs font-mono text-slate-700 break-all select-all">
                    {shareTarget.url}
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleShareAction(shareTarget, 'whatsapp')}
                    className="w-full h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-between transition shadow-sm"
                  >
                    <span>Share on WhatsApp</span>
                    <span className="text-[11px] opacity-85">Recommended →</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareAction(shareTarget, 'message')}
                    className="w-full h-10 px-4 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-[#0B4F4A] text-xs font-semibold flex items-center justify-between transition"
                  >
                    <span>Copy Invite Message</span>
                    <span className="text-[11px] text-[#0F766E]">Message + URL</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareAction(shareTarget, 'link')}
                    className="w-full h-10 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-between transition"
                  >
                    <span>Copy Direct Link</span>
                    <span className="text-[11px] text-slate-500">Raw URL</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareAction(shareTarget, 'system')}
                    className="w-full h-10 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-between transition"
                  >
                    <span>Share via System Sheet</span>
                    <span className="text-[11px] text-slate-400">Fallback</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] grid lg:grid-cols-12 bg-[#F6F8F9] text-[#0F172A]">
      <AuthTrustPanel subtitle="Every question we ask powers a real MediLog feature — age-adjusted lab flags, allergy warnings for doctors, and private family sharing." />

      <section className="lg:col-span-7 flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[560px] bg-white rounded-3xl border border-slate-200/80 p-7 sm:p-9 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-12px_rgba(15,23,42,0.12)]">
          {/* Step Header + Progress Bar */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E] tabular">
                Step {step} of {totalSteps}
              </span>
              <h2 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
                {step === 1
                  ? 'Create Account'
                  : step === 2
                  ? 'Your Clinical Baseline'
                  : 'Add Family Members (Optional)'}
              </h2>
            </div>
            <Link
              href="/login"
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 shrink-0"
            >
              Already have an account?
            </Link>
          </div>

          <div
            className={`grid ${totalSteps === 2 ? 'grid-cols-2' : 'grid-cols-3'} gap-2 mt-4 mb-6`}
          >
            {Array.from({ length: totalSteps }).map((_, i) => (
              <div
                key={i}
                className={`h-1.5 rounded-full transition-all ${
                  i < step ? 'bg-[#0F766E]' : 'bg-slate-200'
                }`}
              />
            ))}
          </div>

          {/* ===================== STEP 1 ===================== */}
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  How are you joining?
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('fresh');
                      setErrors({});
                    }}
                    className={`text-left p-3.5 rounded-2xl border-2 transition ${
                      mode === 'fresh'
                        ? 'border-[#0F766E] bg-teal-50/50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">Start Fresh</span>
                      <span
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          mode === 'fresh' ? 'border-[#0F766E]' : 'border-slate-300'
                        }`}
                      >
                        {mode === 'fresh' && (
                          <span className="w-2 h-2 rounded-full bg-[#0F766E]" />
                        )}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Create your personal account &amp; new family space.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMode('join');
                      setErrors({});
                    }}
                    className={`text-left p-3.5 rounded-2xl border-2 transition ${
                      mode === 'join'
                        ? 'border-[#0F766E] bg-teal-50/50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        Join Existing Family
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          mode === 'join' ? 'border-[#0F766E]' : 'border-slate-300'
                        }`}
                      >
                        {mode === 'join' && (
                          <span className="w-2 h-2 rounded-full bg-[#0F766E]" />
                        )}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Connect with a Family ID (e.g. MED-4829).
                    </p>
                  </button>
                </div>
              </div>

              {mode === 'join' && (
                <div
                  className={`p-4 rounded-2xl bg-slate-50 border ${
                    errors.familyCode ? 'border-red-300 bg-red-50/40' : 'border-slate-200'
                  } space-y-3`}
                >
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Enter Family ID
                    </label>
                    {lookupBusy && (
                      <span className="text-[11px] text-slate-400">Checking…</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={familyCode}
                    onChange={(e) => handleFamilyCodeInput(e.target.value)}
                    placeholder="e.g. MED-4829"
                    className={`w-full h-10 px-3.5 rounded-xl border ${fieldErrorClass(
                      Boolean(errors.familyCode),
                    )} font-mono text-sm uppercase focus:outline-none transition`}
                  />
                  {errors.familyCode && (
                    <p className="text-[11px] font-semibold text-red-600">
                      {errors.familyCode}
                    </p>
                  )}

                  {matchedFamily ? (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-emerald-900">
                          ✓ Found {matchedFamily.name}
                        </span>
                        <span className="text-[10px] text-emerald-700 font-medium">
                          Admin: {matchedFamily.adminName || 'Family admin'}
                        </span>
                      </div>
                      {matchedFamily.unclaimedMembers.length > 0 && (
                        <>
                          <p className="text-[11px] text-emerald-800">
                            Already have an unclaimed profile here? Select it to avoid
                            duplicates:
                          </p>
                          <div className="space-y-1.5">
                            {matchedFamily.unclaimedMembers.map((m) => (
                              <label
                                key={m.id}
                                className={`flex items-center justify-between p-2 rounded-lg bg-white border cursor-pointer ${
                                  claimMemberId === m.id
                                    ? 'border-[#0F766E] ring-2 ring-teal-500/15'
                                    : 'border-emerald-200/80'
                                }`}
                              >
                                <span className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                                  <input
                                    type="radio"
                                    name="claimProfile"
                                    checked={claimMemberId === m.id}
                                    onChange={() => selectClaimProfile(m.id)}
                                    className="accent-[#0F766E]"
                                  />
                                  {m.name}{' '}
                                  <span className="text-slate-400 font-normal">
                                    ({m.relation})
                                  </span>
                                </span>
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-[#0F766E] tabular">
                                  {m.reportCount} reports ready
                                </span>
                              </label>
                            ))}
                          </div>
                        </>
                      )}
                      <label
                        className={`flex items-center gap-2 p-2 rounded-lg bg-white border cursor-pointer text-xs font-medium text-slate-700 ${
                          claimMemberId === 'new'
                            ? 'border-[#0F766E] ring-2 ring-teal-500/15'
                            : 'border-slate-200'
                        }`}
                      >
                        <input
                          type="radio"
                          name="claimProfile"
                          checked={claimMemberId === 'new'}
                          onChange={() => selectClaimProfile('new')}
                          className="accent-[#0F766E]"
                        />
                        Create a new member profile in this family
                      </label>
                    </div>
                  ) : (
                    lookupMessage && (
                      <p className="text-[11px] font-semibold text-red-600">
                        {lookupMessage}
                      </p>
                    )
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      clearError('fullName');
                    }}
                    placeholder="e.g. Ayush Sahu"
                    className={`w-full h-10 px-3.5 rounded-xl border ${fieldErrorClass(
                      Boolean(errors.fullName),
                    )} text-sm focus:outline-none transition`}
                  />
                  {errors.fullName && (
                    <p className="text-[11px] font-semibold text-red-600 mt-1">
                      {errors.fullName}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Mobile{' '}
                    <span className="font-normal normal-case text-slate-400">
                      (optional · Doctor View)
                    </span>
                  </label>
                  <div className="flex">
                    <span
                      className={`h-10 px-2.5 inline-flex items-center rounded-l-xl border border-r-0 ${
                        errors.mobile
                          ? 'border-red-500 bg-red-50 text-red-700'
                          : 'border-slate-200 bg-slate-100 text-slate-600'
                      } text-xs font-semibold tabular`}
                    >
                      +91
                    </span>
                    <input
                      type="tel"
                      value={mobile}
                      onChange={(e) => {
                        setMobile(e.target.value);
                        clearError('mobile');
                      }}
                      placeholder="98765 43210"
                      className={`w-full h-10 px-3 rounded-r-xl border ${fieldErrorClass(
                        Boolean(errors.mobile),
                      )} text-sm tabular focus:outline-none transition`}
                    />
                  </div>
                  {errors.mobile && (
                    <p className="text-[11px] font-semibold text-red-600 mt-1">
                      {errors.mobile}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Email Address *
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
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Password *
                  </label>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {pwStats.label}
                  </span>
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearError('password');
                  }}
                  placeholder="Min. 8 characters with number & symbol"
                  className={`w-full h-10 px-3.5 rounded-xl border ${fieldErrorClass(
                    Boolean(errors.password),
                  )} text-sm focus:outline-none transition`}
                />
                {errors.password && (
                  <p className="text-[11px] font-semibold text-red-600 mt-1">
                    {errors.password}
                  </p>
                )}
                <div className="grid grid-cols-4 gap-1.5 mt-2">
                  {[1, 2, 3, 4].map((bar) => (
                    <div
                      key={bar}
                      className={`h-1 rounded-full transition-colors ${
                        pwStats.score >= bar ? pwStats.color : 'bg-slate-200'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={validateStep1}
                className="w-full h-11 mt-2 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-semibold transition shadow-sm"
              >
                Continue to Clinical Baseline →
              </button>
            </div>
          )}

          {/* ===================== STEP 2 ===================== */}
          {step === 2 && (
            <div className="space-y-4">
              {errors.step2 && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50/60 border border-red-500 ring-2 ring-red-500/20 text-red-700 text-xs font-medium">
                  <span>{errors.step2}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Date of Birth *
                  </label>
                  <input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm tabular focus:bg-white focus:border-[#0F766E] focus:outline-none"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Used for age-adjusted lab flags &amp; retest schedules.
                  </p>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Biological Sex *
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {['Male', 'Female', 'Other'].map((sx) => (
                      <button
                        key={sx}
                        type="button"
                        onClick={() => setSex(sx)}
                        className={`h-10 rounded-xl border text-xs font-semibold transition ${
                          sex === sx
                            ? 'border-[#0F766E] bg-teal-50 text-[#0B4F4A]'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {sx}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Calibrates Hemoglobin, Creatinine &amp; hormone ranges.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Blood Group{' '}
                  <span className="font-normal normal-case text-slate-400">
                    (shown in 10-sec Doctor View)
                  </span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {BLOOD_GROUPS.map((bg) => (
                    <button
                      key={bg}
                      type="button"
                      onClick={() => setBloodGroup(bg)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                        bloodGroup === bg
                          ? 'bg-[#0B4F4A] text-white border-[#0B4F4A]'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {bg}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Known Allergies{' '}
                  <span className="font-normal normal-case text-slate-400">
                    (red warning pills for doctors)
                  </span>
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {ALLERGY_CHIPS.map((a) => {
                    const active = allergies.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergy(a)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                          active
                            ? 'bg-red-50 text-red-700 border-red-300'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {a}
                      </button>
                    );
                  })}
                  {customAllergies.map((custom, idx) => (
                    <button
                      key={custom}
                      type="button"
                      onClick={() => removeCustomAllergy(idx)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-red-50 text-red-700 border-red-300"
                    >
                      ✓ {custom} ×
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customAllergy}
                    onChange={(e) => setCustomAllergy(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomAllergy();
                      }
                    }}
                    placeholder="Add custom drug or food allergy..."
                    className="flex-1 h-9 px-3 rounded-xl border border-slate-200 text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addCustomAllergy}
                    className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Existing Conditions{' '}
                  <span className="font-normal normal-case text-slate-400">
                    (personalises AI Health Pulse)
                  </span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {CONDITION_CHIPS.map((c) => {
                    const active = conditions.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => toggleCondition(c)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                          active
                            ? 'bg-teal-50 text-[#0B4F4A] border-[#0F766E]'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F6F8F9] border border-slate-200/80 space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  DPDP Act 2023 Consent
                </p>
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dpdpVault}
                    onChange={(e) => setDpdpVault(e.target.checked)}
                    className="mt-0.5 accent-[#0F766E]"
                  />
                  <span>
                    I consent to MediLog storing my encrypted health records. I can
                    permanently erase them anytime.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dpdpAi}
                    onChange={(e) => setDpdpAi(e.target.checked)}
                    className="mt-0.5 accent-[#0F766E]"
                  />
                  <span>
                    I consent to AI extraction of labs, medications, and trend summaries
                    from uploaded reports (for reference only).
                  </span>
                </label>
              </div>

              {submitError && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50/60 border border-red-500 ring-2 ring-red-500/20 text-red-700 text-xs font-medium">
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setErrors({});
                  }}
                  className="h-11 px-4 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={validateStep2}
                  disabled={submitting}
                  className="flex-1 h-11 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white text-sm font-semibold transition shadow-sm"
                >
                  {submitting
                    ? 'Creating Account…'
                    : mode === 'join'
                    ? 'Create Account & Join Family →'
                    : 'Continue to Family Setup →'}
                </button>
              </div>
            </div>
          )}

          {/* ===================== STEP 3 ===================== */}
          {step === 3 && (
            <div className="space-y-4">
              {errors.step3 && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50/60 border border-red-500 ring-2 ring-red-500/20 text-red-700 text-xs font-medium">
                  <span>{errors.step3}</span>
                </div>
              )}
              {submitError && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50/60 border border-red-500 ring-2 ring-red-500/20 text-red-700 text-xs font-medium">
                  <span>{submitError}</span>
                </div>
              )}
              <p className="text-xs text-slate-600 leading-relaxed">
                Managing reports for parents, spouse, or children? Add them now—we&rsquo;ll
                create their profiles and optionally generate a{' '}
                <strong>unique private key link</strong> for each person.
              </p>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="Name (e.g. Papa, Maa)"
                    className="sm:col-span-7 h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:border-[#0F766E] focus:outline-none"
                  />
                  <select
                    value={draftRelation}
                    onChange={(e) => setDraftRelation(e.target.value)}
                    className="sm:col-span-5 h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:border-[#0F766E] focus:outline-none"
                  >
                    {RELATIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftInviteLink}
                      onChange={(e) => setDraftInviteLink(e.target.checked)}
                      className="accent-[#0F766E]"
                    />
                    Generate unique profile key link
                  </label>
                  <button
                    type="button"
                    onClick={addDraftMember}
                    className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                  >
                    + Add Member
                  </button>
                </div>
              </div>

              {initialMembers.length > 0 ? (
                <div className="space-y-2">
                  {initialMembers.map((m, idx) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between p-3 rounded-xl bg-white border border-slate-200"
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          {m.name}{' '}
                          <span className="text-slate-400 font-normal">· {m.relation}</span>
                        </p>
                        <p className="text-[11px] text-[#0F766E]">
                          {m.inviteLink
                            ? '🔑 Unique profile key link will be generated'
                            : 'Managed on your account only'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setInitialMembers((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-xs text-slate-400 hover:text-red-600 font-semibold"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-4 rounded-2xl border border-dashed border-slate-200 text-xs text-slate-400">
                  No family members added yet — you can always add them from the Home
                  header later.
                </div>
              )}

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setStep(2);
                    setErrors({});
                  }}
                  className="h-11 px-4 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInitialMembers([]);
                    void submitSignup();
                  }}
                  disabled={submitting}
                  className="h-11 px-4 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold disabled:opacity-60"
                >
                  Skip for now
                </button>
                <button
                  type="button"
                  onClick={() => void submitSignup()}
                  disabled={submitting}
                  className="flex-1 h-11 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white text-sm font-semibold transition shadow-sm"
                >
                  {submitting ? 'Creating Account…' : 'Finish & Create Account →'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 409 Existing-account modal */}
      {emailExists && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-6 shadow-2xl space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center text-lg">
              !
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900">
                An account with this email already exists
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Sign in with your existing MediLog account instead, or use a different
                email address.
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setEmailExists(false)}
                className="flex-1 h-10 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold"
              >
                Use another email
              </button>
              <button
                type="button"
                onClick={() => router.push('/login')}
                className="flex-1 h-10 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold"
              >
                Sign In →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SignupView;
