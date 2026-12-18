'use client';

import { useState } from 'react';

interface AskVaultBarProps {
  memberName: string;
  documents: any[];
  medications: any[];
  labResults: any[];
}

export function AskVaultBar({ memberName, documents, medications, labResults }: AskVaultBarProps) {
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim() || loading) return;
    setLoading(true);
    setAnswer(null);

    try {
      const res = await fetch('/api/ask-vault', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: query.trim(),
          memberName,
          context: {
            reports: documents.slice(0, 30).map((d) => ({
              date: d.document_date || d.documentDate || d.created_at,
              title: d.title || d.file_name,
              summary: d.summary || d.notes || '',
              codes: d.clinical_codes || d.clinicalCodes || [],
              followUp: d.follow_up_date || d.followUpDate || null,
            })),
            medications: medications.slice(0, 40),
            labResults: labResults.slice(0, 80),
          },
        }),
      });
      const data = await res.json();
      setAnswer(data.answer || data.error || 'Could not answer right now.');
    } catch {
      setAnswer('Network error while searching your vault.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm">
      <form onSubmit={handleAsk} className="flex items-center gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Ask ${memberName}'s vault (e.g. "How has HbA1c changed?" or "Any thyroid meds?")`}
          className="flex-1 h-10 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:bg-white transition"
        />
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="h-10 px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-50 text-white text-xs font-semibold transition whitespace-nowrap"
        >
          {loading ? 'Searching…' : 'Ask Vault'}
        </button>
      </form>

      {answer && (
        <div className="mt-3 p-3.5 rounded-xl bg-teal-50/60 border border-teal-100 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-semibold text-[#0F766E]">Vault Answer</span>
            <button
              type="button"
              onClick={() => setAnswer(null)}
              className="text-[11px] text-slate-400 hover:text-slate-700"
            >
              Clear
            </button>
          </div>
          {answer}
        </div>
      )}
    </div>
  );
}
