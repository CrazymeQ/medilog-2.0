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

  if (isDemo) {
    const patient = await getPatient();
    documents = await getDocuments();
    patientName = patient.fullName;
    patientBloodType = patient.bloodType;
  } else {
    const link = await getShareLink(id);
    if (!link || !isShareLinkValid(link)) {
      return (
        <SharedReportView
          patientName=""
          documents={[]}
          expired
        />
      );
    }
    const user = await getUserByUserId(link.user_id);
    if (!user) {
      return (
        <SharedReportView
          patientName=""
          documents={[]}
          expired
        />
      );
    }

    patientName = user.name;
    patientSex = user.sex;
    patientConditions = user.medical_conditions;
    documents = await getDocumentsForUser(link.user_id, memberId);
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
    />
  );
}
