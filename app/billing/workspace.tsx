"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/app/supabase";
import { PlanComparison, SharedPlanFeatures } from "@/components/billing/plan-comparison";
import { BillingFaq } from "@/components/billing/billing-faq";
import { usdCardEligibility } from "@/lib/billing/policy";
import { validationMethods } from "@/components/validation/methods";
import { planNames, type BillingStatus, type BillingView, type CommercialCatalog, type PaidPlan, type Usage } from "@/lib/billing/types";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const date = (value: string) => `${dateFormat.format(new Date(value))} UTC`;
const monthlyPrice = (minor: number) => `USD ${minor / 100}/month`;
const primary = "rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50";
const secondary = "rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-violet-100 hover:bg-white/5 disabled:opacity-50";
const statusMessages: Record<BillingStatus, string> = {
  free: "Free access",
  checkout: "Checkout started",
  pending: "Payment confirmation pending",
  payment_failed: "Payment needs attention",
  active: "Subscription active",
  expired: "Paid period ended",
  payment_exception: "Payment under review",
};

function UsageCard({ title, usage }: { title: string; usage: Usage }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-2 text-sm text-slate-300">{usage.used} used{usage.limit === null ? "" : ` of ${usage.limit}`}</p>
      <p className="mt-1 text-sm text-violet-200">{usage.remaining === null ? "Account exemption" : `${usage.remaining} remaining`}</p>
    </section>
  );
}

export default function BillingWorkspace({ selectedPlan, returned, cancelled }: {
  selectedPlan?: PaidPlan; returned: boolean; cancelled: boolean;
}) {
  const [view, setView] = useState<BillingView & { catalog: CommercialCatalog }>();
  const [auth, setAuth] = useState<"checking" | "signed_out" | "signed_in">("checking");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [cancellationOnly, setCancellationOnly] = useState(false);
  const [cancelConfirmed, setCancelConfirmed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const query = selectedPlan ? `?plan=${selectedPlan}` : "";

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;

    async function load() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (controller.signal.aborted) return;
        setAuth(session ? "signed_in" : "signed_out");
        if (!session) { setView(undefined); setCancellationOnly(false); return; }
        const response = await fetch("/api/billing", {
          headers: { Authorization: `Bearer ${session.access_token}` },
          signal: controller.signal,
        });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) setView(undefined);
          setCancellationOnly(response.status === 403);
          setError(data.error ?? "Billing details are temporarily unavailable.");
          return;
        }
        setCancellationOnly(false);
        setView(data);
        if (attempts++ < 18 && (data.billingStatus === "pending" ||
            returned && ["free", "checkout"].includes(data.billingStatus))) {
          timer = setTimeout(load, 2_000);
        }
      } catch {
        if (!controller.signal.aborted) setError("Billing details are temporarily unavailable.");
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [returned, refresh]);

  async function act(action: string, plan?: PaidPlan) {
    if (busy) return;
    setBusy(action);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setAuth("signed_out"); return; }
      const response = await fetch(`/api/billing/${action}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify(plan ? { plan } : {}),
      });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Billing is temporarily unavailable."); return; }
      if (result.url) { window.location.assign(result.url); return; }
      if (action === "cancel") {
        setCancelConfirmed(true);
        if (cancellationOnly) return;
      } else if (action === "resume") {
        setCancelConfirmed(false);
      }
      setRefresh((current) => current + 1);
    } catch {
      setError("Billing is temporarily unavailable. Please try again.");
    } finally {
      setBusy("");
    }
  }

  function requestCancellation() {
    if (window.confirm("Cancel renewal? You keep paid access through the end of any verified paid period. Use billing support for a refund request.")) {
      void act("cancel");
    }
  }

  const plan = view?.entitlement.plan;
  const usagePeriod = plan === "free" ? "UTC calendar month" : "verified billing period";
  const canCheckout = plan === "free" && view?.purchasingEnabled && !view.hasSubscription &&
    !view.purchaseAvailableAt && ["free", "checkout", "expired"].includes(view.billingStatus);
  const canChangePlan = view?.hasSubscription && view.managementEnabled && !view.nextPlan && view.billingStatus === "active";
  const awaitingPayment = plan === "free" && returned && (view?.billingStatus === "free" || view?.billingStatus === "checkout");
  const status = awaitingPayment ? "pending" : view?.billingStatus;
  const statusMessage = status === "free" && plan !== "free" ? "Verified paid access" : status && statusMessages[status];

  function checkoutAction(option: PaidPlan) {
    if (!canCheckout || awaitingPayment) return null;
    return (
      <button className={`${option === selectedPlan ? primary : secondary} w-full`} disabled={!!busy}
        onClick={() => void act("checkout", option)}>
        {view?.billingStatus === "checkout" && option === selectedPlan ? "Continue with" : "Choose"} {planNames[option]}
      </button>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 text-white sm:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">Plans &amp; Billing</h1>
          <p className="mt-2 text-sm text-slate-300">Choose the research and validation capacity that matches your ambitions.</p>
        </div>
        {view && <a href="#compare-plans" className={secondary}>Compare plans</a>}
      </header>
      {cancelConfirmed && <p role="status" className="mt-6 text-slate-200">Renewal is cancelled. Any verified paid period continues through its end date.</p>}
      {error && <p role="alert" className="mt-6 rounded-xl border border-amber-400/30 p-4 text-amber-100">{error}</p>}
      {auth === "checking" && !error && <p role="status" className="mt-8">Loading billing…</p>}
      {auth === "signed_out" && (
        <section className="mt-8 space-y-5 rounded-2xl border border-white/10 bg-[#0B1020] p-6">
          <h2 className="text-xl font-semibold">{selectedPlan ? `Continue with ${planNames[selectedPlan]}` : "Sign in to view Billing"}</h2>
          <div className="flex flex-wrap gap-3">
            <Link href={`/login${query}`} className={primary}>Sign in</Link>
            <Link href={`/register${query}`} className={secondary}>Create an account</Link>
          </div>
        </section>
      )}
      {auth === "signed_in" && !view && !error && <p role="status" className="mt-8">Loading subscription and usage…</p>}
      {auth === "signed_in" && view && plan && (
        <>
          <section className="mt-8 rounded-2xl border border-white/10 bg-[#0B1020] p-5 sm:p-6">
            <h2 className="text-2xl font-semibold">{planNames[plan]} plan</h2>
            <p className="mt-2 text-sm text-slate-300">{plan === "free" ? "No payment method required." : monthlyPrice(view.catalog[plan].monthly_price_minor)}</p>
            <p role="status" className="mt-2 text-slate-200">{statusMessage}</p>
            {plan !== "free" && <p className="mt-2 text-sm text-slate-300">Verified access through {date(view.entitlement.periodEnd)}.</p>}
            {view.billingStatus === "payment_failed" && (
              <p className="mt-2 text-sm text-slate-300">
                Review your open invoice or update your payment method. If Stripe reports a currency or cross-border restriction,
                use a Visa or Mastercard issued outside Brazil. Any current paid access continues through its verified date.
              </p>
            )}
            {(awaitingPayment || view.billingStatus === "pending") && (
              <p className="mt-2 text-sm text-slate-300">Your plan updates here after Stripe confirms payment and SaaSScout verifies the billing period.</p>
            )}
            {cancelled && view.billingStatus === "checkout" && <p className="mt-2 text-sm text-slate-300">You left Checkout. You can return to your session below.</p>}
            {view.changeAt && view.nextPlan && (
              <p className="mt-2 text-sm text-slate-300">
                {view.nextPlan === "free" ? "Renewal is cancelled." : "Starter is scheduled for your next paid period."} Change on {date(view.changeAt)}.
              </p>
            )}
            {view.billingStatus === "payment_exception" && <p className="mt-2 text-sm text-slate-300">Check your Stripe billing history for the affected payment.</p>}
            <div className="mt-5 flex flex-wrap gap-3">
              {view.managementEnabled && view.hasCustomer && <button className={secondary} disabled={!!busy} onClick={() => void act("portal")}>Manage subscription in Stripe</button>}
              {view.canPayInvoice && view.managementEnabled && <button className={primary} disabled={!!busy} onClick={() => void act("pay")}>Open Stripe invoice</button>}
              {(awaitingPayment || view.billingStatus === "pending" || error) && (
                <button className={secondary} onClick={() => { setError(""); setRefresh((current) => current + 1); }}>Refresh status</button>
              )}
              {view.hasSubscription && view.managementEnabled && (
                view.nextPlan === "free"
                  ? <button className={secondary} disabled={!!busy} onClick={() => void act("resume")}>Resume renewal</button>
                  : !cancelConfirmed && <button className={secondary} disabled={!!busy} onClick={requestCancellation}>Cancel at period end</button>
              )}
            </div>
          </section>

          <section aria-labelledby="research-usage" className="mt-8">
            <h2 id="research-usage" className="text-xl font-semibold">Research usage</h2>
            <p className="mt-2 text-sm text-slate-300">Current {usagePeriod} ends {date(view.entitlement.periodEnd)}.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <UsageCard title="Discovery" usage={view.entitlement.discovery} />
              <UsageCard title="Scan" usage={view.entitlement.scan} />
            </div>
          </section>

          <section id="compare-plans" aria-labelledby="compare-heading" className="mt-10 scroll-mt-20">
            <h2 id="compare-heading" className="text-2xl font-semibold">Build with evidence. Grow with confidence.</h2>
            <SharedPlanFeatures />
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">{usdCardEligibility}</p>
            {!view.purchasingEnabled && <p className="mt-3 text-sm text-slate-300">New paid subscriptions are currently unavailable.{view.managementEnabled && view.hasCustomer && " You can still manage your subscription."}</p>}
            {plan === "free" && !view.hasSubscription && view.purchasingEnabled && view.purchaseAvailableAt &&
              <p className="mt-3 text-sm text-slate-300">You can start a new subscription after {date(view.purchaseAvailableAt)}.</p>}
            {canCheckout && !awaitingPayment &&
              <p className="mt-3 text-sm text-slate-300">Stripe shows the recurring amount and collects your card when you subscribe.</p>}
            <div className="mt-4">
              <PlanComparison catalog={view.catalog} currentPlan={plan} selectedPlan={selectedPlan} actions={{
                free: null,
                starter: canChangePlan && plan === "pro"
                  ? <button className={`${secondary} w-full`} disabled={!!busy} onClick={() => void act("downgrade")}>Schedule Starter at renewal</button>
                  : checkoutAction("starter"),
                pro: canChangePlan && plan === "starter" && view.purchasingEnabled
                  ? <button className={`${primary} w-full`} disabled={!!busy} onClick={() => {
                    if (window.confirm(`Upgrade to Pro at ${monthlyPrice(view.catalog.pro.monthly_price_minor)}? Stripe will charge the prorated difference for this period, then renew monthly unless cancelled. Your renewal date stays the same.`)) void act("upgrade");
                  }}>Upgrade to Pro</button>
                  : checkoutAction("pro"),
              }} />
            </div>
            {busy && <p role="status" className="mt-3 text-sm text-slate-300">Updating billing…</p>}
          </section>

          <section aria-labelledby="validation-usage" className="mt-8">
            <h2 id="validation-usage" className="text-xl font-semibold">Validation usage</h2>
            <p className="mt-2 text-sm text-slate-300">Distinct experiments count cumulatively for each method.</p>
            <dl className="mt-4 divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#0B1020] px-5">
              {validationMethods.map(({ family, label }) => (
                <div key={family} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                  <dt>{label}</dt>
                  <dd className="text-slate-300">{view.validationUsed[family] ?? 0} used
                    {view.entitlement.validationPerMethod !== null && ` of ${view.entitlement.validationPerMethod} · ${view.entitlement.validationRemaining?.[family] ?? 0} remaining`}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </>
      )}
      {auth === "signed_in" && !view && error && (
        <button className={`${secondary} mt-4`} onClick={() => { setError(""); setRefresh((current) => current + 1); }}>Retry</button>
      )}
      {auth === "signed_in" && cancellationOnly && !cancelConfirmed && (
        <button className={`${secondary} mt-4`} disabled={!!busy} onClick={requestCancellation}>Cancel at period end</button>
      )}
      {auth !== "checking" && <div className="mt-10"><BillingFaq /></div>}
    </main>
  );
}
