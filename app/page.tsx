import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { readSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import MediLogApp from "@/components/medi-log-app";

export const dynamic = "force-dynamic";

export default async function Home() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? readSessionToken(token) : null;

  // Not logged in → show the sign-in experience.
  if (!session) {
    redirect("/login");
  }

  return <MediLogApp />;
}
