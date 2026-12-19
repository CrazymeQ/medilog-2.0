'use client';

import { useState } from 'react';
import { AskVaultBar } from '@/components/ask-vault-bar';

export interface MediLogMobileProps {
  members: any[];
  activeMemberId: string | null;
  activeMemberName: string;
  unlockedMemberIds: string[];
  onSelectMember: (member: any) => void;
  onOpenAddMember: () => void;
  onOpenUpload: () => void;
  onOpenShare: () => void;
  onExportExcel: () => void;
  onExportJson: () => void;
  onSignOut: () => void;
  documents: any[];
  medications: any[];
  labResults: any[];
  selectedOrgan: string | null;
  onSelectOrgan: (organ: string | null) => void;
  onOpenReport: (doc: any) => void;
}

const ORGANS = ['heart', 'lungs', 'liver', 'kidneys', 'brain', 'stomach', 'blood'];

export function MediLogMobile({
  members,
  activeMemberId,
  activeMemberName,
  unlockedMemberIds,
  onSelectMember,
  onOpenAddMember,
  onOpenUpload,
  onOpenShare,
  onExportExcel,
  onExportJson,
  onSignOut,
  documents,
  medications,
  labResults,
  selectedOrgan,
  onSelectOrgan,
  onOpenReport,
}: MediLogMobileProps) {
  const [tab, setTab] = useState<'home' | 'reports' | 'meds' | 'more'>('home');
  const [search, setSearch] = useState('');

  const filteredDocs = documents.filter((d) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return JSON.stringify({
      title: d.title || d.fileName || d.file_name,
      doctor: d.doctorName || d.provider_name,
      summary: d.summary || d.notes,
    })
      .toLowerCase()
      .includes(q);
  });

  return (
    <div className="min-h-[100dvh] bg-[#F6F8F9] text-[#0F172A] flex flex-col pb-24">
      {/* Compact Sticky Mobile Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80 px-4 pt-3 pb-2.5">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#0F766E] text-white flex items-center justify-center font-display font-bold text-xs">
              M
            </div>
            <span className="font-display font-bold text-base text-slate-900">MediLog</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenUpload}
              className="h-8 px-3 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
            >
              + Upload
            </button>
            <button
              type="button"
              onClick={onOpenShare}
              className="h-8 px-3 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold"
            >
              Share
            </button>
          </div>
        </div>

        {/* Horizontal Family Profile Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {members.map((m) => {
            const active = m.id === activeMemberId;
            const locked = m.has_pin && !unlockedMemberIds.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMember(m)}
                className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                  active
                    ? 'bg-[#0B4F4A] text-white border-[#0B4F4A]'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                {m.name} {locked ? '🔒' : ''}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onOpenAddMember}
            className="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap border border-dashed border-[#0F766E]/50 text-[#0F766E] bg-teal-50/40"
          >
            + Family
          </button>
        </div>
      </header>

      {/* Main Mobile Content */}
      <main className="flex-1 px-4 py-4 space-y-4">
        {tab === 'home' && (
          <>
            <AskVaultBar
              memberName={activeMemberName}
              documents={documents}
              medications={medications}
              labResults={labResults}
            />

            {/* Quick Stats */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-white rounded-2xl p-3 border border-slate-200/70">
                <p className="text-[10px] font-semibold uppercase text-slate-400">Reports</p>
                <p className="font-display text-xl font-bold text-slate-900 tabular mt-0.5">{documents.length}</p>
              </div>
              <div className="bg-white rounded-2xl p-3 border border-slate-200/70">
                <p className="text-[10px] font-semibold uppercase text-slate-400">Meds</p>
                <p className="font-display text-xl font-bold text-slate-900 tabular mt-0.5">{medications.length}</p>
              </div>
              <div className="bg-white rounded-2xl p-3 border border-slate-200/70">
                <p className="text-[10px] font-semibold uppercase text-slate-400">Labs</p>
                <p className="font-display text-xl font-bold text-slate-900 tabular mt-0.5">{labResults.length}</p>
              </div>
            </div>

            {/* Organ Filter Chips */}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Filter by Body System</p>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => onSelectOrgan(null)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border ${
                    !selectedOrgan ? 'bg-[#0F766E] text-white border-[#0F766E]' : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  All Body
                </button>
                {ORGANS.map((org) => (
                  <button
                    key={org}
                    type="button"
                    onClick={() => onSelectOrgan(selectedOrgan === org ? null : org)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold capitalize whitespace-nowrap border ${
                      selectedOrgan === org
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {org}
                  </button>
                ))}
              </div>
            </div>

            {/* Recent Reports */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-sm text-slate-900">Recent Records</h2>
                <button type="button" onClick={() => setTab('reports')} className="text-xs font-semibold text-[#0F766E]">
                  View all →
                </button>
              </div>
              {documents.slice(0, 5).map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onOpenReport(doc)}
                  className="w-full text-left bg-white rounded-2xl p-4 border border-slate-200/70 shadow-sm active:scale-[0.99] transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-sm text-slate-900 line-clamp-1">
                      {doc.title || doc.fileName || doc.file_name || 'Medical Report'}
                    </p>
                    <span className="text-[11px] text-slate-400 tabular shrink-0">
                      {String(doc.documentDate || doc.document_date || doc.createdAt || '').slice(0, 10)}
                    </span>
                  </div>
                  {(doc.doctorName || doc.provider_name) && (
                    <p className="text-xs text-slate-500 mt-0.5">{doc.doctorName || doc.provider_name}</p>
                  )}
                </button>
              ))}
              {documents.length === 0 && (
                <div className="bg-white rounded-2xl p-6 text-center border border-slate-200/70">
                  <p className="text-sm font-semibold text-slate-700">No reports yet</p>
                  <p className="text-xs text-slate-400 mt-1">Tap + Upload above to add a prescription or lab report.</p>
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'reports' && (
          <div className="space-y-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reports, doctors, notes…"
              className="w-full h-11 px-4 rounded-2xl bg-white border border-slate-200 text-base focus:outline-none focus:border-[#0F766E]"
            />
            {filteredDocs.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => onOpenReport(doc)}
                className="w-full text-left bg-white rounded-2xl p-4 border border-slate-200/70 shadow-sm"
              >
                <p className="font-semibold text-sm text-slate-900">
                  {doc.title || doc.fileName || doc.file_name || 'Medical Report'}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular">
                  {[String(doc.documentDate || doc.document_date || '').slice(0, 10), doc.doctorName || doc.provider_name]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </button>
            ))}
          </div>
        )}

        {tab === 'meds' && (
          <div className="space-y-2.5">
            <h2 className="font-display font-bold text-base text-slate-900">Medications</h2>
            {medications.length === 0 ? (
              <div className="bg-white rounded-2xl p-6 text-center border border-slate-200/70 text-xs text-slate-500">
                No medications recorded for {activeMemberName}.
              </div>
            ) : (
              medications.map((m, idx) => (
                <div key={m.id || idx} className="bg-white rounded-2xl p-4 border border-slate-200/70">
                  <p className="font-semibold text-sm text-slate-900">{m.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {[m.dosage, m.frequency, m.timing || m.instructions].filter(Boolean).join(' · ') || 'As directed'}
                  </p>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'more' && (
          <div className="space-y-3">
            <div className="bg-white rounded-2xl p-4 border border-slate-200/70 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Export & Share</p>
              <button
                type="button"
                onClick={onOpenShare}
                className="w-full h-11 rounded-xl bg-[#0F766E] text-white text-sm font-semibold"
              >
                Share Doctor View Link
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onExportExcel}
                  className="h-10 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  Export Excel
                </button>
                <button
                  type="button"
                  onClick={onExportJson}
                  className="h-10 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  Export JSON
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="w-full h-11 rounded-2xl border border-red-200 bg-white text-red-700 text-sm font-semibold"
            >
              Sign out
            </button>
          </div>
        )}
      </main>

      {/* Fixed Native-Style Bottom Tab Bar */}
      <nav className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 pb-[env(safe-area-inset-bottom,0px)]">
        <div className="grid grid-cols-4 h-16">
          {(
            [
              { id: 'home', label: 'Home' },
              { id: 'reports', label: 'Reports' },
              { id: 'meds', label: 'Meds' },
              { id: 'more', label: 'More' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center text-xs font-semibold transition ${
                tab === item.id ? 'text-[#0F766E]' : 'text-slate-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full mb-1 ${
                  tab === item.id ? 'bg-[#0F766E]' : 'bg-transparent'
                }`}
              />
              {item.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
