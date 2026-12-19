'use client';

import { useState } from 'react';

interface PatternAlert {
  severity: 'urgent' | 'watch' | 'improving';
  title: string;
  evidence: string;
  bodyPartToCheck: string;
  conditionToDiscuss: string;
  recommendedSpecialist: string;
}

interface LifestyleAction {
  category: string;
  action: string;
  basedOn: string;
}

interface NextTest {
  testName: string;
  suggestedDate: string;
  reason: string;
  urgency: 'soon' | 'routine';
}

interface InsightsPayload {
  overallSummary: string;
  patternsAndAlerts: PatternAlert[];
  lifestyleActions: LifestyleAction[];
  suggestedNextTests: NextTest[];
}

export interface HealthInsightsPanelProps {
  memberName: string;
  documents: any[];
  labResults: any[];
  medications: any[];
}

export function HealthInsightsPanel({
  memberName,
  documents,
  labResults,
  medications,
}: HealthInsightsPanelProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insights, setInsights] = useState<InsightsPayload | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);

  async function runAnalysis() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberName,
          reports: documents.map((d) => ({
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
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not generate insights.');
        return;
      }
      setInsights(data.insights);
      setGeneratedAt(data.generatedAt);
    } catch {
      setError('Network error while running analysis.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white rounded-3xl border border-slate-200/70 p-6 shadow-sm space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Longitudinal Health Insights
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Analyses all {documents.length} reports & {labResults.length} lab values for {memberName} to spot patterns, doctor checkups, lifestyle actions & retest dates.
          </p>
        </div>
        <button
          type="button"
          onClick={runAnalysis}
          disabled={loading || (documents.length === 0 && labResults.length === 0)}
          className="h-10 px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-50 text-white text-xs font-semibold transition shadow-sm"
        >
          {loading ? 'Analysing all reports…' : insights ? 'Re-run Analysis' : 'Analyse All Reports'}
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {insights && (
        <div className="space-y-6">
          {/* Overall Summary */}
          <div className="p-4 rounded-2xl bg-[#F6F8F9] border border-slate-200/70">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F766E] mb-1">
              Trajectory Overview
            </p>
            <p className="text-sm text-slate-800 leading-relaxed">{insights.overallSummary}</p>
          </div>

          {/* Patterns & Doctor Checkup Alerts */}
          {insights.patternsAndAlerts?.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Detected Patterns & Doctor Checkup Prompts
              </h3>
              <div className="grid gap-3 md:grid-cols-2">
                {insights.patternsAndAlerts.map((item, idx) => {
                  const styles =
                    item.severity === 'urgent'
                      ? 'bg-red-50/70 border-red-200'
                      : item.severity === 'watch'
                      ? 'bg-amber-50/70 border-amber-200'
                      : 'bg-emerald-50/70 border-emerald-200';
                  const badge =
                    item.severity === 'urgent'
                      ? 'bg-red-100 text-red-800'
                      : item.severity === 'watch'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800';

                  return (
                    <div key={idx} className={`rounded-2xl border p-4 space-y-2 ${styles}`}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-sm text-slate-900">{item.title}</p>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${badge}`}>
                          {item.severity}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{item.evidence}</p>
                      {item.severity !== 'improving' && (
                        <div className="pt-2 border-t border-slate-900/10 text-xs text-slate-800 space-y-0.5">
                          <p>
                            <span className="font-semibold">Ask doctor to check:</span> {item.bodyPartToCheck}
                          </p>
                          <p>
                            <span className="font-semibold">For condition:</span> {item.conditionToDiscuss}
                          </p>
                          <p className="text-[11px] text-slate-600">
                            Suggested specialist: <span className="font-semibold">{item.recommendedSpecialist}</span>
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Lifestyle Actions + Suggested Next Test Dates */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Lifestyle Actions */}
            <div className="rounded-2xl border border-slate-200/80 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Suggested Lifestyle Actions
              </h3>
              <ul className="space-y-2.5">
                {insights.lifestyleActions?.map((act, idx) => (
                  <li key={idx} className="text-xs text-slate-700 flex items-start gap-2.5">
                    <span className="px-2 py-0.5 rounded-md bg-teal-50 text-[#0F766E] font-semibold text-[10px] shrink-0 mt-0.5">
                      {act.category}
                    </span>
                    <div>
                      <p className="font-medium text-slate-900">{act.action}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">Based on: {act.basedOn}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Suggested Next Tests */}
            <div className="rounded-2xl border border-slate-200/80 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Suggested Next Testing Schedule
              </h3>
              <div className="space-y-2.5">
                {insights.suggestedNextTests?.map((t, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900">{t.testName}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{t.reason}</p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular shrink-0 ${
                        t.urgency === 'soon'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-teal-50 text-[#0F766E]'
                      }`}
                    >
                      {t.suggestedDate}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-100">
            AI-generated pattern summary for doctor-visit preparation only—not a medical diagnosis. Always consult a qualified physician before changing medications or treatment.
            {generatedAt ? ` · Generated ${new Date(generatedAt).toLocaleString('en-IN')}` : ''}
          </p>
        </div>
      )}
    </div>
  );
}
