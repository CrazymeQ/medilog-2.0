import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is not configured on the server.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const memberName = String(body.memberName || 'Patient');
    const reports = Array.isArray(body.reports) ? body.reports : [];
    const labResults = Array.isArray(body.labResults) ? body.labResults : [];
    const medications = Array.isArray(body.medications) ? body.medications : [];

    if (reports.length === 0 && labResults.length === 0) {
      return NextResponse.json(
        { error: 'No reports or lab results available to analyse yet.' },
        { status: 400 }
      );
    }

    const today = new Date().toISOString().slice(0, 10);

    const prompt = `You are a careful clinical data analyst helping a patient prepare for a doctor visit in India.
Today's date is ${today}.
Analyse ALL historical medical records for ${memberName} below and return ONLY valid JSON matching the exact schema.

RULES:
1. Identify multi-year longitudinal patterns (worsening, persistently abnormal, or improving trends).
2. If any pattern points toward a concerning or dangerous sign, create an alert with severity "urgent" or "watch", explicitly naming:
   - bodyPartToCheck (e.g. "Pancreas & Metabolic System", "Heart & Arteries", "Kidneys", "Liver")
   - conditionToDiscuss (e.g. "Type 2 Diabetes progression", "Dyslipidemia / cardiovascular risk")
   - recommendedSpecialist (e.g. "General Physician", "Cardiologist", "Endocrinologist", "Nephrologist")
   Never state a definitive diagnosis—frame it as a doctor-visit checkup prompt.
3. Based on the LATEST reports, give 3 to 5 concrete, practical lifestyle actions (Indian diet/lifestyle friendly where relevant).
4. Suggest the next testing dates (YYYY-MM-DD or Month YYYY) based on standard clinical follow-up intervals from the latest report dates (e.g. 3 months for high HbA1c, 3-6 months for Lipids/TSH/LFT/KFT).

REQUIRED JSON SCHEMA:
{
  "overallSummary": "2-3 sentence overview of health trajectory.",
  "patternsAndAlerts": [
    {
      "severity": "urgent" | "watch" | "improving",
      "title": "Short pattern title",
      "evidence": "Cite exact dates and values from the data",
      "bodyPartToCheck": "Body part or organ system",
      "conditionToDiscuss": "Condition to ask doctor to evaluate",
      "recommendedSpecialist": "Specialist to consult"
    }
  ],
  "lifestyleActions": [
    {
      "category": "Diet" | "Exercise" | "Habits" | "Monitoring",
      "action": "Specific, actionable recommendation",
      "basedOn": "Which latest lab/report triggered this"
    }
  ],
  "suggestedNextTests": [
    {
      "testName": "Name of test/panel",
      "suggestedDate": "e.g. May 2027",
      "reason": "Why this retest is suggested",
      "urgency": "soon" | "routine"
    }
  ],
  "positiveBrief": {
    "headline": "Warm, encouraging 6-10 word headline",
    "narrative": "2-3 warm, positive sentences: celebrate normal/improving markers with exact values, then gently remind the user to get the relevant organ checked based on their past reports.",
    "watchOrganLabel": "Human-friendly organ name to inspect (e.g. 'Heart & Blood' or 'Kidneys')",
    "watchOrganKey": "brain" | "heart" | "lungs" | "liver_gi" | "kidneys" | "msk" | "blood" | null,
    "trendTag": "Short pill tag e.g. 'HbA1c 5.4% → 6.6% · 3 reports'",
    "sparkline": {
      "label": "Metric name & unit e.g. 'HbA1c Trend (%)'",
      "color": "#DC2626" | "#D97706" | "#0F766E" | "#059669",
      "points": [ { "x": "2017", "y": 5.4 }, { "x": "2023", "y": 6.1 }, { "x": "2026", "y": 6.6 } ]
    }
  },
  "improvementFacts": [
    {
      "organLabel": "Uppercase short label e.g. 'HEART HEALTH'",
      "organKey": "brain" | "heart" | "lungs" | "liver_gi" | "kidneys" | "msk" | "blood",
      "impactHook": "Short evidence-backed metric e.g. '8,000–10,000 steps/day'",
      "fact": "1-2 sentences sharing a realistic, evidence-based insight relevant to a watch trend in their latest reports.",
      "suggestedAction": "Concrete exercise or lifestyle habit to add this week"
    }
  ]
}

PATIENT DATA:
${JSON.stringify({ reports: reports.slice(0, 40), labResults: labResults.slice(0, 120), medications: medications.slice(0, 40) })}`;

    const model = process.env.GEMINI_INSIGHTS_MODEL || 'gemini-3.8-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const geminiRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      return NextResponse.json(
        { error: `LLM API error (${geminiRes.status}): ${errText.slice(0, 200)}` },
        { status: 502 }
      );
    }

    const data = await geminiRes.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned);

    return NextResponse.json({ ok: true, generatedAt: new Date().toISOString(), insights: parsed });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to generate health insights.' },
      { status: 500 }
    );
  }
}
