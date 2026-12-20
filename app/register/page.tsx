import { connection } from "next/server";
import { isPaidPlan } from "@/lib/billing/types";
import PasswordAuthForm from "@/components/password-auth-form";
import { getPublicBetaStatus } from "@/lib/auth/public-beta";

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  await connection();
  const { plan } = await searchParams;
  return <PasswordAuthForm mode="signup" betaStatus={await getPublicBetaStatus()} billingPlan={isPaidPlan(plan) ? plan : undefined} />;
}
