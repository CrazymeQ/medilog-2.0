import { getDocuments, getDocumentsForUser, getPatient } from "@/lib/data";
import { DEMO_PATIENT } from "@/lib/seed";
import { getShareLink, isShareLinkValid } from "@/lib/share";
import { getUserByUserId } from "@/lib/users";
import { SharedReportView } from "@/components/shared-report-view";

export const dynamic = "force-dynamic";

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

  let patientName = "";
  let patientSex: string | null = null;
  let patientBloodType: string | null = null;
  let patientConditions: string | null = null;
  let documents;
  let totalReportCount = 0;
  let sharedDocumentIds: string[] | null = null;

  if (isDemo) {
    const patient = await getPatient();
    documents = await getDocuments();
    totalReportCount = documents.length;
    patientName = patient.fullName;
    patientBloodType = patient.bloodType;
  } else {
    const link = await getShareLink(id);
    if (!link || !isShareLinkValid(link)) {
      return <SharedReportView patientName="" documents={[]} expired />;
    }
    const user = await getUserByUserId(link.user_id);
    if (!user) {
      return <SharedReportView patientName="" documents={[]} expired />;
    }

    patientName = user.name;
    patientSex = user.sex;
    patientConditions = user.medical_conditions;

    // Fetch every report for the chosen member, then apply the share's
    // selective scope. Medications and lab_results are hydrated per document
    // from document_id, so dropping unselected documents also drops their
    // labs and medications from the Doctor View.
    const allDocs = await getDocumentsForUser(link.user_id, memberId);
    totalReportCount = allDocs.length;

    const selected = Array.isArray(link.selected_document_ids)
      ? link.selected_document_ids.filter(
          (x): x is string => typeof x === "string" && x.length > 0,
        )
      : [];

    if (selected.length > 0) {
      sharedDocumentIds = selected;
      const selectedSet = new Set(selected);
      documents = allDocs.filter((doc) => selectedSet.has(doc.id));
    } else {
      documents = allDocs;
    }
  }

  const chronicConditions = patientConditions
    ? patientConditions
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  return (
    <SharedReportView
      patientName={patientName}
      patientMeta={{
        sex: patientSex ?? undefined,
        bloodGroup: patientBloodType ?? undefined,
        chronicConditions,
      }}
      documents={documents}
      scope={
        sharedDocumentIds && sharedDocumentIds.length > 0
          ? {
              type: "snapshot",
              sharedCount: documents.length,
              totalCount: Math.max(totalReportCount, documents.length),
            }
          : { type: "full", totalCount: documents.length }
      }
    />
  );
}
