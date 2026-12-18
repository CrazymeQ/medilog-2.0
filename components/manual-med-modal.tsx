"use client";

import { useState } from "react";
import { Pill, Save, X } from "lucide-react";

interface ManualMedModalProps {
  saving: boolean;
  onSave: (data: {
    name: string;
    dosage: string;
    takenAt: string;
    notes: string;
  }) => void;
  onClose: () => void;
}

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100";
const labelCls = "mb-1 block text-xs font-medium text-slate-500";

function localNow(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ManualMedModal({
  saving,
  onSave,
  onClose,
}: ManualMedModalProps) {
  const [name, setName] = useState("");
  const [dosage, setDosage] = useState("");
  const [takenAt, setTakenAt] = useState(localNow());
  const [notes, setNotes] = useState("");

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <Pill className="h-5 w-5 text-blue-600" />
              Log Medicine Taken
            </h2>
            <p className="text-sm text-slate-500">
              Manually record a medicine you took.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label className={labelCls}>Medicine name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Metformin"
              className={inputCls}
              required
            />
          </div>

          <div>
            <label className={labelCls}>Dosage</label>
            <input
              type="text"
              value={dosage}
              onChange={(e) => setDosage(e.target.value)}
              placeholder="e.g. 500 mg"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Time taken</label>
            <input
              type="datetime-local"
              value={takenAt}
              onChange={(e) => setTakenAt(e.target.value)}
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Notes (optional)</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="e.g. taken after breakfast"
              className={`${inputCls} resize-y`}
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={() =>
              onSave({
                name: name.trim(),
                dosage: dosage.trim(),
                takenAt,
                notes: notes.trim(),
              })
            }
            disabled={saving || !name.trim() || !takenAt}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving…" : "Save Medicine Log"}
          </button>
        </div>
      </div>
    </div>
  );
}
