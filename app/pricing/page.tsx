import Image from "next/image";
import { billingSupportEmail, recurringBillingTerms, refundTerms, usdCardEligibility } from "@/lib/billing/policy";
import Link from "next/link";
import { connection } from "next/server";
import { getPublicBetaStatus } from "@/lib/auth/public-beta";
import { billingConfig } from "@/lib/billing/config";
import { billingCatalog } from "@/lib/billing/store";
import { PlanComparison, SharedPlanFeatures } from "@/components/billing/plan-comparison";
import type { PaidPlan } from "@/lib/billing/types";

export const metadata = { title: "Pricing | SaaSScout" };

export default async function PricingPage() {
  await connection();
  const [catalog, beta] = await Promise.all([billingCatalog().catch(() => null), getPublicBetaStatus()]);
  let purchasingEnabled = false;
  try { purchasingEnabled = billingConfig()?.purchases ?? false; } catch { /* Keep Free Beta available. */ }
  const freeHref = beta === "open" ? "/register" : "/#join-beta";

  function paidAction(plan: PaidPlan) {
    if (!purchasingEnabled) {
      return <p className="rounded-xl border border-white/10 px-4 py-3 text-center text-sm text-slate-300">Paid signup is currently unavailable</p>;
    }
    return (
      <div className="space-y-3 text-center">
        <Link href={`/billing?plan=${plan}`} className="block rounded-xl border border-violet-400/50 px-4 py-3 text-sm font-semibold text-violet-100 hover:bg-violet-500/20">
          Choose {catalog?.[plan].display_name}
        </Link>
        {beta === "open" && <Link href={`/register?plan=${plan}`} className="text-sm text-violet-200 hover:underline">Create an account</Link>}
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#050816] text-white">
      <nav aria-label="Pricing navigation" className="border-b border-white/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <Link href="/"><Image src="/brand/logo-main.png" alt="SaaSScout home" width={144} height={42} /></Link>
          <Link href="/login" className="text-sm font-semibold text-violet-200 hover:underline">Sign in</Link>
        </div>
      </nav>
      <div className="mx-auto max-w-6xl px-5 py-12 sm:py-20">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">SaaSScout pricing</h1>
        <p className="mt-4 max-w-3xl text-lg text-slate-300">
          Discover market problems, investigate the evidence and validate your ideas.
          Choose a plan based on how much research you want to run.
        </p>
        {catalog ? (
          <section aria-labelledby="pricing-comparison" className="mt-10">
            <h2 id="pricing-comparison" className="sr-only">Compare plans</h2>
            <p className="mb-4 max-w-3xl text-sm leading-relaxed text-slate-300">{usdCardEligibility}</p>
            <PlanComparison catalog={catalog} actions={{
              free: <Link href={freeHref} className="block rounded-xl bg-violet-600 px-4 py-3 text-center text-sm font-semibold hover:bg-violet-500">
                {beta === "open" ? "Join the Free Beta" : "View Beta access"}
              </Link>,
              starter: paidAction("starter"),
              pro: paidAction("pro"),
            }} />
          </section>
        ) : (
          <p role="status" className="mt-8 rounded-xl border border-white/10 p-4">
            Plan details are temporarily unavailable. <Link href={freeHref} className="text-violet-200 underline">View Free Beta access</Link>
          </p>
        )}
        <div className="mt-9 grid gap-8 border-t border-white/10 pt-8 md:grid-cols-2">
          <section>
            <h2 className="text-xl font-semibold">Included with every plan</h2>
            <SharedPlanFeatures />
          </section>
          <section>
            <h2 className="text-xl font-semibold">Monthly billing</h2>
            <p className="mt-2 text-slate-300">
              {recurringBillingTerms} Unused admissions expire at the period boundary. No automatic overage charges.
            </p>
            <p className="mt-3 text-slate-300">{refundTerms}</p>
            <div className="mt-3 flex flex-wrap gap-4 text-sm">
              <a href={`mailto:${billingSupportEmail}?subject=SaaSScout%20refund%20request`} className="text-violet-200 underline">Request a refund by email</a>
              <Link href="/terms#billing" className="text-violet-200 underline">Billing terms</Link>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
