import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { query, memberName, context } = await req.json();
    if (!query || typeof query !== 'string') {
      return NextResponse.json({ error: 'Query is required' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY not configured' }, { status: 500 });
    }

    const systemPrompt = [
      'You are MediLog Vault Assistant. Answer the user query strictly using ONLY the provided medical records JSON.',
      'Be concise, cite exact dates and values from the records, and state clearly if the information is not in the vault.',
      'Never diagnose or prescribe. End with a brief 1-line reminder to verify with a doctor.',
    ].join(' ');

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `${systemPrompt}\n\nPatient Profile: ${memberName || 'Self'}\nRecords JSON:\n${JSON.stringify(context).slice(0, 28000)}\n\nQuestion: ${query}`,
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.2, maxOutputTokens: 400 },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json({ error: 'Gemini request failed', details: errText }, { status: 502 });
    }

    const data = await res.json();
    const answer =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      'No matching details found in the uploaded records.';

    return NextResponse.json({ answer });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal error' }, { status: 500 });
  }
}
