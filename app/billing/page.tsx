import { isPaidPlan } from "@/lib/billing/types";
import BillingWorkspace from "./workspace";

export const metadata = { title: "Plans & Billing | SaaSScout" };

export default async function BillingPage({ searchParams }: PageProps<"/billing">) {
  const { plan, checkout } = await searchParams;
  return <BillingWorkspace selectedPlan={isPaidPlan(plan) ? plan : undefined}
    returned={checkout === "returned"} cancelled={checkout === "cancelled"} />;
}
