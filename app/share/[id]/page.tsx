import {
  ExternalLink,
  FlaskConical,
  HeartPulse,
  Pill,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import { getDocuments, getDocumentsForUser, getPatient } from "@/lib/data";
import { DEMO_PATIENT } from "@/lib/seed";
import { getShareLink, isShareLinkValid } from "@/lib/share";
import { getUserByUserId } from "@/lib/users";
import type { LabStatus, Medication } from "@/lib/types";
import VerificationBadge from "@/components/verification-badge";

export const dynamic = "force-dynamic";

function statusBadge(status: LabStatus | null): string {
  switch (status) {
    case "high":
      return "bg-red-100 text-red-700";
    case "low":
      return "bg-blue-100 text-blue-700";
    case "borderline":
      return "bg-amber-100 text-amber-700";
    default:
      return "bg-emerald-100 text-emerald-700";
  }
}

function formatDate(date: string | null): string {
  if (!date) return "No date";
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function ExpiredState() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">
          Share link expired
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          This share link is expired, revoked, or doesn&apos;t exist. Please
          request a new QR code from the patient.
        </p>
      </div>
    </main>
  );
}

export default async function SharePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ memberId?: string }>;
}) {
  const { id } = await params;
  const memberId = (await searchParams)?.memberId?.trim() || null;

  const isDemo = id === DEMO_PATIENT.id;

  // ---- Token-based expiring share link (logged-in users) ----
  let token: string | null = null;
  let patientName = "";
  let patientAge: number | null = null;
  let patientSex: string | null = null;
  let patientConditions: string | null = null;
  let patientBloodType: string | null = null;
  let documents;

  if (isDemo) {
    const patient = await getPatient();
    documents = await getDocuments();
    patientName = patient.fullName;
    patientAge = patient.age;
    patientBloodType = patient.bloodType;
  } else {
    const link = await getShareLink(id);
    if (!link || !isShareLinkValid(link)) {
      return <ExpiredState />;
    }
    const user = await getUserByUserId(link.user_id);
    if (!user) return <ExpiredState />;

    token = link.token;
    patientName = user.name;
    patientAge = user.age;
    patientSex = user.sex;
    patientConditions = user.medical_conditions;
    documents = await getDocumentsForUser(link.user_id, memberId);
  }

  // Active medications: dedupe by name, keep the most recent occurrence.
  const newestFirst = [...documents].sort((a, b) =>
    (a.documentDate ?? "") < (b.documentDate ?? "") ? 1 : -1,
  );
  const medMap = new Map<string, Medication>();
  for (const doc of newestFirst) {
    for (const med of doc.medications) {
      if (!medMap.has(med.name)) medMap.set(med.name, med);
    }
  }
  const activeMedications = Array.from(medMap.values());

  // Recent lab results (latest 10).
  const recentLabs = documents
    .flatMap((doc) =>
      doc.labResults.map((lab) => ({
        ...lab,
        date: lab.testDate ?? doc.documentDate ?? "",
      })),
    )
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 10);

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <header className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
            <HeartPulse className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold">MediLog</h1>
            <p className="text-sm text-slate-500">30-Second Doctor Summary</p>
          </div>
        </header>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            Patient Overview
          </h2>
          <div className="mt-3 grid grid-cols-3 gap-4 text-sm">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Name
              </p>
              <p className="mt-1 font-medium text-slate-800">{patientName}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Age
              </p>
              <p className="mt-1 font-medium text-slate-800">
                {patientAge ?? "—"}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                {isDemo ? "Blood type" : "Sex"}
              </p>
              <p className="mt-1 font-medium text-slate-800">
                {isDemo ? (patientBloodType ?? "—") : (patientSex ?? "—")}
              </p>
            </div>
          </div>
          {patientConditions && (
            <p className="mt-3 text-sm text-slate-600">
              <span className="font-medium">Conditions: </span>
              {patientConditions}
            </p>
          )}
        </section>

        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Pill className="h-5 w-5 text-blue-600" />
            Active Medications
          </h2>
          {activeMedications.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">
              No medications on record.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {activeMedications.map((med) => (
                <li
                  key={med.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div>
                    <p className="font-medium text-slate-800">{med.name}</p>
                    <p className="text-sm text-slate-500">
                      {[med.dosage, med.frequency].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <VerificationBadge status={med.verificationStatus} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <FlaskConical className="h-5 w-5 text-blue-600" />
            Recent Lab Results
          </h2>
          {recentLabs.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">
              No lab results on record.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {recentLabs.map((lab) => (
                <li
                  key={lab.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div>
                    <p className="font-medium text-slate-800">{lab.testName}</p>
                    <p className="text-sm text-slate-500">
                      {lab.value} {lab.unit}
                      {lab.referenceRange ? ` · ref ${lab.referenceRange}` : ""}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusBadge(lab.status)}`}
                  >
                    {lab.status ?? "normal"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Stethoscope className="h-5 w-5 text-blue-600" />
            Timeline Records
          </h2>
          {documents.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">No records available.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {documents.map((doc) => (
                <li
                  key={doc.id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-900">
                        {doc.title ?? doc.documentType}
                      </p>
                      <p className="text-sm text-slate-500">
                        {doc.doctorOrLabName} · {formatDate(doc.documentDate)}
                      </p>
                      {doc.diagnosisOrSummary && (
                        <p className="mt-1 text-sm text-slate-600">
                          {doc.diagnosisOrSummary}
                        </p>
                      )}
                    </div>
                    <VerificationBadge status={doc.verificationStatus} />
                  </div>
                  {doc.medications.length > 0 && (
                    <p className="mt-2 text-xs text-slate-500">
                      💊 {doc.medications.map((m) => m.name).join(", ")}
                    </p>
                  )}
                  {doc.b2ObjectKey && (
                    <a
                      href={`/api/documents/${doc.id}/file${
                        token ? `?token=${encodeURIComponent(token)}` : ""
                      }`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      View original document
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="mt-6 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <p className="text-sm text-amber-800">
            This is an informational summary for review; not medical advice.
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          Shared via MediLog — {patientName}&apos;s health record
        </p>
      </div>
    </main>
  );
}
