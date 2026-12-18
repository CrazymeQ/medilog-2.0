"use client";

import { useMemo, useState } from "react";
import {
  CATEGORY_META,
  formatDisplayDate,
  ORGAN_META,
  type AtlasReport,
  type OrganKey,
  type ReportCategory,
} from "@/lib/atlas";

interface AtlasTimelineProps {
  reports: AtlasReport[];
  activeMemberId?: string | null;
  activeDate: string | null;
  activeOrgan: OrganKey | null;
  activeCategory: ReportCategory | "all";
  onSelectDate: (date: string | null, organ: OrganKey | null) => void;
  onCategory: (cat: ReportCategory | "all") => void;
  onClearDate: () => void;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export default function AtlasTimeline({
  reports: allReports,
  activeMemberId,
  activeDate,
  activeOrgan,
  activeCategory,
  onSelectDate,
  onCategory,
  onClearDate,
}: AtlasTimelineProps) {
  const reports = useMemo(() => {
    if (!activeMemberId) return allReports;
    const tagged = allReports.filter((r) => {
      const doc = r.document as unknown as { memberId?: string | null; member_id?: string | null };
      return (doc.memberId ?? doc.member_id) === activeMemberId;
    });
    return tagged.length > 0 || allReports.length === 0 ? tagged : allReports;
  }, [allReports, activeMemberId]);
  const [zoom, setZoom] = useState<string>("all");
  const [hover, setHover] = useState<{ report: AtlasReport; x: number; y: number } | null>(null);

  const years = useMemo(() => {
    const set = new Set<number>();
    reports.forEach((r) => {
      const y = r.date ? Number(r.date.slice(0, 4)) : NaN;
      if (!Number.isNaN(y)) set.add(y);
    });
    return Array.from(set).sort();
  }, [reports]);

  const now = useMemo(() => new Date(), []);

  const windowRange = useMemo(() => {
    if (zoom === "6m") {
      const start = startOfMonth(new Date(now.getFullYear(), now.getMonth() - 5, 1));
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { start, end, label: `${MONTH_NAMES[start.getMonth()]} ${start.getFullYear()} — ${MONTH_NAMES[end.getMonth()]} ${end.getFullYear()}` };
    }
    if (zoom !== "all") {
      const y = Number(zoom);
      if (!Number.isNaN(y)) {
        return {
          start: new Date(y, 0, 1),
          end: new Date(y, 11, 31),
          label: `Jan ${y} — Dec ${y}`,
        };
      }
    }
    if (years.length === 0) {
      const start = new Date(now.getFullYear() - 1, 0, 1);
      const end = new Date(now.getFullYear(), 11, 31);
      return { start, end, label: `${start.getFullYear()} — ${end.getFullYear()}` };
    }
    const start = new Date(years[0], 0, 1);
    const end = new Date(years[years.length - 1], 11, 31);
    return { start, end, label: `${years[0]} — ${years[years.length - 1]}` };
  }, [zoom, years, now]);

  const startMs = windowRange.start.getTime();
  const endMs = windowRange.end.getTime();
  const spanMs = Math.max(1, endMs - startMs);

  const months = useMemo(() => {
    const out: { year: number; month: number }[] = [];
    let cur = startOfMonth(windowRange.start);
    while (cur <= windowRange.end && out.length < 120) {
      out.push({ year: cur.getFullYear(), month: cur.getMonth() });
      cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
    }
    return out;
  }, [windowRange]);

  const yearCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    months.forEach((m) => {
      counts[m.year] = (counts[m.year] || 0) + 1;
    });
    return counts;
  }, [months]);

  const grouped = useMemo(() => {
    const map: Record<string, AtlasReport[]> = {};
    reports.forEach((r) => {
      if (!r.date) return;
      const ms = new Date(`${r.date}T00:00:00`).getTime();
      if (Number.isNaN(ms) || ms < startMs || ms > endMs) return;
      (map[r.date] ??= []).push(r);
    });
    return map;
  }, [reports, startMs, endMs]);

  const sortedDates = useMemo(
    () =>
      reports
        .map((r) => r.date)
        .filter((d): d is string => Boolean(d))
        .sort(),
    [reports],
  );

  const todayMs = now.getTime();
  const todayInRange = todayMs >= startMs && todayMs <= endMs;

  const activeIndex = activeDate ? sortedDates.indexOf(activeDate) : -1;
  const stepperLabel = activeDate
    ? `Visit ${activeIndex + 1} of ${sortedDates.length}`
    : `${sortedDates.length} Visit${sortedDates.length === 1 ? "" : "s"}`;

  function step(dir: number) {
    if (sortedDates.length === 0) return;
    let idx = activeDate ? sortedDates.indexOf(activeDate) : dir > 0 ? -1 : sortedDates.length;
    idx = (idx + dir + sortedDates.length) % sortedDates.length;
    const chosen = sortedDates[idx];
    const items = grouped[chosen] ?? reports.filter((r) => r.date === chosen);
    onSelectDate(chosen, items[0]?.organ ?? null);
  }

  return (
    <div className="sticky bottom-14 lg:bottom-0 z-30 bg-white/95 backdrop-blur border-t border-[#E2E8F0] px-4 lg:px-6 py-3 shadow-[0_-6px_28px_-10px_rgba(15,23,42,0.08)]">
      <div className="max-w-[1460px] mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-2.5">
          <div className="flex items-center gap-2">
            <span className="font-display font-bold text-xs text-[#0F172A] tracking-tight">
              Health Chronology
            </span>
            <span className="font-mono text-[10px] font-medium text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] px-2 py-0.5 rounded-md">
              {windowRange.label}
            </span>
            {activeDate && (
              <button
                type="button"
                onClick={onClearDate}
                className="text-[11px] font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] px-2 py-0.5 rounded-md hover:bg-[#CCFBF1] transition"
              >
                Clear date ×
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => step(-1)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[#475569] hover:bg-white hover:text-[#0F766E] transition"
            >
              ← Prev Visit
            </button>
            <span className="font-mono text-[11px] font-semibold text-[#0F172A] px-2.5 min-w-[96px] text-center">
              {stepperLabel}
            </span>
            <button
              type="button"
              onClick={() => step(1)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[#475569] hover:bg-white hover:text-[#0F766E] transition"
            >
              Next Visit →
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 bg-[#F1F5F9] p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setZoom("all")}
                className={`px-2 py-0.5 rounded-md text-[10px] transition ${
                  zoom === "all" ? "font-semibold bg-white text-[#0F172A] shadow-sm" : "font-medium text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                All
              </button>
              {years.map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setZoom(String(y))}
                  className={`px-2 py-0.5 rounded-md text-[10px] transition ${
                    zoom === String(y) ? "font-semibold bg-white text-[#0F172A] shadow-sm" : "font-medium text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  {y}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setZoom("6m")}
                className={`px-2 py-0.5 rounded-md text-[10px] transition ${
                  zoom === "6m" ? "font-semibold bg-white text-[#0F172A] shadow-sm" : "font-medium text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                Last 6M
              </button>
            </div>
            <div className="hidden xl:flex items-center gap-1.5 text-[10px] text-[#64748B]">
              {(Object.keys(CATEGORY_META) as ReportCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onCategory(activeCategory === cat ? "all" : cat)}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-slate-100"
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: CATEGORY_META[cat].color }} />
                  {cat === "lab" ? "Lab" : cat === "rx" ? "Rx" : cat === "imaging" ? "Imaging" : "Other"}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="relative rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] overflow-visible select-none">
          <div className="flex border-b border-[#E2E8F0] text-[10px] font-mono font-semibold text-[#475569] bg-white rounded-t-2xl overflow-hidden">
            {Object.keys(yearCounts).map((yr, idx) => (
              <div
                key={yr}
                style={{ flex: yearCounts[Number(yr)] }}
                className={`px-2.5 py-1 flex items-center justify-between ${idx > 0 ? "border-l border-[#E2E8F0]" : ""}`}
              >
                <span>{yr}</span>
              </div>
            ))}
          </div>

          <div className="relative h-[68px]">
            <div className="absolute inset-0 flex pointer-events-none rounded-b-2xl overflow-hidden">
              {months.map((m, idx) => (
                <div
                  key={`${m.year}-${m.month}`}
                  className={`flex-1 border-r border-[#E2E8F0]/70 last:border-r-0 flex flex-col justify-end pb-1 pl-1 ${idx % 2 === 1 ? "bg-slate-100/50" : ""}`}
                >
                  <span
                    className={`font-mono text-[9px] text-[#94A3B8] ${
                      months.length > 14 && idx % 2 === 1 ? "hidden md:inline" : ""
                    }`}
                  >
                    {MONTH_NAMES[m.month]}
                  </span>
                </div>
              ))}
            </div>

            <div className="absolute left-0 right-0 bottom-5 h-[2px] bg-[#CBD5E1] pointer-events-none" />

            {todayInRange && (
              <div
                className="absolute top-0 bottom-0 w-[2px] bg-[#0F766E]/70 z-10 pointer-events-none"
                style={{ left: `${((todayMs - startMs) / spanMs) * 100}%` }}
              >
                <span className="absolute top-1 left-1.5 font-mono text-[9px] font-bold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] px-1.5 py-0.5 rounded whitespace-nowrap">
                  TODAY
                </span>
              </div>
            )}

            {activeDate && (
              <div
                className="absolute top-0 bottom-0 w-[2px] bg-[#0F766E] z-10 pointer-events-none"
                style={{
                  left: `${Math.max(1.5, Math.min(98.5, ((new Date(`${activeDate}T00:00:00`).getTime() - startMs) / spanMs) * 100))}%`,
                }}
              />
            )}

            <div className="absolute inset-0 z-20">
              {Object.keys(grouped).map((dateStr) => {
                const items = grouped[dateStr];
                const primary = items[0];
                const ms = new Date(`${dateStr}T00:00:00`).getTime();
                const pct = Math.max(1.5, Math.min(98.5, ((ms - startMs) / spanMs) * 100));
                const isSelected = activeDate === dateStr;
                const hasFlag = items.some((i) => i.status === "flagged");
                const matchesOrgan = !activeOrgan || items.some((i) => i.organ === activeOrgan);
                const matchesCat = activeCategory === "all" || items.some((i) => i.category === activeCategory);
                const highlighted = matchesOrgan && matchesCat;
                const catColor = CATEGORY_META[primary.category].color;

                return (
                  <button
                    key={dateStr}
                    type="button"
                    className="absolute bottom-5 flex flex-col items-center cursor-pointer group"
                    style={{
                      left: `${pct}%`,
                      transform: "translateX(-50%)",
                      opacity: highlighted ? 1 : 0.22,
                      zIndex: isSelected ? 30 : 20,
                    }}
                    onClick={() => {
                      const nextDate = activeDate === dateStr ? null : dateStr;
                      onSelectDate(nextDate, nextDate ? primary.organ : null);
                    }}
                    onMouseEnter={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setHover({ report: primary, x: rect.left + rect.width / 2, y: rect.top });
                    }}
                    onMouseLeave={() => setHover(null)}
                  >
                    <div className="relative flex items-center justify-center">
                      {hasFlag && (
                        <span
                          className="node-pulse-ring absolute inset-0 rounded-full"
                          style={{ background: primary.status === "critical" ? "#DC2626" : "#D97706" }}
                        />
                      )}
                      <span
                        className={`relative rounded-full border-2 border-white shadow-md flex items-center justify-center font-mono font-bold text-white transition-transform group-hover:scale-125 ${
                          items.length > 1 ? "w-5 h-5 text-[9px]" : "w-3.5 h-3.5"
                        } ${isSelected ? "scale-125 ring-2 ring-[#0F766E]" : ""}`}
                        style={{ background: catColor }}
                      >
                        {items.length > 1 ? items.length : ""}
                      </span>
                    </div>
                    <div
                      className={`w-[1.5px] ${items.length > 1 ? "h-6" : "h-4"} ${
                        isSelected ? "bg-[#0F766E]" : "bg-[#94A3B8] group-hover:bg-[#0F766E]"
                      } transition-colors`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {hover && (
        <div
          className="hidden md:block fixed z-[75] pointer-events-none bg-[#0F172A] text-white rounded-2xl p-3.5 shadow-2xl border border-slate-700/80 w-[260px]"
          style={{
            left: Math.max(12, Math.min(window.innerWidth - 272, hover.x - 130)),
            top: Math.max(12, hover.y - 118),
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="font-mono text-[10px] font-semibold text-teal-300">
              {formatDisplayDate(hover.report.date)}
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
              {ORGAN_META[hover.report.organ].label}
            </span>
          </div>
          <p className="font-display font-semibold text-xs leading-snug text-white">{hover.report.title}</p>
          <p className="text-[11px] text-slate-300 mt-0.5 truncate">{hover.report.hospital}</p>
          <div className="mt-2 pt-2 border-t border-slate-700/80 font-mono text-[11px] text-amber-300">
            Key Result: {hover.report.keyMetric}
          </div>
        </div>
      )}
    </div>
  );
}
