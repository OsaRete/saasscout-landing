import assert from "node:assert/strict";
import { test } from "node:test";
import Stripe from "stripe";
import { BillingError, billingConfig, hostedUrl, stripeApiVersion } from "../lib/billing/config.ts";
import { rawBody, readObject } from "../lib/billing/http.ts";
import { bindCompletedCheckout, reconcileCustomer } from "../lib/billing/reconcile.ts";
import { invoiceSettlement } from "../lib/billing/stripe-facts.ts";
import type { BillingProjection, BillingWork, PeriodProof } from "../lib/billing/store.ts";
import { billingEvents, parseBillingEvent } from "../lib/billing/webhook.ts";
import type { CommercialCatalog, PaidPlan } from "../lib/billing/types.ts";

const env = {
  BILLING_STRIPE_MODE: "sandbox",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:58731",
  BILLING_SANDBOX_APP_ORIGIN: "http://localhost:3112",
  BILLING_SANDBOX_ACCOUNT_ID: "acct_Fixture",
  BILLING_SANDBOX_SECRET_KEY: "sk_test_Fixture",
  BILLING_SANDBOX_WEBHOOK_SECRET: "whsec_Fixture",
  BILLING_SANDBOX_PORTAL_CONFIGURATION: "bpc_Fixture",
  BILLING_SANDBOX_STARTER_PRICE: "price_Starter",
  BILLING_SANDBOX_STARTER_PRODUCT: "prod_Starter",
  BILLING_SANDBOX_PRO_PRICE: "price_Pro",
  BILLING_SANDBOX_PRO_PRODUCT: "prod_Pro",
};
const catalog: CommercialCatalog = {
  free: { display_name: "Free", currency: "USD", monthly_price_minor: 0, discovery_limit: 3, scan_limit: 3, validation_limit: 2 },
  starter: { display_name: "Starter", currency: "USD", monthly_price_minor: 1900, discovery_limit: 15, scan_limit: 15, validation_limit: 10 },
  pro: { display_name: "Pro", currency: "USD", monthly_price_minor: 3900, discovery_limit: 40, scan_limit: 40, validation_limit: 30 },
};

test("only explicitly enabled Sandbox purchasing on loopback accepts test keys", () => {
  assert.equal(billingConfig({}), null);
  assert.equal(billingConfig(env)?.purchases, false);
  assert.equal(billingConfig({ ...env, BILLING_SANDBOX_PURCHASES: "enabled" })?.purchases, true);
  assert.throws(() => billingConfig({ ...env, BILLING_SANDBOX_SECRET_KEY: "sk_live_Fixture" }), BillingError);
  assert.throws(() => billingConfig({ ...env, NEXT_PUBLIC_SUPABASE_URL: "https://different.example.test" }), BillingError);
  assert.throws(() => billingConfig({ ...env, VERCEL_ENV: "production" }), BillingError);
  assert.throws(() => hostedUrl("https://checkout.stripe.com@other.example.test", "checkout.stripe.com"), BillingError);
});

test("Checkout refuses browser price, amount, customer and redirect parameters", async () => {
  const request = (value: unknown) => new Request("http://localhost", { method: "POST", body: JSON.stringify(value) });
  assert.deepEqual(await readObject(request({ plan: "starter" }), ["plan"]), { plan: "starter" });
  for (const extra of [{ price: "price_Attacker" }, { amount: 2 }, { customer: "cus_Other" }, { returnUrl: "https://other.example.test" }]) {
    await assert.rejects(readObject(request({ plan: "starter", ...extra }), ["plan"]), /Invalid billing request/);
  }
  await assert.rejects(rawBody(request("x".repeat(100)), 32), /too large/);
});

test("Stripe SDK verifies the original bytes, version, mode, and timestamp", () => {
  const config = billingConfig(env)!;
  assert.ok(billingEvents.includes("invoice.paid"));
  const event = { id: "evt_Fixture", type: "invoice.paid", api_version: stripeApiVersion, livemode: false };
  const sign = (payload: string, timestamp = Math.floor(Date.now() / 1000)) =>
    config.stripe.webhooks.generateTestHeaderString({ payload, timestamp, secret: config.signingSecret });
  const payload = JSON.stringify(event);
  assert.equal(parseBillingEvent(config, Buffer.from(payload), sign(payload))?.id, event.id);
  assert.throws(() => parseBillingEvent(config, Buffer.from(payload + " "), sign(payload)), /signature/);
  assert.throws(() => parseBillingEvent(config, Buffer.from(payload), sign(payload, Math.floor(Date.now() / 1000) - 400)), /signature/);
  for (const wrong of [{ livemode: true }, { api_version: "old" }, { account: "acct_Other" }]) {
    const changed = JSON.stringify({ ...event, ...wrong });
    assert.throws(() => parseBillingEvent(config, Buffer.from(changed), sign(changed)), /Incompatible/);
  }
});

const list = <T>(data: T[]) => ({ data, has_more: false });
const now = () => Math.floor(Date.now() / 1000);
const monthly = 30 * 86400;
const iso = (time: number) => new Date(time * 1000).toISOString();

function fixture(initial: PaidPlan = "starter") {
  const config = billingConfig(env)!;
  const start = now() - 900;
  const customer = "cus_Founder";
  const subscription = "sub_Trusted";
  const invoices: Stripe.Invoice[] = [];
  let invoiceId = 0;
  let disputed = false;
  let refunded = 0;
  let exception = false;
  let plan = initial;
  let range = { start, end: start + monthly };
  let paidState: Stripe.Subscription.Status = "active";
  let pending = false;
  let cancel = false;
  let scheduled = false;
  let trusted = true;
  let stored: PeriodProof[] = [];
  let projection: BillingProjection | null = null;
  let fail = false;
  const seen = new Set<string>();

  function line(which: PaidPlan, amount: number, prorated = false) {
    return {
      id: `il_${which}`, livemode: false, currency: "usd", amount, quantity: 1,
      period: { start: range.start + (prorated ? 300 : 0), end: range.end },
      parent: { subscription_item_details: { subscription, subscription_item: "si_One", proration: prorated } },
      pricing: { price_details: config.prices[which] },
    };
  }
  function invoice(which: PaidPlan, status: Stripe.Invoice.Status = "paid", upgrade = false, amount?: number) {
    const cents = amount ?? (upgrade ? 700 : catalog[which].monthly_price_minor);
    const invoice = {
      id: `in_${++invoiceId}`, customer, livemode: false, currency: "usd", status, attempted: true,
      amount_due: cents, amount_paid: status === "paid" ? cents : 0, amount_remaining: status === "paid" ? 0 : cents,
      parent: { subscription_details: { subscription } }, collection_method: "charge_automatically",
      billing_reason: upgrade ? "subscription_update" : invoiceId === 1 ? "subscription_create" : "subscription_cycle",
      created: range.start + (upgrade ? 300 : 0),
      lines: list(upgrade
        ? [line("pro", 1400, true), line("starter", -700, true)]
        : [line(which, catalog[which].monthly_price_minor)]),
    } as unknown as Stripe.Invoice;
    invoices.unshift(invoice);
    return invoice;
  }
  function object() {
    return {
      id: subscription, customer, livemode: false, currency: "usd", collection_method: "charge_automatically",
      latest_invoice: invoices[0]?.id, status: paidState, pending_update: pending ? {} : null,
      cancel_at_period_end: cancel, schedule: scheduled ? "sub_sched_Next" : null,
      items: list([{
        id: "si_One", current_period_start: range.start, current_period_end: range.end, quantity: 1,
        price: { id: config.prices[plan].price, product: config.prices[plan].product, currency: "usd",
          unit_amount: catalog[plan].monthly_price_minor, active: true, livemode: false, billing_scheme: "per_unit",
          recurring: { interval: "month", interval_count: 1, usage_type: "licensed" } },
      }]),
    };
  }
  config.stripe = {
    subscriptions: { list: async () => list([object()]), retrieve: async () => object() },
    checkout: { sessions: { list: async () => list([]) } },
    invoices: {
      list: async () => list(invoices),
      retrieve: async (id: string) => {
        if (fail) throw new Error("Synthetic transport interruption");
        return invoices.find((invoice) => invoice.id === id);
      },
    },
    invoicePayments: {
      list: async ({ invoice }: { invoice: string }) => {
        const verified = invoices.find((entry) => entry.id === invoice)!;
        const amount = verified.amount_paid;
        return list([{ invoice, livemode: false, currency: "usd", amount_paid: amount, status: "paid",
          payment: { type: "payment_intent", payment_intent: { id: "pi_Paid", customer, livemode: false, currency: "usd",
            status: "succeeded", latest_charge: { id: "ch_Paid", customer, paid: true, captured: true,
              livemode: false, currency: "usd", payment_intent: "pi_Paid", amount_captured: amount,
              amount_refunded: refunded === 1 ? 1 : refunded ? amount : 0, refunded: refunded > 1, disputed } } },
        }]);
      },
    },
    refunds: { list: async () => list(exception ? [{ status: "pending" }] : []) },
    disputes: { list: async () => list(disputed ? [{ status: "needs_response" }] : []) },
    subscriptionSchedules: { retrieve: async () => ({
      livemode: false, customer, subscription,
      phases: [{ start_date: range.end, items: [{ price: config.prices.starter.price, quantity: 1 }] }],
    }) },
  } as unknown as Stripe;
  const work = {
    account: { customer },
    context: async () => ({ trusted, periods: stored.filter((period) => Date.parse(period.end) > Date.now()) }),
    bindCheckout: async () => false,
    commit: async (_sub: string, state: BillingProjection, proofs: PeriodProof[], event?: string) => {
      projection = state;
      stored = proofs;
      if (event) seen.add(event);
    },
  } as unknown as BillingWork;
  return {
    config, work, start, invoice, object, seen,
    effective: () => stored.find((proof) => proof.state === "confirmed")?.plan ?? "free",
    proofs: () => stored,
    status: () => projection,
    setPlan: (value: PaidPlan) => { plan = value; },
    setStatus: (value: Stripe.Subscription.Status) => { paidState = value; },
    pending: (value: boolean) => { pending = value; },
    cancel: (value: boolean) => { cancel = value; },
    schedule: () => { scheduled = true; },
    trusted: (value: boolean) => { trusted = value; },
    refund: (value: number) => { refunded = value; },
    dispute: (value: boolean) => { disputed = value; },
    refundPending: () => { exception = true; },
    transportFailure: (value: boolean) => { fail = value; },
    renewal: () => { range = { start: now() - 30, end: now() - 30 + monthly }; },
    reconcile: (event?: string, canConfirm?: boolean) => reconcileCustomer(config, work, catalog, event, canConfirm),
  };
}

for (const plan of ["starter", "pro"] as const) {
  test(`payment, rather than active subscription status, establishes ${plan}`, async () => {
    const f = fixture(plan);
    const invoice = f.invoice(plan, "open");
    await f.reconcile();
    assert.equal(f.effective(), "free");
    assert.equal(f.status()?.status, "payment_failed");
    invoice.status = "paid";
    invoice.amount_paid = invoice.amount_due;
    invoice.amount_remaining = 0;
    await f.reconcile("evt_Paid");
    await f.reconcile("evt_Older");
    await f.reconcile("evt_Paid");
    assert.equal(f.effective(), plan);
    assert.equal(f.proofs().length, 1);
    assert.equal(f.proofs()[0].end, iso(f.start + monthly));
    assert.equal(f.seen.size, 2);
  });
}

test("forged Checkout metadata and unregistered subscriptions grant no period", async () => {
  const f = fixture();
  f.invoice("starter");
  f.trusted(false);
  const candidate = {
    id: "cs_test_Forged", livemode: false, mode: "subscription", status: "complete",
    metadata: { saasscout_checkout: "01bbbc53-1204-7cad-bba4-fd4edd4c8eb7" },
    customer: "cus_Founder", subscription: "sub_Other",
  } as unknown as Stripe.Checkout.Session;
  assert.equal(await bindCompletedCheckout(f.config, f.work, candidate), false);
  assert.equal(await bindCompletedCheckout(f.config, f.work, { ...candidate, customer: "cus_Other" }), false);
  await f.reconcile();
  assert.equal(f.effective(), "free");
});

test("a failed Starter upgrade keeps Starter; a settled proration keeps the same boundary", async () => {
  const f = fixture();
  f.invoice("starter");
  await f.reconcile();
  f.pending(true);
  const adjustment = f.invoice("pro", "open", true);
  await f.reconcile();
  assert.equal(f.effective(), "starter");
  f.pending(false);
  f.setPlan("pro");
  adjustment.status = "paid";
  adjustment.amount_paid = adjustment.amount_due;
  adjustment.amount_remaining = 0;
  await f.reconcile();
  assert.equal(f.effective(), "pro");
  assert.equal(f.proofs()[0].start, iso(f.start));
  assert.equal(f.proofs()[0].upgrade, adjustment.id);
});

test("zero-due settled proration works while a zero-due monthly invoice grants no new period", async () => {
  const f = fixture("pro");
  f.invoice("starter");
  const adjustment = f.invoice("pro", "paid", true, 0);
  assert.equal(await invoiceSettlement(f.config, adjustment, false), "unpaid");
  await f.reconcile();
  assert.equal(f.effective(), "pro");
});

test("Pro downgrade, cancellation and reversal preserve paid Pro until its boundary", async () => {
  const f = fixture("pro");
  f.invoice("pro");
  f.schedule();
  await f.reconcile();
  assert.equal(f.proofs()[0].next, "starter");
  assert.equal(f.effective(), "pro");
  f.cancel(true);
  await f.reconcile();
  assert.equal(f.proofs()[0].next, "free");
  f.cancel(false);
  await f.reconcile();
  assert.equal(f.proofs()[0].next, "starter");
  assert.equal(f.proofs().length, 1);
});

test("failed renewal cannot add coverage; recovered settlement creates the next period", async () => {
  const f = fixture("pro");
  f.invoice("pro");
  await f.reconcile();
  f.renewal();
  f.setPlan("starter");
  const invoice = f.invoice("starter", "open");
  f.setStatus("past_due");
  await f.reconcile("evt_Failed");
  assert.equal(f.proofs().filter((period) => period.base === invoice.id).length, 0);
  invoice.status = "paid";
  invoice.amount_paid = invoice.amount_due;
  invoice.amount_remaining = 0;
  f.setStatus("active");
  await f.reconcile("evt_Recovered");
  assert.equal(f.proofs().find((period) => period.base === invoice.id)?.plan, "starter");
});

test("partial refunds preserve the period, full refunds and disputes revoke it, reversal restores it", async () => {
  const f = fixture("pro");
  f.invoice("pro");
  await f.reconcile();
  f.refund(1);
  await f.reconcile();
  assert.equal(f.effective(), "pro");
  f.dispute(true);
  await f.reconcile("evt_Dispute", false);
  assert.equal(f.effective(), "free");
  f.dispute(false);
  await f.reconcile("evt_Reversed");
  assert.equal(f.effective(), "pro");
  f.refund(2);
  await f.reconcile();
  assert.equal(f.effective(), "free");
});

test("open payment exceptions block new coverage and transient failures leave delivery uncommitted", async () => {
  const f = fixture();
  f.invoice("starter");
  f.transportFailure(true);
  await assert.rejects(f.reconcile("evt_Retry"), /transport interruption/);
  assert.equal(f.seen.has("evt_Retry"), false);
  f.transportFailure(false);
  await f.reconcile("evt_Retry", false);
  assert.equal(f.effective(), "free");
  f.refundPending();
  await f.reconcile();
  assert.equal(f.effective(), "free");
});
