import { ShieldAlert, ShieldCheck } from "lucide-react";
import { normalizeVerificationStatus } from "@/lib/verification";

interface VerificationBadgeProps {
  status?: string | null;
}

export default function VerificationBadge({ status }: VerificationBadgeProps) {
  const verified = normalizeVerificationStatus(status) === "verified";
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
        verified
          ? "bg-emerald-100 text-emerald-700"
          : "bg-amber-100 text-amber-700"
      }`}
    >
      {verified ? (
        <ShieldCheck className="h-3 w-3" />
      ) : (
        <ShieldAlert className="h-3 w-3" />
      )}
      {verified ? "Verified" : "Unverified"}
    </span>
  );
}
