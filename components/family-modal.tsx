'use client';

import { useCallback, useEffect, useState } from 'react';

const RELATION_OPTIONS = ['Father', 'Mother', 'Spouse', 'Child', 'Sibling', 'Other'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-', 'Not sure'];
const SEX_OPTIONS = ['Male', 'Female', 'Other'];

export interface FamilyModalMember {
  id: string;
  name: string;
  relation: string;
  dob?: string | null;
  role?: string;
  linked?: boolean;
  reportCount?: number;
  invite?: {
    id: string;
    token: string;
    status: string;
    accessScope: string;
    expiresAt: string;
    daysLeft: number;
  } | null;
}

interface FamilyModalProps {
  familyCode: string | null;
  onClose: () => void;
  /** Called after a member is created or an invite changes, so the parent can refresh. */
  onChanged: () => Promise<void> | void;
  /** Called after a member is added so the parent can switch to the new profile. */
  onMemberAdded?: (memberId: string) => void;
  onToast?: (msg: string, kind?: 'success' | 'info' | 'error') => void;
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

function inviteUrlFromToken(token: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/join/${token}`;
}

function buildInviteMessage(name: string, url: string): string {
  const firstName = String(name || 'there').split(' ')[0];
  return `Hi ${firstName}, I've organised your medical reports on MediLog. Tap this private key link to set up your login and view your profile: ${url}`;
}

function fieldErrorClass(hasErr: boolean): string {
  return hasErr
    ? 'border-red-500 bg-red-50/60 ring-2 ring-red-500/20 focus:bg-white focus:border-red-500'
    : 'border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#0F766E]';
}

export function FamilyModal({
  familyCode,
  onClose,
  onChanged,
  onMemberAdded,
  onToast,
}: FamilyModalProps) {
  const [tab, setTab] = useState<'add' | 'keys'>('add');
  const [members, setMembers] = useState<FamilyModalMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  // Add-member form state
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('Father');
  const [bloodGroup, setBloodGroup] = useState('B+');
  const [dob, setDob] = useState('');
  const [sex, setSex] = useState('Male');
  const [mode, setMode] = useState<'invite' | 'managed'>('invite');
  const [pin, setPin] = useState('');
  const [accessScope, setAccessScope] = useState<'self_only' | 'family_member'>('self_only');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [lastInvite, setLastInvite] = useState<{
    url: string;
    memberName: string;
    relation: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadInvites = useCallback(async () => {
    setLoadingMembers(true);
    try {
      const res = await fetch('/api/family/invites');
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        family?: { familyCode?: string };
        members?: FamilyModalMember[];
      } | null;
      if (data?.members) setMembers(data.members);
    } catch {
      // silently keep existing list
    } finally {
      setLoadingMembers(false);
    }
  }, []);

  useEffect(() => {
    void loadInvites();
  }, [loadInvites]);

  function flashCopied(key: string) {
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  async function handleAddMember() {
    setFormError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Full name is required.');
      return;
    }
    if (mode === 'managed' && pin && !/^\d{4}$/.test(pin)) {
      setFormError('PIN must be exactly 4 digits (or leave blank).');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/family', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          relation,
          ...(dob ? { dob } : {}),
          ...(mode === 'managed' && pin ? { pin } : {}),
          ...(bloodGroup ? { bloodGroup } : {}),
          ...(sex ? { sex } : {}),
        }),
      });
      const created = (await res.json().catch(() => null)) as
        | { id?: string; name?: string; error?: string }
        | null;
      if (!res.ok || !created?.id) {
        setFormError(created?.error || 'Could not add family member.');
        return;
      }

      if (mode === 'invite') {
        const invRes = await fetch('/api/family/invites', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ memberId: created.id, accessScope }),
        });
        const invData = (await invRes.json().catch(() => null)) as
          | { inviteUrl?: string; error?: string }
          | null;
        if (!invRes.ok || !invData?.inviteUrl) {
          setFormError(invData?.error || 'Member added, but the profile key could not be generated.');
          await onChanged();
          return;
        }
        setLastInvite({
          url: invData.inviteUrl,
          memberName: trimmed,
          relation,
        });
        onToast?.(`${trimmed} added — unique profile key ready`, 'success');
      } else {
        onToast?.(`${trimmed} added to your vault`, 'success');
      }

      setName('');
      setDob('');
      setPin('');
      setLastInvite((prev) => (mode === 'invite' ? prev : null));
      onMemberAdded?.(created.id);
      await onChanged();
      await loadInvites();
    } catch {
      setFormError('Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function generateKey(member: FamilyModalMember) {
    setFormError(null);
    try {
      const res = await fetch('/api/family/invites', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ memberId: member.id, accessScope: 'self_only' }),
      });
      const data = (await res.json().catch(() => null)) as
        | { inviteUrl?: string; error?: string }
        | null;
      if (!res.ok || !data?.inviteUrl) {
        onToast?.(data?.error || 'Could not generate profile key.', 'error');
        return;
      }
      setLastInvite({
        url: data.inviteUrl,
        memberName: member.name,
        relation: member.relation,
      });
      setTab('add');
      onToast?.(`Profile key generated for ${member.name}`, 'success');
      await loadInvites();
    } catch {
      onToast?.('Could not generate profile key.', 'error');
    }
  }

  async function revokeInvite(member: FamilyModalMember) {
    if (!member.invite?.id) return;
    try {
      const res = await fetch(`/api/family/invites/${member.invite.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        onToast?.('Could not revoke invite.', 'error');
        return;
      }
      onToast?.(`Profile key revoked for ${member.name}`, 'success');
      await loadInvites();
    } catch {
      onToast?.('Could not revoke invite.', 'error');
    }
  }

  function handleWhatsApp(memberName: string, url: string) {
    const msg = buildInviteMessage(memberName, url);
    copyToClipboard(msg);
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    onToast?.(`WhatsApp message prepared for ${memberName}`, 'success');
  }

  function statusBadges(m: FamilyModalMember) {
    const isPending = !m.linked && m.invite && m.invite.status === 'pending';
    return (
      <>
        {m.role === 'admin' && (
          <span className="px-2 py-0.5 rounded-full bg-teal-50 text-[#0B4F4A] border border-teal-200 text-[10px] font-bold">
            Vault Admin
          </span>
        )}
        {m.role !== 'admin' && m.linked && (
          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
            ✓ Account Linked
          </span>
        )}
        {isPending && (
          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
            Key Sent · Expires in {m.invite?.daysLeft ?? 0} days
          </span>
        )}
        {!m.linked && !isPending && (
          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
            Not Linked Yet
          </span>
        )}
      </>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-[680px] max-h-[92dvh] overflow-y-auto pb-safe bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200/80 shadow-2xl">
        {/* Header */}
        <div className="px-6 sm:px-7 py-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-white to-teal-50/40 sticky top-0 z-10">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Family Profiles &amp; Unique Profile Keys
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Add a family member or share a private one-time key link bound directly to their profile.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {familyCode && (
              <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Family ID
                  </p>
                  <p className="text-xs font-mono font-bold text-[#0B4F4A]">{familyCode}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    copyToClipboard(familyCode);
                    flashCopied('family-code');
                    onToast?.(`Family ID ${familyCode} copied`, 'success');
                  }}
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700"
                >
                  {copiedKey === 'family-code' ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-6 sm:px-7 pt-4">
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('add')}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                tab === 'add'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              + Add New Member
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('keys');
                void loadInvites();
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                tab === 'keys'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Invite &amp; Manage Profile Keys
            </button>
          </div>
        </div>

        {/* TAB 1: ADD NEW MEMBER */}
        {tab === 'add' && (
          <div className="p-6 sm:p-7 space-y-5">
            {formError && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50/60 border border-red-500 ring-2 ring-red-500/20 text-red-700 text-xs font-medium">
                <span>{formError}</span>
              </div>
            )}

            {lastInvite && (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-900">
                    🔑 Unique Profile Key Ready for {lastInvite.memberName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLastInvite(null)}
                    className="text-[11px] text-emerald-700 hover:underline"
                  >
                    Dismiss
                  </button>
                </div>
                <p className="text-[11px] text-emerald-800">
                  Single-use key · Expires in 7 days · Opens only {lastInvite.memberName}&rsquo;s
                  profile after they set a login.
                </p>
                <div className="flex flex-wrap items-center gap-2 bg-white border border-emerald-200 rounded-xl p-2">
                  <code className="text-[11px] text-slate-700 flex-1 min-w-0 truncate px-1">
                    {lastInvite.url}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      copyToClipboard(lastInvite.url);
                      flashCopied('last-invite');
                      onToast?.('Unique profile key link copied', 'success');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-800"
                  >
                    {copiedKey === 'last-invite' ? 'Copied' : 'Copy Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleWhatsApp(lastInvite.memberName, lastInvite.url)}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-[11px] font-semibold text-white"
                  >
                    WhatsApp
                  </button>
                  <a
                    href={lastInvite.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-[#0B4F4A] hover:bg-[#0F766E] text-[11px] font-semibold text-white"
                  >
                    Open Link →
                  </a>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. Rajesh Sahu"
                  className={`w-full h-10 px-3 rounded-xl border ${fieldErrorClass(
                    Boolean(formError && !name.trim()),
                  )} text-sm focus:outline-none transition`}
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Relation
                </label>
                <select
                  value={relation}
                  onChange={(e) => setRelation(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:bg-white focus:border-[#0F766E] focus:outline-none"
                >
                  {RELATION_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Blood Group
                </label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:bg-white focus:border-[#0F766E] focus:outline-none"
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm tabular focus:bg-white focus:border-[#0F766E] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Biological Sex
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {SEX_OPTIONS.map((sx) => (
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
              </div>
            </div>

            {/* Usage mode cards */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                How will they use MediLog?
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setMode('invite')}
                  className={`text-left p-3.5 rounded-2xl border-2 transition ${
                    mode === 'invite'
                      ? 'border-[#0F766E] bg-teal-50/50'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900">
                    🔑 Create &amp; Generate Unique Key Link
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Send them a private link on WhatsApp to claim this exact profile on
                    their own phone.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('managed')}
                  className={`text-left p-3.5 rounded-2xl border-2 transition ${
                    mode === 'managed'
                      ? 'border-[#0F766E] bg-teal-50/50'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900">Manage on my account only</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Best for kids or parents without a separate login. Optionally lock with a
                    4-digit PIN.
                  </p>
                </button>
              </div>
            </div>

            {mode === 'invite' ? (
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-800">Access Scope for this Key</p>
                  <p className="text-[11px] text-slate-500">
                    Control what they see once they claim their profile.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setAccessScope('self_only')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold ${
                      accessScope === 'self_only'
                        ? 'bg-[#0B4F4A] text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    Own Profile Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccessScope('family_member')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold ${
                      accessScope === 'family_member'
                        ? 'bg-[#0B4F4A] text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    Shared Caregiver
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Optional 4-Digit Profile PIN
                </label>
                <input
                  type="password"
                  maxLength={4}
                  inputMode="numeric"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Leave blank for no PIN"
                  className="w-48 h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm tracking-widest focus:bg-white focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleAddMember()}
              disabled={busy}
              className="w-full h-11 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white text-sm font-semibold transition shadow-sm"
            >
              {busy
                ? 'Adding Member…'
                : mode === 'invite'
                ? 'Create Member & Generate Profile Key Link →'
                : 'Add Family Member →'}
            </button>
          </div>
        )}

        {/* TAB 2: INVITE & MANAGE PROFILE KEYS */}
        {tab === 'keys' && (
          <div className="p-6 sm:p-7 space-y-3">
            {loadingMembers && members.length === 0 && (
              <p className="text-xs text-slate-400 text-center py-6">Loading family profiles…</p>
            )}
            {!loadingMembers && members.length === 0 && (
              <p className="text-xs text-slate-400 text-center py-6">
                No family profiles yet. Add a member from the &ldquo;+ Add New Member&rdquo; tab.
              </p>
            )}
            {members.map((m) => {
              const isPending = !m.linked && m.invite && m.invite.status === 'pending';
              const inviteUrl = isPending && m.invite ? inviteUrlFromToken(m.invite.token) : '';
              const key = m.invite?.token || m.id;
              return (
                <div
                  key={m.id}
                  className="p-4 rounded-2xl border border-slate-200/90 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-slate-900">{m.name}</p>
                      <span className="text-[11px] text-slate-500">
                        {m.relation} · <span className="tabular">{m.reportCount ?? 0} reports</span>
                      </span>
                      {statusBadges(m)}
                    </div>
                    {isPending && (
                      <p className="text-[11px] font-mono text-slate-400 truncate mt-1">
                        {inviteUrl}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {m.role === 'admin' && (
                      <span className="text-[11px] text-slate-400 font-medium">Primary Owner</span>
                    )}
                    {m.role !== 'admin' && m.linked && (
                      <span className="text-[11px] text-emerald-700 font-medium">Active login</span>
                    )}
                    {!m.linked && !isPending && (
                      <button
                        type="button"
                        onClick={() => void generateKey(m)}
                        className="h-8 px-3 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-white text-[11px] font-semibold"
                      >
                        Generate Profile Key
                      </button>
                    )}
                    {isPending && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            copyToClipboard(inviteUrl);
                            flashCopied(key);
                            onToast?.(`Copied key link for ${m.name}`, 'success');
                          }}
                          className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold"
                        >
                          {copiedKey === key ? 'Copied' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleWhatsApp(m.name, inviteUrl)}
                          className="h-8 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold"
                        >
                          WhatsApp
                        </button>
                        <a
                          href={inviteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-2.5 rounded-lg bg-[#0B4F4A] hover:bg-[#0F766E] text-white text-[11px] font-semibold inline-flex items-center"
                        >
                          Open Link →
                        </a>
                        <button
                          type="button"
                          onClick={() => void revokeInvite(m)}
                          className="h-8 px-2.5 rounded-lg text-red-600 hover:bg-red-50 text-[11px] font-semibold"
                        >
                          Revoke
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default FamilyModal;
