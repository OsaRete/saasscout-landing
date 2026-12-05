import PasswordAuthForm from "@/components/password-auth-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  return <PasswordAuthForm mode="login" sessionExpired={reason === "session-expired"} />;
}
