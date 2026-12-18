export type LabSeverity = 'normal' | 'borderline' | 'high' | 'low' | 'unknown';

export interface ClinicalCode {
  system: 'ICD-10' | 'SNOMED-CT';
  code: string;
  label: string;
}

export interface DuplicateMedWarning {
  salt: string;
  medications: string[];
}

export function evaluateLabStatus(
  value: number | string | null | undefined,
  refLow?: number | null,
  refHigh?: number | null
): LabSeverity {
  const num = typeof value === 'string' ? parseFloat(value) : value;
  if (num === null || num === undefined || Number.isNaN(num)) return 'unknown';
  if (refLow == null && refHigh == null) return 'unknown';

  if (refHigh != null && num > refHigh) return 'high';
  if (refLow != null && num < refLow) return 'low';

  if (refLow != null && refHigh != null && refHigh > refLow) {
    const margin = (refHigh - refLow) * 0.1;
    if (num >= refHigh - margin || num <= refLow + margin) return 'borderline';
  }
  return 'normal';
}

export function getLabBadgeClasses(status: LabSeverity): string {
  switch (status) {
    case 'high':
    case 'low':
      return 'bg-red-50 text-red-700 border border-red-200';
    case 'borderline':
      return 'bg-amber-50 text-amber-800 border border-amber-200';
    case 'normal':
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    default:
      return 'bg-slate-100 text-slate-600 border border-slate-200';
  }
}

export function findDuplicateMedications(
  meds: Array<{ name?: string; generic_salt?: string | null; genericSalt?: string | null }>
): DuplicateMedWarning[] {
  const map = new Map<string, string[]>();

  for (const m of meds) {
    const rawName = (m.name || '').trim();
    if (!rawName) continue;
    const salt = (m.generic_salt || m.genericSalt || rawName.split(/\s+/)[0])
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    if (salt.length < 3) continue;
    const list = map.get(salt) || [];
    list.push(rawName);
    map.set(salt, list);
  }

  return Array.from(map.entries())
    .filter(([, list]) => list.length > 1)
    .map(([salt, medications]) => ({
      salt: salt.charAt(0).toUpperCase() + salt.slice(1),
      medications,
    }));
}

export function getUpcomingRetests(
  docs: Array<{ id: string; title?: string; follow_up_date?: string | null; followUpDate?: string | null }>
) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return docs
    .map((d) => ({
      id: d.id,
      title: d.title || 'Follow-up / Retest',
      date: d.follow_up_date || d.followUpDate || null,
    }))
    .filter((d): d is { id: string; title: string; date: string } => {
      if (!d.date) return false;
      const dt = new Date(d.date);
      return !Number.isNaN(dt.getTime()) && dt >= today;
    })
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}
