import { isPaidPlan } from "@/lib/billing/types";
import PasswordAuthForm from "@/components/password-auth-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; plan?: string }>;
}) {
  const { reason, plan } = await searchParams;
  return <PasswordAuthForm mode="login" sessionExpired={reason === "session-expired"} billingPlan={isPaidPlan(plan) ? plan : undefined} />;
}
