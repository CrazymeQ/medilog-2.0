'use client';

import { useMemo, useRef, useState } from 'react';

export interface VisualPinTimelineProps {
  reports: any[];
  selectedOrgan?: string | null;
  selectedReportId?: string | null;
  onSelectReport: (report: any) => void;
  onOpenReport: (report: any) => void;
}

type SeverityFilter = 'all' | 'high' | 'borderline' | 'normal';
type DocTypeFilter = 'all' | 'lab_report' | 'prescription';
type TimeframeFilter = 'all' | '3y' | '1y';

const ORGAN_LABELS: Record<string, string> = {
  brain: 'Brain',
  heart: 'Heart',
  lungs: 'Lungs',
  liver_gi: 'Liver & GI',
  kidneys: 'Kidneys',
  msk: 'Bones / MSK',
  blood: 'Blood',
};

function getReportSeverity(doc: any): 'high' | 'borderline' | 'normal' {
  const direct = String(doc?.status || doc?.severity || '').toLowerCase();
  if (['high', 'low', 'critical', 'flagged'].includes(direct)) return 'high';
  if (['borderline', 'warning'].includes(direct)) return 'borderline';

  const labs = Array.isArray(doc?.lab_results || doc?.labResults)
    ? doc.lab_results || doc.labResults
    : [];
  if (
    labs.some((l: any) =>
      ['high', 'low', 'critical', 'flagged'].includes(String(l?.status || '').toLowerCase())
    )
  ) {
    return 'high';
  }
  if (
    labs.some((l: any) =>
      ['borderline', 'warning'].includes(String(l?.status || '').toLowerCase())
    )
  ) {
    return 'borderline';
  }
  return 'normal';
}

function getReportDateMs(doc: any): number {
  const raw =
    doc?.document_date ||
    doc?.documentDate ||
    doc?.date ||
    doc?.created_at ||
    doc?.createdAt;
  const ms = raw ? new Date(raw).getTime() : NaN;
  return Number.isNaN(ms) ? 0 : ms;
}

function getRenderableImageUrl(doc: any): string | null {
  const url = doc?.previewUrl || doc?.signedUrl || doc?.image_url || doc?.imageUrl;
  if (!url || typeof url !== 'string') return null;
  const mime = String(doc?.file_mime_type || doc?.fileMimeType || '').toLowerCase();
  if (mime.includes('pdf') || url.toLowerCase().split('?')[0].endsWith('.pdf')) {
    return null;
  }
  return url;
}

function cleanTitle(raw: any): string {
  return String(raw || 'Medical Report').replace(/^SEED\s*/i, '');
}

export function VisualPinTimeline({
  reports,
  selectedOrgan,
  selectedReportId,
  onSelectReport,
  onOpenReport,
}: VisualPinTimelineProps) {
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('all');
  const [typeFilter, setTypeFilter] = useState<DocTypeFilter>('all');
  const [timeframe, setTimeframe] = useState<TimeframeFilter>('all');
  const [brokenImgIds, setBrokenImgIds] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const enriched = useMemo(() => {
    return [...reports]
      .map((doc) => ({
        doc,
        ms: getReportDateMs(doc),
        severity: getReportSeverity(doc),
        docType: String(doc?.document_type || doc?.documentType || 'lab_report').toLowerCase(),
      }))
      .sort((a, b) => a.ms - b.ms);
  }, [reports]);

  const counts = useMemo(
    () => ({
      all: enriched.length,
      high: enriched.filter((e) => e.severity === 'high').length,
      borderline: enriched.filter((e) => e.severity === 'borderline').length,
      normal: enriched.filter((e) => e.severity === 'normal').length,
    }),
    [enriched]
  );

  const filtered = useMemo(() => {
    const nowMs = Date.now();
    return enriched.filter((item) => {
      if (severityFilter !== 'all' && item.severity !== severityFilter) return false;
      if (typeFilter !== 'all' && item.docType !== typeFilter) return false;
      if (timeframe !== 'all' && item.ms > 0) {
        const windowDays = timeframe === '1y' ? 365 : 365 * 3;
        if (nowMs - item.ms > windowDays * 86400000) return false;
      }
      return true;
    });
  }, [enriched, severityFilter, typeFilter, timeframe]);

  const activeItem = useMemo(() => {
    if (selectedReportId) {
      const match = filtered.find((f) => f.doc.id === selectedReportId);
      if (match) return match;
    }
    return filtered[filtered.length - 1] || null;
  }, [filtered, selectedReportId]);

  function scrollTrack(dir: -1 | 1) {
    scrollRef.current?.scrollBy({ left: dir * 240, behavior: 'smooth' });
  }

  return (
    <section className="bg-white rounded-3xl border border-slate-200/80 p-4 shadow-sm flex flex-col gap-3 min-w-0">
      {/* Top Toolbar: Title + Colour Filters + Type + Timeframe + Steppers */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <h2 className="font-display font-bold text-sm text-slate-900">Report Timeline</h2>
          {selectedOrgan && (
            <span className="px-2 py-0.5 rounded-full bg-teal-50 text-[#0F766E] text-[10px] font-semibold capitalize">
              {ORGAN_LABELS[selectedOrgan] || selectedOrgan}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Colour-Coded Severity Filters */}
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: 'All', dot: 'bg-slate-400', count: counts.all },
                { id: 'high', label: 'Flagged', dot: 'bg-red-500', count: counts.high },
                { id: 'borderline', label: 'Borderline', dot: 'bg-amber-500', count: counts.borderline },
                { id: 'normal', label: 'Normal', dot: 'bg-[#0F766E]', count: counts.normal },
              ] as const
            ).map((s) => {
              const active = severityFilter === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSeverityFilter(s.id)}
                  className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[11px] font-semibold border transition ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
                  <span>{s.label}</span>
                  <span className={`tabular text-[10px] ${active ? 'text-slate-300' : 'text-slate-400'}`}>
                    {s.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="h-4 w-px bg-slate-200 mx-0.5" />

          {/* Report Type Dropdown */}
          <select
            aria-label="Filter report type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as DocTypeFilter)}
            className="h-7 px-2 rounded-full bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-600 focus:outline-none focus:border-[#0F766E]"
          >
            <option value="all">All Types</option>
            <option value="lab_report">Lab Reports</option>
            <option value="prescription">Prescriptions</option>
          </select>

          {/* Timeframe Pills */}
          <div className="bg-slate-100 p-0.5 rounded-full inline-flex items-center">
            {(
              [
                { id: 'all', label: 'All 10Y' },
                { id: '3y', label: '3Y' },
                { id: '1y', label: '1Y' },
              ] as const
            ).map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTimeframe(tf.id)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition ${
                  timeframe === tf.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          {/* Horizontal Scroll Steppers */}
          <div className="flex items-center gap-1 ml-0.5">
            <button
              type="button"
              onClick={() => scrollTrack(-1)}
              className="w-6 h-6 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs inline-flex items-center justify-center"
              title="Scroll earlier"
            >
              ←
            </button>
            <button
              type="button"
              onClick={() => scrollTrack(1)}
              className="w-6 h-6 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs inline-flex items-center justify-center"
              title="Scroll newer"
            >
              →
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Scrollable Map-Pin Thumbnail Track */}
      <div className="relative min-h-[156px] flex items-center">
        {filtered.length === 0 ? (
          <div className="w-full text-center text-xs text-slate-400 py-8">
            No reports match this filter. Try switching back to{' '}
            <strong className="text-slate-600">All</strong>.
          </div>
        ) : (
          <div ref={scrollRef} className="w-full overflow-x-auto no-scrollbar py-2 px-1">
            <div className="relative inline-flex items-end gap-5 min-w-full px-3 pt-2 pb-1">
              {/* Continuous Gradient Timeline Rail */}
              <div className="absolute left-0 right-0 bottom-[38px] h-[2px] bg-gradient-to-r from-slate-200 via-teal-200 to-slate-200 rounded-full pointer-events-none" />

              {filtered.map((item) => {
                const { doc, ms, severity, docType } = item;
                const isSel = activeItem?.doc.id === doc.id;
                const imgUrl = !brokenImgIds[doc.id] ? getRenderableImageUrl(doc) : null;
                const isRx = docType === 'prescription';
                const isPdf = String(doc?.file_mime_type || doc?.fileMimeType || '')
                  .toLowerCase()
                  .includes('pdf');
                const dateLabel = ms
                  ? new Date(ms).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
                  : '—';

                const ringClass =
                  severity === 'high'
                    ? 'border-red-400 ring-red-500/20'
                    : severity === 'borderline'
                    ? 'border-amber-400 ring-amber-500/20'
                    : 'border-[#0F766E] ring-teal-500/20';

                const pointerColor =
                  severity === 'high'
                    ? 'bg-red-400'
                    : severity === 'borderline'
                    ? 'bg-amber-400'
                    : 'bg-[#0F766E]';

                const dotColor =
                  severity === 'high'
                    ? 'bg-red-500'
                    : severity === 'borderline'
                    ? 'bg-amber-500'
                    : 'bg-[#0F766E]';

                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onSelectReport(doc)}
                    onDoubleClick={() => onOpenReport(doc)}
                    className="group relative flex flex-col items-center shrink-0 w-[86px] focus:outline-none"
                  >
                    {/* Square Pin with Narrow Pointed Bottom */}
                    <div
                      className={`relative transition-all duration-200 ${
                        isSel ? '-translate-y-1.5 scale-105' : 'group-hover:-translate-y-1'
                      }`}
                    >
                      <div
                        className={`w-16 h-16 rounded-2xl border-2 bg-gradient-to-b from-slate-50 to-white overflow-hidden shadow-md flex flex-col justify-between relative z-10 ${ringClass} ${
                          isSel ? 'ring-4 shadow-lg' : ''
                        }`}
                      >
                        {imgUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={imgUrl}
                            alt={cleanTitle(doc.title)}
                            onError={() =>
                              setBrokenImgIds((prev) => ({ ...prev, [doc.id]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col justify-between p-1.5">
                            <div className="flex items-center justify-between">
                              <span
                                className={`px-1 py-0.5 rounded text-[8px] font-bold uppercase leading-none ${
                                  isRx
                                    ? 'bg-indigo-100 text-indigo-700'
                                    : 'bg-teal-100 text-[#0F766E]'
                                }`}
                              >
                                {isRx ? 'RX' : 'LAB'}
                              </span>
                              <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                            </div>
                            <div className="space-y-1 px-0.5">
                              {isRx ? (
                                <>
                                  <div className="text-[11px] font-serif font-bold text-indigo-400 leading-none text-left">
                                    ℞
                                  </div>
                                  <div className="h-1 w-4/5 rounded bg-slate-200" />
                                </>
                              ) : (
                                <>
                                  <div className="h-1 w-full rounded bg-slate-200" />
                                  <div className="h-1 w-4/5 rounded bg-slate-200" />
                                  <div className="h-1 w-3/5 rounded bg-slate-100" />
                                </>
                              )}
                            </div>
                            <span className="text-[8px] font-semibold text-slate-400 uppercase tracking-tight text-left leading-none">
                              {isPdf ? 'PDF' : isRx ? 'IMG' : 'DOC'}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Narrow Downward Point */}
                      <div
                        className={`w-3 h-3 rotate-45 mx-auto -mt-1.5 relative z-0 rounded-[2px] ${pointerColor}`}
                      />
                    </div>

                    {/* Rail Anchor Dot */}
                    <span
                      className={`mt-1.5 w-2.5 h-2.5 rounded-full border-2 border-white shadow-sm relative z-10 ${dotColor} ${
                        isSel ? 'scale-125' : ''
                      }`}
                    />

                    {/* Date & Short Label */}
                    <span className="mt-1 text-[10px] font-bold text-slate-700 tabular leading-tight">
                      {dateLabel}
                    </span>
                    <span className="text-[9px] text-slate-400 truncate w-full text-center leading-tight">
                      {cleanTitle(doc.title || doc.file_name || doc.fileName)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Selected Pin Clear Description Footer Strip */}
      {activeItem && (
        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                  activeItem.severity === 'high'
                    ? 'bg-red-50 text-red-700 border border-red-200'
                    : activeItem.severity === 'borderline'
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                }`}
              >
                {activeItem.severity === 'high' ? 'Flagged' : activeItem.severity}
              </span>
              <p className="text-xs font-semibold text-slate-900 truncate">
                {cleanTitle(activeItem.doc.title || activeItem.doc.file_name || activeItem.doc.fileName)}
              </p>
              {activeItem.ms > 0 && (
                <span className="text-[11px] text-slate-400 tabular shrink-0">
                  {new Date(activeItem.ms).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              )}
              {(activeItem.doc.doctor_or_lab_name || activeItem.doc.doctorOrLabName || activeItem.doc.providerName || activeItem.doc.doctorName) && (
                <span className="text-[11px] text-slate-400 truncate">
                  · {activeItem.doc.doctor_or_lab_name || activeItem.doc.doctorOrLabName || activeItem.doc.providerName || activeItem.doc.doctorName}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {activeItem.doc.diagnosis_or_summary ||
                activeItem.doc.diagnosisOrSummary ||
                activeItem.doc.summary ||
                activeItem.doc.notes ||
                'Click Open Report to view extracted clinical details and original scan.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenReport(activeItem.doc)}
            className="h-8 px-3.5 rounded-full bg-[#0F766E] hover:bg-[#0D655E] text-white text-[11px] font-semibold shrink-0 transition"
          >
            Open Report →
          </button>
        </div>
      )}
    </section>
  );
}

export default VisualPinTimeline;
