import { connection } from "next/server";
import PasswordAuthForm from "@/components/password-auth-form";
import { getPublicBetaStatus } from "@/lib/auth/public-beta";

export default async function RegisterPage() {
  await connection();
  return <PasswordAuthForm mode="signup" betaStatus={await getPublicBetaStatus()} />;
}
