import { JoinProfileView } from "@/components/join-profile-view";

export default async function JoinPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <JoinProfileView token={token} />;
}
