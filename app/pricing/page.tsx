import Image from "next/image";
import { billingSupportEmail, recurringBillingTerms, refundTerms } from "@/lib/billing/policy";
import Link from "next/link";
import { connection } from "next/server";
import { getPublicBetaStatus } from "@/lib/auth/public-beta";
import { billingConfig } from "@/lib/billing/config";
import { billingCatalog } from "@/lib/billing/store";
import type { Plan } from "@/lib/billing/types";

export const metadata = { title: "Pricing | SaaSScout" };

export default async function PricingPage() {
  await connection();
  const [catalog, beta] = await Promise.all([billingCatalog().catch(() => null), getPublicBetaStatus()]);
  let purchasingEnabled = false;
  try { purchasingEnabled = billingConfig()?.purchases ?? false; } catch { /* Keep Free Beta available. */ }
  const freeHref = beta === "open" ? "/register" : "/#join-beta";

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
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {(["free", "starter", "pro"] as const satisfies readonly Plan[]).map((plan) => {
              const item = catalog[plan];
              const free = plan === "free";
              return (
                <section key={plan} className="flex flex-col rounded-3xl border border-white/10 bg-[#0B1020] p-6 sm:p-8">
                  <h2 className="text-xl font-semibold">{item.display_name}</h2>
                  <p className="mt-4 text-3xl font-bold">USD {item.monthly_price_minor / 100}
                    {!free && <span className="text-base font-normal text-slate-300"> / month</span>}
                  </p>
                  <p className="mt-4 text-sm text-slate-300">{free ? "Each UTC calendar month" : "Each verified monthly billing period"}</p>
                  <ul className="mb-6 mt-2 space-y-2 text-sm">
                    <li>{item.discovery_limit} Discovery admissions</li>
                    <li>{item.scan_limit} Scan admissions</li>
                    <li>{item.validation_limit} cumulative Validation experiments per method</li>
                  </ul>
                  {free ? (
                    <Link href={freeHref} className="mt-auto rounded-xl bg-violet-600 px-4 py-3 text-center text-sm font-semibold hover:bg-violet-500">
                      {beta === "open" ? "Join the Free Beta" : "View Beta access"}
                    </Link>
                  ) : purchasingEnabled ? (
                    <div className="mt-auto space-y-3 text-center">
                      <Link href={`/billing?plan=${plan}`} className="block rounded-xl border border-violet-400/50 px-4 py-3 text-sm font-semibold text-violet-100 hover:bg-violet-500/20">
                        Choose {item.display_name}
                      </Link>
                      {beta === "open" && <Link href={`/register?plan=${plan}`} className="text-sm text-violet-200 hover:underline">Create an account</Link>}
                    </div>
                  ) : (
                    <p className="mt-auto rounded-xl border border-white/10 px-4 py-3 text-center text-sm text-slate-300">
                      Paid signup is currently unavailable
                    </p>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <p role="status" className="mt-8 rounded-xl border border-white/10 p-4">
            Plan details are temporarily unavailable. <Link href={freeHref} className="text-violet-200 underline">View Free Beta access</Link>
          </p>
        )}
        <div className="mt-9 grid gap-8 border-t border-white/10 pt-8 md:grid-cols-2">
          <section>
            <h2 className="text-xl font-semibold">Included with every plan</h2>
            <p className="mt-2 text-slate-300">
              Weekly Intelligence and its archive, private research history, all six Validation methods,
              and eligible Intelligence Reports and PDF exports. Validation allowances are cumulative across your account.
            </p>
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
