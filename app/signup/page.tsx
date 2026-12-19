"use client";

import { useRouter } from "next/navigation";
import { SignupView, type SignupPayload } from "@/components/signup-view";

function ageFromDob(dob?: string): number | null {
  if (!dob) return null;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return age > 0 && age < 130 ? age : null;
}

export default function SignupPage() {
  const router = useRouter();

  async function handleSignup(
    payload: SignupPayload,
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: payload.name,
          email: payload.email,
          password: payload.password,
          mobile_no: payload.phone ?? "",
          sex: payload.sex ?? "",
          age: ageFromDob(payload.dob),
          medical_conditions: payload.chronicConditions.join(", "),
          // Extra clinical/consent fields are passed safely; the existing API
          // ignores unknown keys without breaking.
          dob: payload.dob ?? null,
          blood_group: payload.bloodGroup ?? null,
          allergies: payload.allergies,
          consents: payload.consents,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        return { ok: false, error: data?.error ?? "Could not create account." };
      }
      router.push("/");
      router.refresh();
      return { ok: true };
    } catch {
      return { ok: false, error: "Something went wrong. Please try again." };
    }
  }

  return <SignupView onSubmit={handleSignup} />;
}
