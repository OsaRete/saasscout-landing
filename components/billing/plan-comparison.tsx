import type { ReactNode } from "react";
import type { CommercialCatalog, Plan } from "@/lib/billing/types";

const descriptions: Record<Plan, string> = {
  free: "Explore your first ideas.",
  starter: "For founders actively exploring opportunities.",
  pro: "For founders running intensive research and validation.",
};

export function PlanComparison({ catalog, actions, currentPlan, selectedPlan }: {
  catalog: CommercialCatalog;
  actions: Record<Plan, ReactNode>;
  currentPlan?: Plan;
  selectedPlan?: Plan;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {(["free", "starter", "pro"] as const).map((plan) => {
        const item = catalog[plan];
        const highlighted = plan === (selectedPlan ?? "starter");
        return (
          <section key={plan} className={`flex flex-col rounded-2xl border p-5 ${highlighted ? "border-violet-400/50 bg-violet-500/10" : "border-white/10 bg-[#0B1020]"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xl font-semibold">{item.display_name}</h3>
              {plan === currentPlan && <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-violet-100">Current plan</span>}
            </div>
            <p className="mt-2 text-sm text-slate-300">{descriptions[plan]}</p>
            <p className="mt-5 text-3xl font-bold tracking-tight">
              <span>USD {item.monthly_price_minor / 100}</span>
              {plan !== "free" && <span className="text-sm font-normal text-slate-300"> / month</span>}
            </p>
            <ul className="mb-5 mt-4 space-y-2 text-sm leading-relaxed text-slate-100">
              <li className="text-slate-300">{plan === "free" ? "Each UTC calendar month" : "Each verified paid monthly billing period"}</li>
              <li>{item.discovery_limit} Discovery admissions</li>
              <li>{item.scan_limit} Scan admissions</li>
              <li>{item.validation_limit} cumulative Validation experiments per method</li>
              {plan === "free" && <li>No payment method required.</li>}
            </ul>
            {actions[plan] && <div className="mt-auto">{actions[plan]}</div>}
          </section>
        );
      })}
    </div>
  );
}

export function SharedPlanFeatures() {
  return (
    <p className="mt-2 text-sm leading-relaxed text-slate-300">
      Every plan includes eligible Weekly Intelligence editions and archives, private research history, all six Validation
      methods, and eligible Intelligence Reports and PDF exports. Contact a Professional is a separate inquiry for quoted services.
    </p>
  );
}
