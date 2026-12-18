"use client";

import { useMemo, useState } from "react";
import type { ReactElement } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity } from "lucide-react";
import type { Document, LabStatus } from "@/lib/types";

const METRICS = [
  { key: "HbA1c", label: "HbA1c", unit: "%", refLow: 4.0, refHigh: 5.6 },
  {
    key: "Fasting Blood Glucose",
    label: "Fasting Blood Glucose",
    unit: "mg/dL",
    refLow: 70,
    refHigh: 100,
  },
] as const;

function normalizeTestName(name: string): string | null {
  const n = name.trim().toLowerCase();
  if (
    [
      "hba1c",
      "hb a1c",
      "a1c",
      "glycated hemoglobin",
      "glycosylated hemoglobin",
      "haemoglobin a1c",
    ].includes(n)
  ) {
    return "HbA1c";
  }
  if (
    [
      "fbs",
      "fasting blood glucose",
      "fasting blood sugar",
      "fasting glucose",
      "glucose fasting",
      "glucose_fasting",
    ].includes(n)
  ) {
    return "Fasting Blood Glucose";
  }
  return null;
}

function parseNumeric(value: string | null): number | null {
  if (!value) return null;
  const match = value.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return match ? parseFloat(match[0]) : null;
}

function statusColor(status: LabStatus | null): string {
  switch (status) {
    case "high":
      return "#dc2626";
    case "low":
      return "#2563eb";
    case "borderline":
      return "#f59e0b";
    default:
      return "#16a34a";
  }
}

function shortDate(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

interface Point {
  date: string;
  value: number;
  status: LabStatus | null;
  unit: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function renderDot(props: any): ReactElement<SVGElement> {
  const { cx, cy, payload } = props;
  const color = statusColor((payload as Point | undefined)?.status ?? null);
  return (
    <circle
      cx={cx}
      cy={cy}
      r={5}
      fill={color}
      stroke="#fff"
      strokeWidth={1.5}
    />
  ) as unknown as ReactElement<SVGElement>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ChartTooltip({ active, payload, label }: any): React.ReactElement | null {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload as Point;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-medium text-slate-700">{shortDate(String(label))}</p>
      <p className="text-slate-600">
        {point.value} {point.unit}
      </p>
      <p className="font-medium capitalize" style={{ color: statusColor(point.status) }}>
        {point.status ?? "unknown"}
      </p>
    </div>
  );
}

interface LabTrendChartProps {
  documents: Document[];
}

export default function LabTrendChart({ documents }: LabTrendChartProps) {
  const [metricKey, setMetricKey] = useState<string>(METRICS[0].key);
  const metric = METRICS.find((m) => m.key === metricKey) ?? METRICS[0];

  const points = useMemo<Point[]>(() => {
    const arr: Point[] = [];
    for (const doc of documents) {
      for (const lab of doc.labResults) {
        if (normalizeTestName(lab.testName) !== metric.key) continue;
        const value = parseNumeric(lab.value);
        if (value == null) continue;
        arr.push({
          date: lab.testDate ?? doc.documentDate ?? "",
          value,
          status: lab.status,
          unit: lab.unit ?? metric.unit,
        });
      }
    }
    arr.sort((a, b) => (a.date < b.date ? -1 : 1));
    return arr;
  }, [documents, metric.key]);

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <Activity className="h-4 w-4 text-blue-600" />
          Lab Trends
        </h2>
        <div className="flex flex-wrap gap-2">
          {METRICS.map((m) => (
            <button
              key={m.key}
              onClick={() => setMetricKey(m.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                metricKey === m.key
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {points.length > 0 ? (
        <>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={points}
                margin={{ top: 10, right: 20, bottom: 0, left: -10 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 12 }}
                  tickFormatter={shortDate}
                />
                <YAxis tick={{ fontSize: 12 }} domain={["auto", "auto"]} />
                <Tooltip content={<ChartTooltip />} />
                {metric.refLow != null && metric.refHigh != null && (
                  <ReferenceArea
                    y1={metric.refLow}
                    y2={metric.refHigh}
                    fill="#22c55e"
                    fillOpacity={0.12}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="#2563eb"
                  strokeWidth={2}
                  dot={renderDot}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600" />
              Normal
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-500" />
              Borderline
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-600" />
              High / Low
            </span>
            <span className="ml-auto text-slate-400">
              Green band = reference range
            </span>
          </div>
        </>
      ) : (
        <p className="mt-4 text-sm text-slate-400">
          No {metric.label} values recorded yet.
        </p>
      )}
    </section>
  );
}
