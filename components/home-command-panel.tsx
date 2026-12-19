'use client';

import { useEffect, useMemo, useState } from 'react';
import { VisualPinTimeline } from '@/components/visual-pin-timeline';

interface SparkPoint {
  x: string;
  y: number;
}

interface SparklineData {
  label: string;
  color: string;
  points: SparkPoint[];
}

interface PositiveBrief {
  headline: string;
  narrative: string;
  watchOrganLabel: string | null;
  watchOrganKey: string | null;
  trendTag: string;
  sparkline?: SparklineData | null;
}

interface ImprovementFact {
  organLabel: string;
  organKey: string;
  impactHook: string;
  fact: string;
  suggestedAction: string;
}

export interface HomeCommandPanelProps {
  memberId: string | null;
  memberName: string;
  allDocuments: any[];
  visibleDocuments: any[];
  labResults: any[];
  medications: any[];
  selectedOrgan: string | null;
  selectedReportId: string | null;
  onSelectOrgan: (organ: any) => void;
  onSelectReport: (doc: any) => void;
  onOpenReport: (doc: any) => void;
}

// Organ-keyed fallback facts derived from the approved Desktop Home prototype.
const FALLBACK_FACTS: Record<string, ImprovementFact[]> = {
  heart: [
    {
      organLabel: 'HEART HEALTH',
      organKey: 'heart',
      impactHook: '150 min/week Zone-2',
      fact: 'Sustained moderate cardio (brisk walking, cycling, or swimming) strengthens stroke volume and lowers resting systolic blood pressure by 5–8 mmHg.',
      suggestedAction: 'Schedule 30 mins of brisk walking Mon–Fri',
    },
    {
      organLabel: 'LIPID CONTROL',
      organKey: 'heart',
      impactHook: 'Soluble fiber +10g/day',
      fact: 'Adding oats, flaxseed, legumes, and psyllium binds bile acids in the gut, helping reduce LDL cholesterol naturally alongside your prescribed statin.',
      suggestedAction: 'Swap refined breakfast carbs for oats or moong dal chilla',
    },
  ],
  blood: [
    {
      organLabel: 'GLYCEMIC CONTROL',
      organKey: 'blood',
      impactHook: '15-min post-meal walk',
      fact: 'A short walk after carbohydrate-rich meals blunts glucose excursions by 20–30%, directly supporting your next HbA1c target.',
      suggestedAction: 'Walk 15 minutes after lunch and dinner',
    },
    {
      organLabel: 'MUSCLE SENSITIVITY',
      organKey: 'blood',
      impactHook: '2×/week resistance',
      fact: 'Two 25-minute bodyweight or dumbbell sessions weekly increase GLUT4 insulin sensitivity, helping muscles clear blood glucose more efficiently.',
      suggestedAction: 'Add squats, push-ups & rows twice a week',
    },
  ],
  liver_gi: [
    {
      organLabel: 'LIVER PROTECTION',
      organKey: 'liver_gi',
      impactHook: 'Zero sugary drinks',
      fact: 'Eliminating liquid fructose and refined sugars is the fastest dietary lever to prevent hepatic fat re-accumulation after SGPT normalisation.',
      suggestedAction: 'Stick to water, buttermilk, or unsweetened black coffee',
    },
    {
      organLabel: 'METABOLIC FITNESS',
      organKey: 'liver_gi',
      impactHook: '30-min brisk run/walk',
      fact: 'Consistent aerobic exercise reduces liver fat independently of scale weight, keeping ALT/AST comfortably below 40 U/L.',
      suggestedAction: 'Maintain your weekly running routine',
    },
  ],
  kidneys: [
    {
      organLabel: 'URIC ACID & KFT',
      organKey: 'kidneys',
      impactHook: '2.5–3.0L daily water',
      fact: 'Steady hydration dilutes urinary uric acid and reduces renal workload, supporting healthy creatinine and preventing crystal buildup.',
      suggestedAction: 'Keep a 1L bottle at your desk and finish 3 refills',
    },
    {
      organLabel: 'PURINE BALANCE',
      organKey: 'kidneys',
      impactHook: 'Low-sodium whole foods',
      fact: 'Limiting excess red meat, organ meats, and high-sodium packaged snacks helps bring uric acid back under 7.0 mg/dL.',
      suggestedAction: 'Choose dal, paneer, curd, and leafy greens for protein',
    },
  ],
  lungs: [
    {
      organLabel: 'AIRWAY RESERVE',
      organKey: 'lungs',
      impactHook: 'Nasal breathing cardio',
      fact: 'Gradual aerobic conditioning improves ventilatory efficiency and reduces perceived breathlessness during seasonal allergen spikes.',
      suggestedAction: 'Warm up 5 minutes slowly before outdoor runs',
    },
    {
      organLabel: 'INHALER CARE',
      organKey: 'lungs',
      impactHook: 'Rinse after every puff',
      fact: 'Rinsing your mouth with water immediately after Budesonide/Formoterol prevents throat irritation while preserving full airway benefit.',
      suggestedAction: 'Keep inhaler next to your toothbrush as a cue',
    },
  ],
  brain: [
    {
      organLabel: 'MIGRAINE PREVENTION',
      organKey: 'brain',
      impactHook: 'Consistent sleep window',
      fact: 'Keeping wake and sleep times within a 30-minute window stabilizes circadian rhythms and is one of the strongest non-drug migraine preventers.',
      suggestedAction: 'Set a fixed wind-down alarm 45 mins before bed',
    },
    {
      organLabel: 'SCREEN FATIGUE',
      organKey: 'brain',
      impactHook: '20-20-20 eye rule',
      fact: 'Looking 20 feet away for 20 seconds every 20 minutes relaxes ciliary muscles and reduces tension-headache triggers during long desktop work.',
      suggestedAction: 'Take a 2-minute stretch break every hour',
    },
  ],
  msk: [
    {
      organLabel: 'BONE & VITAMIN D',
      organKey: 'msk',
      impactHook: '15-min morning sunlight',
      fact: 'Mid-morning sunlight exposure on forearms and face supports natural Vitamin D synthesis, aiding calcium absorption and joint recovery.',
      suggestedAction: 'Take your morning coffee or walk outdoors before 10 AM',
    },
    {
      organLabel: 'KNEE STABILITY',
      organKey: 'msk',
      impactHook: 'Quad & glute strength',
      fact: 'Strengthening quadriceps and hip abductors absorbs impact load off the patellofemoral joint during running and stairs.',
      suggestedAction: 'Add 2 sets of wall sits and glute bridges 3×/week',
    },
  ],
};

const DEFAULT_FACTS: ImprovementFact[] = [
  {
    organLabel: 'HEART HEALTH',
    organKey: 'heart',
    impactHook: '8,000–10,000 steps/day',
    fact: 'Cohort studies link consistent daily walking and Zone-2 aerobic cardio with substantially lower cardiovascular risk and healthier LDL/HDL ratios within 8–12 weeks.',
    suggestedAction: 'Add a 30-min brisk Zone-2 walk 5 days/week',
  },
  {
    organLabel: 'BLOOD SUGAR',
    organKey: 'blood',
    impactHook: '15-min post-meal walk',
    fact: 'Light movement within 30 minutes after dinner helps skeletal muscles absorb glucose directly, smoothing post-meal spikes and supporting long-term HbA1c.',
    suggestedAction: 'Take an easy 15-minute stroll after dinner',
  },
];

function buildLocalSparkline(labResults: any[], selectedOrgan: string | null): SparklineData {
  const priorityTests =
    selectedOrgan === 'heart'
      ? ['ldl cholesterol', 'total cholesterol', 'triglycerides']
      : selectedOrgan === 'liver_gi'
      ? ['sgpt', 'alt', 'sgot']
      : selectedOrgan === 'kidneys'
      ? ['uric acid', 'creatinine']
      : ['hba1c', 'ldl cholesterol', 'sgpt', 'tsh', 'hemoglobin'];

  for (const key of priorityTests) {
    const matches = labResults
      .filter((l) => String(l?.test_name || l?.testName || l?.name || '').toLowerCase().includes(key))
      .map((l) => {
        const val = parseFloat(String(l?.value ?? ''));
        const rawDate = l?.test_date || l?.testDate || l?.created_at || l?.createdAt || '';
        const ms = rawDate ? new Date(rawDate).getTime() : 0;
        const yr = rawDate ? String(rawDate).slice(0, 4) : '—';
        return { x: yr, y: val, ms, unit: l?.unit || '', name: l?.test_name || l?.testName || key };
      })
      .filter((p) => !Number.isNaN(p.y))
      .sort((a, b) => a.ms - b.ms);

    if (matches.length >= 2) {
      const first = matches[0];
      const last = matches[matches.length - 1];
      const rising = last.y > first.y;
      return {
        label: `${last.name}${last.unit ? ` (${last.unit})` : ''}`,
        color: rising ? '#DC2626' : '#059669',
        points: matches.slice(-5).map((m) => ({ x: m.x, y: m.y })),
      };
    }
  }

  return {
    label: 'Tracked Reports',
    color: '#0F766E',
    points: [
      { x: 'Start', y: 1 },
      { x: 'Now', y: Math.max(1, labResults.length) },
    ],
  };
}

function detectDuplicateSalts(medications: any[]): string[] {
  const counts = new Map<string, number>();
  for (const m of medications) {
    const salt = String(m?.generic_salt || m?.genericSalt || '').trim();
    if (!salt) continue;
    const key = salt.toLowerCase();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const dups: string[] = [];
  counts.forEach((c, key) => {
    if (c >= 2) dups.push(key.charAt(0).toUpperCase() + key.slice(1));
  });
  return dups;
}

function findNextFollowUp(documents: any[]): string | null {
  const todayIso = new Date().toISOString().slice(0, 10);
  const upcoming = documents
    .map((d) => String(d?.follow_up_date || d?.followUpDate || '').slice(0, 10))
    .filter((d) => d.length === 10 && d >= todayIso)
    .sort();
  if (!upcoming.length) return null;
  const dt = new Date(upcoming[0] + 'T00:00:00');
  if (Number.isNaN(dt.getTime())) return upcoming[0];
  return dt.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

function buildFallbackData(
  documents: any[],
  labResults: any[],
  selectedOrgan: string | null
): { brief: PositiveBrief; facts: ImprovementFact[] } {
  const sparkline = buildLocalSparkline(labResults, selectedOrgan);
  const flagged = labResults.filter((l) =>
    ['high', 'low', 'critical', 'flagged'].includes(String(l?.status || '').toLowerCase())
  );
  const borderline = labResults.filter((l) =>
    ['borderline', 'warning'].includes(String(l?.status || '').toLowerCase())
  );

  if (documents.length === 0) {
    return {
      brief: {
        headline: 'Your clinical vault is ready for its first upload',
        narrative:
          'Upload any prescription or lab PDF—or forward it via Telegram—to unlock positive longitudinal trend briefs, targeted daily habits, and your visual report timeline.',
        watchOrganLabel: null,
        watchOrganKey: null,
        trendTag: '0 reports tracked',
        sparkline,
      },
      facts: [
        {
          organLabel: 'HEART HEALTH',
          organKey: 'heart',
          impactHook: '150 min/week brisk walk',
          fact: 'Consistent moderate aerobic activity strengthens cardiovascular reserve and supports healthy resting blood pressure over 8–12 weeks.',
          suggestedAction: 'Start with a 25-minute brisk walk 5 days/week',
        },
        {
          organLabel: 'PREVENTIVE CARE',
          organKey: 'blood',
          impactHook: 'Annual baseline panel',
          fact: 'Tracking CBC, HbA1c, Lipid, and Thyroid panels yearly reveals gradual shifts long before symptoms appear.',
          suggestedAction: 'Upload your latest annual health checkup PDF',
        },
      ],
    };
  }

  const latestFlag = flagged[flagged.length - 1] || flagged[0];
  const latestName = latestFlag?.test_name || latestFlag?.testName || 'metabolic markers';
  const latestVal = latestFlag ? `${latestFlag.value} ${latestFlag.unit || ''}`.trim() : '';

  return {
    brief: {
      headline:
        flagged.length > 0
          ? "You're staying fit & proactive — one trend to check in with your doctor"
          : 'Great momentum across your tracked medical history',
      narrative:
        flagged.length > 0
          ? `You have ${documents.length} well-organised records on file with many steady markers. Don't forget to discuss ${latestName}${latestVal ? ` (${latestVal})` : ''} at your next checkup — your recent panels show ${flagged.length} flagged and ${borderline.length} borderline readings worth reviewing.`
          : `All ${documents.length} tracked reports look steady with zero urgent red flags. Keep up your healthy routine and routine annual panels.`,
      watchOrganLabel: flagged.length > 0 ? 'Heart & Blood' : null,
      watchOrganKey: flagged.length > 0 ? 'blood' : null,
      trendTag: `${documents.length} reports · ${flagged.length} flagged`,
      sparkline,
    },
    facts: selectedOrgan && FALLBACK_FACTS[selectedOrgan] ? FALLBACK_FACTS[selectedOrgan] : DEFAULT_FACTS,
  };
}

function InlineSparkline({ spark }: { spark: SparklineData }) {
  const pts = spark.points?.length ? spark.points : [{ x: 'Now', y: 1 }];
  const vals = pts.map((p) => p.y);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const range = Math.max(max - min, 0.5);
  const W = 180;
  const H = 64;
  const padX = 18;
  const padY = 14;

  const coords = pts.map((p, i) => {
    const cx = pts.length === 1 ? W / 2 : padX + (i / (pts.length - 1)) * (W - padX * 2);
    const cy = H - padY - ((p.y - min) / range) * (H - padY * 2);
    return { cx, cy, label: p.x, val: p.y };
  });

  const pathD = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.cx.toFixed(1)} ${c.cy.toFixed(1)}`)
    .join(' ');

  return (
    <div className="bg-white/95 rounded-2xl border border-teal-100 p-3 shadow-sm min-w-0">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] font-semibold text-slate-500 truncate">{spark.label}</span>
        <span className="text-[10px] font-bold tabular shrink-0" style={{ color: spark.color }}>
          {pts[pts.length - 1].y}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-14 overflow-visible">
        <path
          d={pathD}
          fill="none"
          stroke={spark.color}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {coords.map((c, idx) => (
          <g key={idx}>
            <circle
              cx={c.cx.toFixed(1)}
              cy={c.cy.toFixed(1)}
              r="3.5"
              fill="#FFFFFF"
              stroke={spark.color}
              strokeWidth="2"
            />
            <text
              x={c.cx.toFixed(1)}
              y={H - 1}
              textAnchor="middle"
              fontSize="8.5"
              fill="#64748B"
            >
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function HomeCommandPanel({
  memberId,
  memberName,
  allDocuments,
  visibleDocuments,
  labResults,
  medications,
  selectedOrgan,
  selectedReportId,
  onSelectOrgan,
  onSelectReport,
  onOpenReport,
}: HomeCommandPanelProps) {
  const fallback = useMemo(
    () => buildFallbackData(allDocuments, labResults, selectedOrgan),
    [allDocuments, labResults, selectedOrgan]
  );
  const duplicateSalts = useMemo(() => detectDuplicateSalts(medications), [medications]);
  const nextRetest = useMemo(() => findNextFollowUp(allDocuments), [allDocuments]);

  const [aiBrief, setAiBrief] = useState<PositiveBrief | null>(null);
  const [aiFacts, setAiFacts] = useState<ImprovementFact[] | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);

  const cacheKey = `medilog_home_pulse_v2_${memberId || 'self'}_${allDocuments.length}_${labResults.length}`;

  async function fetchHomePulse(force = false) {
    if (allDocuments.length === 0 && labResults.length === 0) return;

    if (!force && typeof window !== 'undefined') {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed.brief) setAiBrief(parsed.brief);
          if (parsed.facts) setAiFacts(parsed.facts);
          return;
        } catch {
          // ignore malformed cache
        }
      }
    }

    setLoadingAi(true);
    try {
      const res = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberName,
          reports: allDocuments.map((d) => ({
            date: d.document_date || d.documentDate || d.created_at,
            title: d.title || d.file_name,
            type: d.document_type || d.documentType,
            summary: d.diagnosis_or_summary || d.summary || d.notes || '',
            codes: d.clinical_codes || d.clinicalCodes || [],
            followUp: d.follow_up_date || d.followUpDate || null,
          })),
          labResults: labResults.map((l) => ({
            date: l.test_date || l.testDate || l.created_at,
            test: l.test_name || l.testName || l.name,
            value: l.value,
            unit: l.unit,
            ref: l.reference_range || l.referenceRange,
            status: l.status,
          })),
          medications: medications.map((m) => ({
            name: m.name,
            salt: m.generic_salt || m.genericSalt,
            dosage: m.dosage,
            frequency: m.frequency,
          })),
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const ins = data?.insights;
      if (ins?.positiveBrief) setAiBrief(ins.positiveBrief);
      if (Array.isArray(ins?.improvementFacts) && ins.improvementFacts.length > 0) {
        setAiFacts(ins.improvementFacts.slice(0, 2));
      }
      if (typeof window !== 'undefined' && (ins?.positiveBrief || ins?.improvementFacts)) {
        sessionStorage.setItem(
          cacheKey,
          JSON.stringify({
            brief: ins.positiveBrief || null,
            facts: Array.isArray(ins.improvementFacts) ? ins.improvementFacts.slice(0, 2) : null,
          })
        );
      }
    } catch {
      // keep calm local summary silently
    } finally {
      setLoadingAi(false);
    }
  }

  useEffect(() => {
    setAiBrief(null);
    setAiFacts(null);
    fetchHomePulse(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  const brief = aiBrief || fallback.brief;
  const spark =
    (selectedOrgan ? fallback.brief.sparkline : brief.sparkline || fallback.brief.sparkline) ||
    fallback.brief.sparkline!;
  const facts = (aiFacts && aiFacts.length > 0 ? aiFacts : fallback.facts).slice(0, 2);

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {/* ZONE 1: POSITIVE AI HEALTH PULSE CARD (Natural Height — Zero Overflow) */}
      <section className="bg-gradient-to-br from-white via-white to-teal-50/50 rounded-3xl border border-teal-200/80 p-5 shadow-sm flex flex-col gap-3 min-w-0">
        {/* Top Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0B4F4A] text-white text-[10px] font-semibold tracking-wide shrink-0">
              <span
                className={`w-1.5 h-1.5 rounded-full bg-emerald-300 ${
                  loadingAi ? 'animate-ping' : 'animate-pulse'
                }`}
              />
              AI Health Pulse
            </span>
            {brief.trendTag && (
              <span className="px-2.5 py-0.5 rounded-full bg-white border border-slate-200/80 text-slate-600 text-[10px] font-semibold tabular">
                {brief.trendTag}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => fetchHomePulse(true)}
            disabled={loadingAi}
            className="text-[11px] font-semibold text-[#0F766E] hover:text-[#0B4F4A] inline-flex items-center gap-1 transition shrink-0 whitespace-nowrap disabled:opacity-50"
          >
            <span>↻</span> {loadingAi ? 'Updating…' : 'Refresh'}
          </button>
        </div>

        {/* Body: Positive Narrative + Inline SVG Sparkline */}
        <div className="grid grid-cols-12 gap-4 items-center min-w-0">
          <div className="col-span-12 xl:col-span-8 min-w-0">
            <h2 className="font-display font-bold text-[17px] text-slate-900 leading-snug break-words">
              {brief.headline}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed mt-1.5 break-words">
              {brief.narrative}
            </p>
          </div>
          <div className="col-span-12 xl:col-span-4 min-w-0">
            <InlineSparkline spark={spark} />
          </div>
        </div>

        {/* Footer Row: Counts, Duplicate Salt, Next Retest & Atlas Focus CTA */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-teal-100">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 tabular">
            <span className="font-medium">
              <strong className="text-slate-900">{allDocuments.length}</strong> Reports ·{' '}
              <strong className="text-slate-900">{labResults.length}</strong> Labs ·{' '}
              <strong className="text-slate-900">{medications.length}</strong> Meds
            </span>
            {duplicateSalts.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                Duplicate Salt: {duplicateSalts[0]} ×2
              </span>
            )}
            {nextRetest && (
              <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200/80 text-[#0F766E] text-[10px] font-semibold">
                Next Retest: {nextRetest}
              </span>
            )}
          </div>

          {brief.watchOrganKey && brief.watchOrganLabel && (
            <button
              type="button"
              onClick={() =>
                onSelectOrgan(selectedOrgan === brief.watchOrganKey ? null : brief.watchOrganKey)
              }
              className="h-8 px-3.5 rounded-full bg-[#0F766E] hover:bg-[#0D655E] text-white text-[11px] font-semibold transition shrink-0 whitespace-nowrap shadow-sm"
            >
              {selectedOrgan === brief.watchOrganKey
                ? 'Show All Systems →'
                : `Inspect ${brief.watchOrganLabel} on Atlas →`}
            </button>
          )}
        </div>
      </section>

      {/* ZONE 2: RESEARCH-BACKED IMPROVEMENT FACTS (Natural Height — Zero Overflow) */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-stretch min-w-0">
        {facts.map((f, idx) => (
          <article
            key={idx}
            className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-8px_rgba(15,23,42,0.06)] flex flex-col justify-between gap-3 min-w-0 hover:border-teal-300/80 transition"
          >
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-2 py-0.5 rounded-md bg-teal-50 text-[#0F766E] text-[10px] font-bold uppercase tracking-wide shrink-0">
                  {f.organLabel}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[#0B4F4A] text-[11px] font-bold tabular shrink-0">
                  {f.impactHook}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed break-words">{f.fact}</p>
            </div>
            <p className="pt-2.5 border-t border-slate-100 text-xs font-semibold text-[#0B4F4A] leading-snug break-words">
              → {f.suggestedAction}
            </p>
          </article>
        ))}
      </section>

      {/* ZONE 3: VISUAL MAP-PIN REPORT TIMELINE */}
      <VisualPinTimeline
        reports={visibleDocuments}
        selectedOrgan={selectedOrgan}
        selectedReportId={selectedReportId}
        onSelectReport={onSelectReport}
        onOpenReport={onOpenReport}
      />
    </div>
  );
}

export default HomeCommandPanel;
