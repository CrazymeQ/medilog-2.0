'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { evaluateLabStatus, getLabBadgeClasses } from '@/lib/clinical-utils';

interface SharedReportViewProps {
  patientName: string;
  patientMeta?: {
    dob?: string | null;
    sex?: string | null;
    bloodGroup?: string | null;
    allergies?: string[];
    chronicConditions?: string[];
  };
  documents: any[];
  expired?: boolean;
  scope?: {
    type: 'snapshot' | 'full';
    sharedCount?: number;
    totalCount: number;
  };
}

export function SharedReportView({
  patientName,
  patientMeta,
  documents,
  expired = false,
  scope,
}: SharedReportViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | 'Lab Reports' | 'Prescriptions' | 'Other'>('All');

  const allLabs = useMemo(() => {
    const list: any[] = [];
    for (const doc of documents) {
      const labs = doc.labResults || doc.lab_results || [];
      for (const l of labs) {
        const status =
          l.status && ['normal', 'borderline', 'high', 'low'].includes(String(l.status).toLowerCase())
            ? String(l.status).toLowerCase()
            : evaluateLabStatus(l.value, l.refLow ?? l.ref_low, l.refHigh ?? l.ref_high);
        list.push({
          ...l,
          computedStatus: status,
          docDate: doc.documentDate || doc.document_date || doc.createdAt || doc.created_at || '',
        });
      }
    }
    return list;
  }, [documents]);

  const flaggedLabs = useMemo(() => {
    const flagged = allLabs.filter((l) => ['high', 'low', 'borderline'].includes(l.computedStatus));
    const latestByTest = new Map<string, any>();
    for (const lab of flagged) {
      const key = String(lab.testName || lab.test_name || lab.name || '').trim().toLowerCase();
      if (!key) continue;
      const existing = latestByTest.get(key);
      if (!existing || String(lab.docDate) > String(existing.docDate)) {
        latestByTest.set(key, lab);
      }
    }
    return Array.from(latestByTest.values());
  }, [allLabs]);

  const activeMeds = useMemo(() => {
    const map = new Map<string, any>();
    for (const doc of documents) {
      for (const m of doc.medications || []) {
        const key = (m.name || '').toLowerCase().trim();
        if (key && !map.has(key)) map.set(key, m);
      }
    }
    return Array.from(map.values());
  }, [documents]);

  const filteredDocs = useMemo(() => {
    return documents.filter((doc) => {
      const typeStr = String(doc.documentType || doc.document_type || '').toLowerCase();
      if (category === 'Lab Reports' && !typeStr.includes('lab')) return false;
      if (category === 'Prescriptions' && !typeStr.includes('presc') && !typeStr.includes('rx')) return false;
      if (category === 'Other' && (typeStr.includes('lab') || typeStr.includes('presc') || typeStr.includes('rx'))) return false;

      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const hay = JSON.stringify({
        title: doc.title || doc.fileName || doc.file_name,
        doctor: doc.doctorName || doc.provider_name,
        summary: doc.summary || doc.notes,
        meds: doc.medications,
        labs: doc.labResults || doc.lab_results,
      }).toLowerCase();
      return hay.includes(q);
    });
  }, [documents, category, search]);

  if (expired) {
    return (
      <div className="min-h-screen bg-[#F6F8F9] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-slate-200/70 shadow-sm text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-teal-50 text-[#0F766E] flex items-center justify-center mb-4 font-display font-bold text-lg">
            M
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900">Share link expired or unavailable</h1>
          <p className="text-sm text-slate-500 mt-2">
            Ask the patient to generate a fresh MediLog share link from their vault.
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center mt-6 h-11 px-5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-semibold transition"
          >
            Go to MediLog
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F8F9] text-[#0F172A] print:bg-white">
      {/* Sticky Glass Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200/80 print:static print:border-slate-300">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#0F766E] text-white flex items-center justify-center font-display font-bold text-sm">M</div>
            <span className="font-display font-bold text-slate-900">MediLog</span>
            <span className="px-2.5 py-0.5 rounded-full bg-teal-50 text-[#0F766E] border border-teal-200 text-[11px] font-semibold">
              Doctor View
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-slate-500">Read-only clinical snapshot</span>
            {scope && (
              <span className="hidden md:inline-flex px-2.5 py-1 rounded-full bg-[#F6F8F9] border border-slate-200 text-[11px] font-semibold text-[#0B4F4A] tabular">
                {scope.type === 'snapshot'
                  ? `Shared Snapshot · ${scope.sharedCount ?? documents.length} of ${scope.totalCount} reports`
                  : `Full History · ${scope.totalCount} reports`}
              </span>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="print:hidden h-9 px-3.5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold transition"
            >
              Print / Save PDF
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Reference Strip */}
        <div className="rounded-2xl bg-slate-100/90 border border-slate-200 px-4 py-2.5 text-xs text-slate-600">
          <strong className="text-slate-800">Reference only —</strong> Shared via MediLog. AI-extracted lab values and dosages should be verified against original attached documents.
        </div>

        {/* Patient Clinical Summary Card */}
        <section className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/70 shadow-sm overflow-hidden relative print:shadow-none print:border-slate-300">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-[#0B4F4A]" />
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Patient Summary</p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-0.5">{patientName}</h1>
              <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-slate-600 tabular">
                {patientMeta?.sex && <span className="px-2.5 py-1 rounded-full bg-slate-100">{patientMeta.sex}</span>}
                {patientMeta?.dob && <span className="px-2.5 py-1 rounded-full bg-slate-100">DOB: {patientMeta.dob}</span>}
                {patientMeta?.bloodGroup && (
                  <span className="px-2.5 py-1 rounded-full bg-teal-50 text-[#0F766E] font-semibold border border-teal-100">
                    Blood: {patientMeta.bloodGroup}
                  </span>
                )}
              </div>
            </div>
            <div className="text-right tabular">
              <p className="text-2xl font-display font-bold text-slate-900">{documents.length}</p>
              <p className="text-xs text-slate-500">Shared Reports</p>
            </div>
          </div>

          {((patientMeta?.allergies?.length ?? 0) > 0 || (patientMeta?.chronicConditions?.length ?? 0) > 0) && (
            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap gap-2">
              {patientMeta?.allergies?.map((a) => (
                <span key={a} className="px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                  Allergy: {a}
                </span>
              ))}
              {patientMeta?.chronicConditions?.map((c) => (
                <span key={c} className="px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                  {c}
                </span>
              ))}
            </div>
          )}
        </section>

        {/* At-a-Glance Clinical Highlights */}
        <section className="grid md:grid-cols-2 gap-6">
          {/* Flagged Labs */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200/70 shadow-sm print:shadow-none print:border-slate-300">
            <h2 className="font-display font-bold text-base text-slate-900 mb-3">Flagged & Borderline Labs</h2>
            {flaggedLabs.length === 0 ? (
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-xs font-medium text-emerald-800">
                All extracted lab values are within reference range.
              </div>
            ) : (
              <div className="space-y-2.5">
                {flaggedLabs.slice(0, 8).map((lab, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 last:border-0 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{lab.testName || lab.test_name || lab.name}</p>
                      <p className="text-[11px] text-slate-400 tabular">Ref: {lab.referenceRange || lab.reference_range || '—'}</p>
                    </div>
                    <div className="text-right tabular">
                      <span className="font-semibold text-slate-900 mr-2">
                        {lab.value} {lab.unit || ''}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${getLabBadgeClasses(lab.computedStatus)}`}>
                        {lab.computedStatus}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Medications */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200/70 shadow-sm print:shadow-none print:border-slate-300">
            <h2 className="font-display font-bold text-base text-slate-900 mb-3">Extracted Medications</h2>
            {activeMeds.length === 0 ? (
              <p className="text-xs text-slate-500">No medications recorded in the shared documents.</p>
            ) : (
              <div className="space-y-2.5">
                {activeMeds.slice(0, 8).map((m, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 last:border-0 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{m.name}</p>
                      {(m.genericSalt || m.generic_salt) && (
                        <p className="text-[11px] text-slate-400">{m.genericSalt || m.generic_salt}</p>
                      )}
                    </div>
                    <div className="text-right text-slate-600 tabular">
                      <p className="font-medium text-slate-800">{[m.dosage, m.frequency].filter(Boolean).join(' · ') || 'As directed'}</p>
                      {(m.timing || m.instructions) && <p className="text-[11px] text-slate-400">{m.timing || m.instructions}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Filter Bar */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(['All', 'Lab Reports', 'Prescriptions', 'Other'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                  category === cat
                    ? 'bg-[#0F766E] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter reports, tests, medicines…"
            className="h-9 w-full sm:w-64 px-3.5 rounded-xl bg-white border border-slate-200 text-xs focus:outline-none focus:border-[#0F766E]"
          />
        </div>

        {/* Chronological Reports Feed */}
        <section className="space-y-4">
          {filteredDocs.map((doc, idx) => {
            const labs = doc.labResults || doc.lab_results || [];
            const meds = doc.medications || [];
            const codes = doc.clinicalCodes || doc.clinical_codes || [];
            const dateStr = doc.documentDate || doc.document_date || doc.createdAt || doc.created_at || '';

            return (
              <article
                key={doc.id || idx}
                className="bg-white rounded-3xl p-6 border border-slate-200/70 shadow-sm break-inside-avoid print:shadow-none print:border-slate-300"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div>
                    <h3 className="font-display font-bold text-base text-slate-900">
                      {doc.title || doc.fileName || doc.file_name || 'Medical Report'}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 tabular">
                      {[dateStr ? String(dateStr).slice(0, 10) : null, doc.doctorName || doc.provider_name]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {(doc.documentType || doc.document_type) && (
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-medium">
                        {doc.documentType || doc.document_type}
                      </span>
                    )}
                    {doc.id && (
                      <a
                        href={`/api/documents/${doc.id}/file`}
                        target="_blank"
                        rel="noreferrer"
                        className="print:hidden px-3 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-[#0F766E] hover:bg-teal-50 transition"
                      >
                        View Original
                      </a>
                    )}
                  </div>
                </div>

                {codes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mb-4">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">AI-suggested:</span>
                    {codes.map((c: any, i: number) => (
                      <span key={i} className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium tabular">
                        {c.system} {c.code} · {c.label}
                      </span>
                    ))}
                  </div>
                )}

                {labs.length > 0 && (
                  <>
                    <div className="sm:hidden divide-y divide-slate-100 mb-4 border border-slate-100 rounded-2xl px-3">
                      {labs.map((l: any, i: number) => {
                        const st =
                          l.status && ['normal', 'borderline', 'high', 'low'].includes(String(l.status).toLowerCase())
                            ? String(l.status).toLowerCase()
                            : evaluateLabStatus(l.value, l.refLow ?? l.ref_low, l.refHigh ?? l.ref_high);
                        return (
                          <div key={i} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800 truncate">{l.testName || l.test_name || l.name}</p>
                              <p className="text-[11px] text-slate-400 tabular">Ref: {l.referenceRange || l.reference_range || '—'}</p>
                            </div>
                            <div className="text-right tabular shrink-0">
                              <p className="font-semibold text-slate-900">{l.value} {l.unit || ''}</p>
                              <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${getLabBadgeClasses(st as any)}`}>
                                {st}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="hidden sm:block overflow-x-auto mb-4">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                          <th className="py-2 pr-3 font-semibold">Test</th>
                          <th className="py-2 pr-3 font-semibold">Result</th>
                          <th className="py-2 pr-3 font-semibold">Reference</th>
                          <th className="py-2 font-semibold text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular">
                        {labs.map((l: any, i: number) => {
                          const st =
                            l.status && ['normal', 'borderline', 'high', 'low'].includes(String(l.status).toLowerCase())
                              ? String(l.status).toLowerCase()
                              : evaluateLabStatus(l.value, l.refLow ?? l.ref_low, l.refHigh ?? l.ref_high);
                          return (
                            <tr key={i}>
                              <td className="py-2 pr-3 font-medium text-slate-800">{l.testName || l.test_name || l.name}</td>
                              <td className="py-2 pr-3 font-semibold text-slate-900">{l.value} {l.unit || ''}</td>
                              <td className="py-2 pr-3 text-slate-500">{l.referenceRange || l.reference_range || '—'}</td>
                              <td className="py-2 text-right">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${getLabBadgeClasses(st as any)}`}>
                                  {st}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}

                {meds.length > 0 && (
                  <div className="mb-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Medications</p>
                    <div className="flex flex-wrap gap-2">
                      {meds.map((m: any, i: number) => (
                        <span key={i} className="px-3 py-1 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800">
                          <strong>{m.name}</strong> {[m.dosage, m.frequency].filter(Boolean).join(' · ')}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {(doc.summary || doc.notes) && (
                  <p className="text-xs text-slate-600 leading-relaxed bg-slate-50/70 rounded-2xl p-3.5 border border-slate-100">
                    {doc.summary || doc.notes}
                  </p>
                )}
              </article>
            );
          })}
        </section>
      </main>
    </div>
  );
}
