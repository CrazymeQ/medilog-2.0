export type VerificationStatus = "verified" | "unverified";

export function computeVerificationStatus(doc: {
  doctor_or_lab_name: string | null;
  has_doctor_signature: boolean;
}): VerificationStatus {
  const hasDoctorOrLab = Boolean(
    doc.doctor_or_lab_name && doc.doctor_or_lab_name.trim(),
  );
  return hasDoctorOrLab || doc.has_doctor_signature === true
    ? "verified"
    : "unverified";
}

export function normalizeVerificationStatus(
  status?: string | null,
): VerificationStatus {
  return status === "verified" ? "verified" : "unverified";
}
