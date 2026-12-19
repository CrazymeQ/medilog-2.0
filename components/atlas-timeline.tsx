'use client';

import { useMemo, useState } from 'react';

export interface AtlasTimelineProps {
  reports?: any[];
  activeMemberId?: string | null;
  selectedDate?: string | null;
  selectedReportId?: string | null;
  onSelectDate?: (date: string | null) => void;
  onSelectReport?: (report: any) => void;
}

type Timeframe = 'ALL' | '1Y' | '6M';

function parseDateMs(raw: any): number | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

function formatShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatMonthYear(ms: number): string {
  return new Date(ms).toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });
}

function getSeverity(report: any): 'high' | 'borderline' | 'normal' {
  const status = String(report?.status || report?.severity || '').toLowerCase();
  if (status === 'high' || status === 'low' || status === 'critical' || status === 'flagged') return 'high';
  if (status === 'borderline' || status === 'warning') return 'borderline';
  return 'normal';
}

export function AtlasTimeline({
  reports = [],
  activeMemberId,
  selectedDate,
  selectedReportId,
  onSelectDate,
  onSelectReport,
}: AtlasTimelineProps) {
  const [timeframe, setTimeframe] = useState<Timeframe>('ALL');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const nowMs = useMemo(() => Date.now(), []);

  // Filter by activeMemberId (with backward-compatible fallback if no rows have member tags)
  const memberReports = useMemo(() => {
    if (!activeMemberId) return reports;
    const anyTagged = reports.some((r) => r.memberId || r.member_id);
    if (!anyTagged) return reports;
    return reports.filter((r) => (r.memberId || r.member_id) === activeMemberId);
  }, [reports, activeMemberId]);

  // Group reports by YYYY-MM-DD
  const dayNodes = useMemo(() => {
    const cutoffMs =
      timeframe === '6M'
        ? nowMs - 183 * 86400000
        : timeframe === '1Y'
        ? nowMs - 365 * 86400000
        : 0;

    const map = new Map<string, { dateKey: string; ms: number; items: any[]; severity: 'high' | 'borderline' | 'normal' }>();

    for (const r of memberReports) {
      const raw = r.date || r.documentDate || r.document_date || r.createdAt || r.created_at;
      const ms = parseDateMs(raw);
      if (!ms || ms < cutoffMs) continue;
      const dateKey = new Date(ms).toISOString().slice(0, 10);
      const sev = getSeverity(r);
      const existing = map.get(dateKey);
      if (!existing) {
        map.set(dateKey, { dateKey, ms, items: [r], severity: sev });
      } else {
        existing.items.push(r);
        if (sev === 'high' || (sev === 'borderline' && existing.severity === 'normal')) {
          existing.severity = sev;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => a.ms - b.ms);
  }, [memberReports, timeframe, nowMs]);

  const startMs = dayNodes.length > 0 ? dayNodes[0].ms : nowMs - 180 * 86400000;
  const spanMs = Math.max(nowMs - startMs, 86400000);

  const currentIdx = useMemo(() => {
    if (selectedDate) return dayNodes.findIndex((n) => n.dateKey === selectedDate);
    if (selectedReportId) {
      return dayNodes.findIndex((n) => n.items.some((i) => i.id === selectedReportId));
    }
    return -1;
  }, [dayNodes, selectedDate, selectedReportId]);

  function selectNode(node: (typeof dayNodes)[number]) {
    onSelectDate?.(node.dateKey);
    if (node.items[0]) onSelectReport?.(node.items[0]);
  }

  function stepVisit(dir: -1 | 1) {
    if (dayNodes.length === 0) return;
    let next = currentIdx === -1 ? (dir === -1 ? dayNodes.length - 1 : 0) : currentIdx + dir;
    if (next < 0) next = 0;
    if (next >= dayNodes.length) next = dayNodes.length - 1;
    selectNode(dayNodes[next]);
  }

  return (
    <div className="bg-white/85 backdrop-blur border border-slate-200/80 rounded-2xl px-4 py-2.5 shadow-sm">
      {/* Slim Top Control Row */}
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Timeline</span>
          <span className="text-[11px] text-slate-400 tabular">
            {memberReports.length} {memberReports.length === 1 ? 'report' : 'reports'}
          </span>
          {selectedDate && (
            <button
              type="button"
              onClick={() => onSelectDate?.(null)}
              className="text-[10px] font-medium text-[#0F766E] hover:underline"
            >
              Clear filter
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-full">
            {(['ALL', '1Y', '6M'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition ${
                  timeframe === tf ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tf === 'ALL' ? 'All' : tf}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepVisit(-1)}
              disabled={dayNodes.length === 0}
              title="Previous visit"
              className="w-6 h-6 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-600 text-xs flex items-center justify-center transition"
            >
              ←
            </button>
            <button
              type="button"
              onClick={() => stepVisit(1)}
              disabled={dayNodes.length === 0}
              title="Next visit"
              className="w-6 h-6 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-600 text-xs flex items-center justify-center transition"
            >
              →
            </button>
          </div>
        </div>
      </div>

      {/* Passive Hairline Track */}
      <div className="relative h-6 flex items-center">
        <div className="w-full h-[1.5px] bg-slate-200 rounded-full" />

        {dayNodes.map((node) => {
          const rawPct = ((node.ms - startMs) / spanMs) * 100;
          const pct = Math.min(98, Math.max(2, rawPct));
          const isSelected =
            selectedDate === node.dateKey ||
            (selectedReportId != null && node.items.some((i) => i.id === selectedReportId));
          const isHovered = hoveredKey === node.dateKey;

          const dotColor =
            node.severity === 'high'
              ? 'bg-red-500'
              : node.severity === 'borderline'
              ? 'bg-amber-500'
              : 'bg-[#0F766E]';

          return (
            <div
              key={node.dateKey}
              style={{ left: `${pct}%` }}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
              onMouseEnter={() => setHoveredKey(node.dateKey)}
              onMouseLeave={() => setHoveredKey((k) => (k === node.dateKey ? null : k))}
            >
              {isHovered && (
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 whitespace-nowrap bg-slate-900 text-white rounded-xl px-2.5 py-1.5 text-[11px] shadow-lg pointer-events-none">
                  <p className="font-semibold">{node.items[0]?.title || 'Medical Report'}</p>
                  <p className="text-[10px] text-slate-300 tabular">
                    {formatShortDate(node.ms)}
                    {node.items.length > 1 ? ` · ${node.items.length} uploads` : ''}
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => selectNode(node)}
                aria-label={`${formatShortDate(node.ms)} (${node.items.length} reports)`}
                className={`block w-2.5 h-2.5 rounded-full border-2 border-white shadow-sm transition-transform cursor-pointer ${dotColor} ${
                  isSelected ? 'scale-150 ring-4 ring-teal-500/20' : 'hover:scale-150'
                }`}
              />
            </div>
          );
        })}
      </div>

      {/* Minimal Bottom Axis */}
      <div className="flex items-center justify-between text-[10px] text-slate-400 tabular mt-0.5">
        <span>{dayNodes.length > 0 ? formatMonthYear(startMs) : 'No uploads yet'}</span>
        <span className="text-[#0F766E] font-medium">Today</span>
      </div>
    </div>
  );
}

export default AtlasTimeline;
