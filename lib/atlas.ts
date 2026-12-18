// Health Atlas presentation helpers: maps real Document rows to the
// 3D-organ / timeline / drawer view models used by the UI.

import type { Document, LabResult, LabStatus } from "./types";

export type OrganKey =
  | "brain"
  | "heart"
  | "lungs"
  | "liver_gi"
  | "kidneys"
  | "msk"
  | "blood";

export type ReportCategory = "lab" | "rx" | "imaging" | "discharge";
export type ReportStatus = "normal" | "flagged" | "critical";

export interface OrganMeta {
  label: string;
  color: string;
  camYaw: number;
  camPitch: number;
  camDist: number;
  targetY: number;
}

export const ORGAN_META: Record<OrganKey, OrganMeta> = {
  brain: { label: "Brain & Neuro", color: "#EC4899", camYaw: 0.25, camPitch: 0.12, camDist: 3.1, targetY: 1.58 },
  heart: { label: "Heart & Cardio", color: "#DC2626", camYaw: -0.22, camPitch: 0.05, camDist: 3.0, targetY: 0.92 },
  lungs: { label: "Lungs & Chest", color: "#0EA5E9", camYaw: 0.35, camPitch: 0.08, camDist: 3.3, targetY: 0.96 },
  liver_gi: { label: "Liver & GI", color: "#D97706", camYaw: -0.18, camPitch: 0.02, camDist: 3.2, targetY: 0.45 },
  kidneys: { label: "Kidneys & Renal", color: "#8B5CF6", camYaw: Math.PI, camPitch: 0.05, camDist: 3.1, targetY: 0.38 },
  msk: { label: "Spine & Knees", color: "#0F766E", camYaw: 0.45, camPitch: -0.1, camDist: 3.7, targetY: -0.55 },
  blood: { label: "Blood & Systemic", color: "#E11D48", camYaw: 0.0, camPitch: 0.04, camDist: 4.9, targetY: 0.25 },
};

export const ORGAN_KEYS: OrganKey[] = [
  "brain",
  "heart",
  "lungs",
  "liver_gi",
  "kidneys",
  "msk",
  "blood",
];

export interface ReportMetric {
  id: string;
  name: string;
  val: string;
  unit: string;
  range: string;
  pct: number;
  status: ReportStatus;
  rawStatus: LabStatus | null;
}

export interface AtlasReport {
  id: string;
  title: string;
  hospital: string;
  doctor: string;
  date: string;
  displayDate: string;
  category: ReportCategory;
  organ: OrganKey;
  status: ReportStatus;
  keyMetric: string;
  source: string;
  metrics: ReportMetric[];
  meds: string[];
  notes: string;
  document: Document;
}

export const CATEGORY_META: Record<
  ReportCategory,
  { label: string; badgeClass: string; color: string }
> = {
  lab: { label: "Lab Report", badgeClass: "bg-[#F0FDFA] text-[#0F766E]", color: "#0F766E" },
  rx: { label: "Prescription", badgeClass: "bg-blue-50 text-[#2563EB]", color: "#2563EB" },
  imaging: { label: "Imaging / Scan", badgeClass: "bg-violet-50 text-[#7C3AED]", color: "#7C3AED" },
  discharge: { label: "Discharge / Other", badgeClass: "bg-amber-50 text-[#D97706]", color: "#D97706" },
};

const ORGAN_KEYWORDS: Record<OrganKey, string[]> = {
  brain: ["neuro", "brain", "migraine", "headache", "eeg", "psych", "mental", "sumatriptan"],
  heart: ["cardio", "heart", "ecg", "echo", "lipid", "cholesterol", "ldl", "hdl", "triglyceride", "bp", "blood pressure", "hypertension", "statin", "atorvastatin", "telmisartan", "amlodipine", "lvef"],
  lungs: ["pulmon", "lung", "chest", "x-ray", "xray", "asthma", "inhaler", "spirometry", "fev1", "cough"],
  liver_gi: ["liver", "hepatic", "alt", "sgpt", "sgot", "ast", "bilirubin", "fatty", "ultrasound", "usg", "abdomen", "gastric", "stomach", "pancrea", "gi "],
  kidneys: ["renal", "kidney", "creatinine", "egfr", "urea", "urine", "kft", "albumin"],
  msk: ["knee", "spine", "lumbar", "ortho", "bone", "fracture", "meniscus", "physio", "joint", "calcium", "vitamin d", "disc", "acl"],
  blood: ["hemoglobin", "haemoglobin", "cbc", "blood", "platelet", "wbc", "rbc", "ferritin", "thyroid", "tsh", "hba1c", "glucose", "sugar", "vitamin"],
};

export function formatDisplayDate(date: string | null): string {
  if (!date) return "No date";
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function inferCategory(doc: Document): ReportCategory {
  if (doc.documentType === "prescription") return "rx";
  if (doc.documentType === "lab_report") return "lab";
  const hay = `${doc.title ?? ""} ${doc.diagnosisOrSummary ?? ""} ${doc.doctorOrLabName ?? ""}`.toLowerCase();
  if (/ultrasound|usg|\bmri\b|\bct\b|x-ray|xray|scan|imaging|echo/.test(hay)) return "imaging";
  if (/discharge|summary|admission/.test(hay)) return "discharge";
  return "discharge";
}

function inferOrgan(doc: Document): OrganKey {
  const hay = [
    doc.title,
    doc.diagnosisOrSummary,
    doc.doctorOrLabName,
    ...doc.medications.map((m) => `${m.name} ${m.dosage ?? ""} ${m.frequency ?? ""}`),
    ...doc.labResults.map((l) => `${l.testName} ${l.unit ?? ""}`),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  let best: OrganKey = "blood";
  let bestScore = 0;
  for (const key of ORGAN_KEYS) {
    let score = 0;
    for (const kw of ORGAN_KEYWORDS[key]) {
      if (hay.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = key;
    }
  }
  return best;
}

function labStatusToReportStatus(status: LabStatus | null): ReportStatus {
  if (!status || status === "normal") return "normal";
  return "flagged";
}

function computePct(value: string | null, range: string | null): number {
  const v = value != null ? parseFloat(value) : NaN;
  if (Number.isNaN(v)) return 45;
  const text = (range ?? "").trim();
  const nums = text.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (nums.length >= 2 && nums[1] > nums[0]) {
    // "4.0–5.6" style range
    return clamp(Math.round(((v - nums[0]) / (nums[1] - nums[0])) * 70 + 15), 8, 96);
  }
  if (text.startsWith("<") && nums.length >= 1 && nums[0] > 0) {
    return clamp(Math.round((v / nums[0]) * 60), 8, 96);
  }
  if (text.startsWith(">") && nums.length >= 1 && v > 0) {
    return clamp(Math.round((nums[0] / v) * 60), 8, 96);
  }
  return 45;
}

function buildMetric(lab: LabResult): ReportMetric {
  const status = labStatusToReportStatus(lab.status);
  return {
    id: lab.id,
    name: lab.testName,
    val: lab.value ?? "—",
    unit: lab.unit ?? "",
    range: lab.referenceRange ?? "—",
    pct: computePct(lab.value, lab.referenceRange),
    status,
    rawStatus: lab.status,
  };
}

function buildKeyMetric(doc: Document, metrics: ReportMetric[]): string {
  const flagged = metrics.find((m) => m.status === "flagged");
  const chosen = flagged ?? metrics[0];
  if (chosen) {
    const arrow =
      chosen.rawStatus === "high"
        ? " ↑"
        : chosen.rawStatus === "low"
          ? " ↓"
          : chosen.rawStatus === "borderline"
            ? " ↗"
            : "";
    return `${chosen.name} ${chosen.val}${chosen.unit ? ` ${chosen.unit}` : ""}${arrow}`.trim();
  }
  const med = doc.medications[0];
  if (med) {
    return [med.name, med.dosage].filter(Boolean).join(" ");
  }
  if (doc.title) return doc.title;
  return doc.documentType.replace("_", " ");
}

function sourceLabel(doc: Document): string {
  if (doc.source === "telegram") return "Telegram Bot · Backblaze B2";
  if (doc.source === "upload") return doc.b2ObjectKey ? "Web Upload · Backblaze B2" : "Web Upload · Local";
  return "Seeded demo record";
}

export function toAtlasReport(doc: Document): AtlasReport {
  const metrics = doc.labResults.map(buildMetric);
  const status: ReportStatus = metrics.some((m) => m.status === "flagged")
    ? "flagged"
    : "normal";
  const meds = doc.medications.map((m) =>
    [m.name, m.dosage, m.frequency].filter(Boolean).join(" · "),
  );
  return {
    id: doc.id,
    title: doc.title ?? doc.documentType.replace("_", " "),
    hospital: doc.doctorOrLabName ?? "Unknown provider",
    doctor: doc.doctorOrLabName ?? "",
    date: doc.documentDate ?? "",
    displayDate: formatDisplayDate(doc.documentDate),
    category: inferCategory(doc),
    organ: inferOrgan(doc),
    status,
    keyMetric: buildKeyMetric(doc, metrics),
    source: sourceLabel(doc),
    metrics,
    meds,
    notes: doc.diagnosisOrSummary ?? "",
    document: doc,
  };
}

// ---- Vital trend series derived from real lab results ----

export interface VitalSeries {
  key: string;
  label: string;
  unit: string;
  normalText: string;
  minNormal: number;
  maxNormal: number;
  yMin: number;
  yMax: number;
  values: number[];
  labels: string[];
  latestDisplay: string;
  badge: string;
  badgeClass: string;
}

const NORMAL_BADGE = "bg-[#ECFDF5] text-[#059669]";
const FLAG_BADGE = "bg-[#FFFBEB] text-[#D97706]";
const CRIT_BADGE = "bg-[#FEF2F2] text-[#DC2626]";

interface VitalBucket {
  label: string;
  unit: string;
  points: { value: number; date: string; range: string | null; status: LabStatus | null }[];
}

export function buildVitalSeries(documents: Document[]): VitalSeries[] {
  const buckets = new Map<string, VitalBucket>();

  for (const doc of documents) {
    for (const lab of doc.labResults) {
      if (!lab.value) continue;
      const numeric = parseFloat(lab.value);
      if (Number.isNaN(numeric)) continue;
      const key = lab.testName.trim().toLowerCase();
      if (!key) continue;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { label: lab.testName.trim(), unit: lab.unit ?? "", points: [] };
        buckets.set(key, bucket);
      }
      const date = lab.testDate ?? doc.documentDate ?? doc.createdAt.slice(0, 10);
      bucket.points.push({ value: numeric, date, range: lab.referenceRange, status: lab.status });
    }
  }

  const entries = Array.from(buckets.entries());
  entries.sort((a, b) => b[1].points.length - a[1].points.length);

  return entries.slice(0, 6).map(([key, bucket]) => {
    const sorted = [...bucket.points].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const trimmed = sorted.slice(-7);
    const values = trimmed.map((p) => p.value);
    const labels = trimmed.map((p) => formatDisplayDate(p.date));

    const rangeText = trimmed[trimmed.length - 1]?.range ?? null;
    const nums = rangeText?.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    let minNormal: number;
    let maxNormal: number;
    let normalText: string;
    if (nums.length >= 2 && nums[1] > nums[0]) {
      [minNormal, maxNormal] = [nums[0], nums[1]];
      normalText = `${minNormal}–${maxNormal} ${bucket.unit}`.trim();
    } else if (rangeText?.startsWith("<") && nums.length >= 1) {
      minNormal = 0;
      maxNormal = nums[0];
      normalText = `< ${maxNormal} ${bucket.unit}`.trim();
    } else if (rangeText?.startsWith(">") && nums.length >= 1) {
      minNormal = nums[0];
      maxNormal = Math.max(nums[0] * 1.6, ...values, nums[0] + 1);
      normalText = `> ${minNormal} ${bucket.unit}`.trim();
    } else {
      const lo = Math.min(...values);
      const hi = Math.max(...values);
      const pad = hi - lo || hi * 0.2 || 1;
      minNormal = lo - pad * 0.25;
      maxNormal = hi + pad * 0.25;
      normalText = "No reference range";
    }

    const allNums = [...values, minNormal, maxNormal];
    const lo = Math.min(...allNums);
    const hi = Math.max(...allNums);
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.18;
    const yMin = lo - pad;
    const yMax = hi + pad;

    const latest = trimmed[trimmed.length - 1];
    const latestVal = latest.value;
    let badge = "Normal";
    let badgeClass = NORMAL_BADGE;
    if (latest.status === "high" || latestVal > maxNormal) {
      badge = "High";
      badgeClass = latestVal > maxNormal * 1.25 ? CRIT_BADGE : FLAG_BADGE;
    } else if (latest.status === "low" || (minNormal > 0 && latestVal < minNormal)) {
      badge = "Low";
      badgeClass = FLAG_BADGE;
    } else if (latest.status === "borderline") {
      badge = "Borderline";
      badgeClass = FLAG_BADGE;
    }

    return {
      key,
      label: bucket.label,
      unit: bucket.unit,
      normalText,
      minNormal,
      maxNormal,
      yMin,
      yMax,
      values,
      labels,
      latestDisplay: `${latestVal}${bucket.unit ? ` ${bucket.unit}` : ""}`,
      badge,
      badgeClass,
    };
  });
}
