import assert from "node:assert/strict";
import { test } from "node:test";
import Stripe from "stripe";
import { BillingError, billingConfig, hostedUrl, stripeApiVersion } from "../lib/billing/config.ts";
import { recurringCheckoutTerms } from "../lib/billing/operations.ts";
import { voluntaryRefundWindow } from "../lib/billing/policy.ts";
import { rawBody, readObject } from "../lib/billing/http.ts";
import { bindCompletedCheckout, reconcileCustomer } from "../lib/billing/reconcile.ts";
import { invoiceSettlement } from "../lib/billing/stripe-facts.ts";
import type { BillingProjection, BillingWork, PeriodProof } from "../lib/billing/store.ts";
import { billingEvents, eventCustomer, parseBillingEvent } from "../lib/billing/webhook.ts";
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

test("Stripe refund objects without livemode use the linked charge to verify the mode", async () => {
  const config = billingConfig(env)!;
  let live = false;
  config.stripe = { charges: { retrieve: async () => ({
    id: "ch_Fixture", livemode: live, customer: "cus_Fixture", payment_intent: "pi_Fixture",
  }) } } as unknown as Stripe;
  const event = { type: "refund.updated", data: { object: { id: "re_Fixture", object: "refund", charge: "ch_Fixture" } } } as unknown as Stripe.Event;
  assert.deepEqual(await eventCustomer(config, event), {
    customer: "cus_Fixture", exception: "re_Fixture", refundPaymentIntent: "pi_Fixture",
  });
  live = true;
  await assert.rejects(eventCustomer(config, event), /Incompatible Stripe charge/);
});

test("hosted Checkout presents fixed USD card billing and discloses eligibility and refunds", () => {
  const terms = recurringCheckoutTerms();
  assert.deepEqual(terms.allowed_payment_method_types, ["card"]);
  assert.equal(terms.payment_method_collection, "always");
  assert.equal(terms.currency, "usd");
  assert.deepEqual(terms.adaptive_pricing, { enabled: false });
  assert.match(terms.custom_text?.submit?.message ?? "", /Visa and Mastercard cards issued outside Brazil.*issuer approval.*Cards issued in Brazil/);
  assert.match(terms.custom_text?.submit?.message ?? "", /monthly by card in USD.*renew automatically/);
  assert.match(terms.custom_text?.submit?.message ?? "", /7 calendar days.*statutory consumer rights/);
});

test("voluntary refund window uses trusted instants and includes the seven-day boundary", () => {
  const paid = new Date("2026-12-01T23:59:59.950-03:00");
  const boundary = new Date("2026-12-09T02:59:59.950Z");
  for (const difference of [-1, 0, 1]) {
    const receipt = new Date(boundary.getTime() + difference);
    assert.deepEqual(voluntaryRefundWindow(paid, receipt), { deadline: boundary, withinWindow: difference <= 0 });
  }
  // Daylight-saving and later operator processing cannot change the result.
  const notice = new Date("2026-03-15T01:29:59-04:00");
  const spring = new Date("2026-03-08T00:30:00-05:00");
  assert.equal(voluntaryRefundWindow(spring, notice)?.withinWindow, true);
  assert.equal(voluntaryRefundWindow(paid, new Date("2026-12-15T00:00:00Z"))?.withinWindow, false);
  assert.equal(voluntaryRefundWindow(paid, new Date("2026-11-30T00:00:00Z")), null);
  assert.equal(voluntaryRefundWindow(new Date(NaN), boundary), null);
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
  const invoiceRefunds = new Map<string, number>();
  let cancelCalls = 0;
  let endedAt: number | null = null;
  let method = "card";
  let cancelFailure = false;
  let recurringSettings: Stripe.Subscription.PaymentSettings = {
    payment_method_types: ["card"], save_default_payment_method: "on_subscription", payment_method_options: null,
  };
  let settingsUpdates = 0;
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
      latest_invoice: invoices[0]?.id, status: paidState, ended_at: endedAt, payment_settings: recurringSettings, pending_update: pending ? {} : null,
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
    subscriptions: {
      list: async () => list([object()]), retrieve: async () => object(),
      update: async (id: string, params: Stripe.SubscriptionUpdateParams) => {
        assert.equal(id, subscription);
        assert.deepEqual(params, {
          payment_settings: { payment_method_types: ["card"], save_default_payment_method: "on_subscription" },
        });
        recurringSettings = { ...recurringSettings, payment_method_types: ["card"], save_default_payment_method: "on_subscription" };
        settingsUpdates++;
        return object();
      },
      cancel: async (id: string, params: Stripe.SubscriptionCancelParams) => {
        assert.equal(id, subscription);
        assert.deepEqual(params, { invoice_now: false, prorate: false });
        cancelCalls++;
        if (cancelFailure) throw new Error("Temporary cancellation failure");
        paidState = "canceled";
        endedAt = now();
        return object();
      },
    },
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
        const refund = invoiceRefunds.get(invoice) ?? refunded;
        return list([{ invoice, livemode: false, currency: "usd", amount_paid: amount, status: "paid",
          payment: { type: "payment_intent", payment_intent: { id: `pi_${invoice}`, customer, livemode: false, currency: "usd",
            status: "succeeded", payment_method: "pm_Recurring", latest_charge: { id: `ch_${invoice}`, customer, paid: true, captured: true,
              livemode: false, currency: "usd", payment_intent: `pi_${invoice}`, amount_captured: amount,
              payment_method: "pm_Recurring", payment_method_details: { type: method },
              amount_refunded: refund === 1 ? 1 : refund ? amount : 0, refunded: refund > 1, disputed } } },
        }]);
      },
    },
    refunds: { list: async ({ charge }: { charge: string }) => {
      if (exception) return list([{ status: "pending" }]);
      const invoice = invoices.find((entry) => charge === `ch_${entry.id}`)!;
      const refund = invoiceRefunds.get(invoice.id) ?? refunded;
      return list(refund ? [{ status: "succeeded", charge, currency: "usd", amount: refund === 1 ? 1 : invoice.amount_paid }] : []);
    } },
    disputes: { list: async () => list(disputed ? [{ status: "needs_response" }] : []) },
    subscriptionSchedules: { retrieve: async () => ({
      livemode: false, customer, subscription,
      phases: [{ start_date: range.end, items: [{ price: config.prices.starter.price, quantity: 1 }] }],
    }) },
  } as unknown as Stripe;
  const work = {
    account: { customer },
    context: async (_sub: string, refundInvoices: string[]) => ({
      trusted, periods: stored.filter((period) => Date.parse(period.end) > Date.now() ||
        refundInvoices.includes(period.base) || (period.upgrade && refundInvoices.includes(period.upgrade))),
    }),
    bindCheckout: async () => false,
    commit: async (_sub: string, state: BillingProjection, proofs: PeriodProof[], event?: string) => {
      projection = state;
      stored = [...new Map([...stored, ...proofs].map((proof) => [proof.start, proof])).values()];
      if (event) seen.add(event);
    },
  } as unknown as BillingWork;
  return {
    config, work, start, invoice, object, seen,
    effective: () => {
      const current = stored.find((proof) => proof.state === "confirmed" &&
        Date.parse(proof.start) <= Date.now() && Date.parse(proof.end) > Date.now());
      return current?.starterCoverage ? "starter" : current?.plan ?? "free";
    },
    proofs: () => stored,
    status: () => projection,
    setPlan: (value: PaidPlan) => { plan = value; },
    setStatus: (value: Stripe.Subscription.Status) => {
      paidState = value;
      endedAt = value === "canceled" ? now() : null;
    },
    pending: (value: boolean) => { pending = value; },
    cancel: (value: boolean) => { cancel = value; },
    schedule: () => { scheduled = true; },
    trusted: (value: boolean) => { trusted = value; },
    refund: (value: number, invoice?: Stripe.Invoice) => {
      if (invoice) invoiceRefunds.set(invoice.id, value);
      else refunded = value;
    },
    setMethod: (value: string) => { method = value; },
    failCancel: () => { cancelFailure = true; },
    recoverCancel: () => { cancelFailure = false; },
    cancellations: () => cancelCalls,
    preferAlternative: () => { recurringSettings = { ...recurringSettings, payment_method_types: ["card", "pix"] }; },
    settingsUpdates: () => settingsUpdates,
    dispute: (value: boolean) => { disputed = value; },
    refundPending: () => { exception = true; },
    transportFailure: (value: boolean) => { fail = value; },
    renewal: (boundary = now() - 30) => { range = { start: boundary, end: boundary + monthly }; },
    reconcile: (event?: string, canConfirm?: boolean, refundInvoices?: string[]) =>
      reconcileCustomer(config, work, catalog, event, canConfirm, refundInvoices),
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


test("card payment proof rejects non-card settlement on a subscription invoice", async () => {
  const f = fixture();
  f.invoice("starter");
  f.setMethod("pix");
  await f.reconcile();
  assert.equal(f.effective(), "free");
  f.setMethod("card");
  await f.reconcile();
  assert.equal(f.effective(), "starter");
});

test("verified subscriptions constrain future invoices to their Stripe-managed card", async () => {
  const f = fixture();
  f.preferAlternative();
  f.invoice("starter");
  await f.reconcile();
  await f.reconcile();
  assert.equal(f.effective(), "starter");
  assert.equal(f.settingsUpdates(), 1);
  assert.deepEqual(f.object().payment_settings.payment_method_types, ["card"]);
});

test("a full monthly refund stops renewal and retries a failed Stripe cancellation", async () => {
  const f = fixture();
  const initial = f.invoice("starter");
  await f.reconcile();
  f.refund(2, initial);
  f.failCancel();
  await assert.rejects(f.reconcile("evt_Refund"), /Temporary cancellation failure/);
  assert.equal(f.effective(), "free");
  assert.equal(f.seen.has("evt_Refund"), false);
  f.recoverCancel();
  await f.reconcile("evt_Refund");
  assert.equal(f.status()?.hasSubscription, false);
  assert.equal(f.cancellations(), 2);
  await f.reconcile("evt_Duplicate");
  assert.equal(f.cancellations(), 2);
});

test("renewal paid before a delayed prior-period refund keeps coverage without another renewal", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-15T10:00:00Z") });
  const f = fixture();
  const initial = f.invoice("starter");
  await f.reconcile();
  const boundary = f.start + monthly;
  t.mock.timers.setTime((boundary + 45) * 1000);
  f.renewal(boundary);
  const renewal = f.invoice("starter");
  await f.reconcile();
  assert.equal(f.effective(), "starter");
  f.refund(2, initial);
  await f.reconcile("evt_OlderRefund", true, [initial.id]);
  assert.equal(f.proofs().find((proof) => proof.base === initial.id)?.state, "revoked");
  assert.equal(f.proofs().find((proof) => proof.base === renewal.id)?.state, "confirmed");
  assert.equal(f.effective(), "starter");
  assert.equal(f.status()?.hasSubscription, false);
  assert.equal(f.cancellations(), 1);
});

test("a full refund of the current renewal withholds the renewed period and stops subsequent charges", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-15T10:00:00Z") });
  const f = fixture();
  f.invoice("starter");
  await f.reconcile();
  const boundary = f.start + monthly;
  t.mock.timers.setTime((boundary + 45) * 1000);
  f.renewal(boundary);
  const renewal = f.invoice("starter");
  await f.reconcile();
  f.refund(2, renewal);
  await f.reconcile("evt_RenewalRefund", true, [renewal.id]);
  assert.equal(f.effective(), "free");
  assert.equal(f.status()?.hasSubscription, false);
  assert.equal(f.cancellations(), 1);
});

test("period-end cancellation retains coverage to the boundary and rejects a later renewal", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-15T10:00:00Z") });
  const f = fixture();
  f.invoice("starter");
  f.cancel(true);
  await f.reconcile();
  assert.equal(f.status()?.nextPlan, "free");
  assert.equal(f.effective(), "starter");

  const boundary = f.start + monthly;
  t.mock.timers.setTime(boundary * 1000);
  f.setStatus("canceled");
  f.renewal(boundary);
  f.invoice("starter");
  await f.reconcile("evt_Canceled");
  assert.equal(f.effective(), "free");
  assert.equal(f.status()?.hasSubscription, false);
});

for (const observedUpgrade of [false, true]) {
  test(`an upgrade-only refund preserves independently paid Starter coverage (Pro observed: ${observedUpgrade})`, async () => {
    const f = fixture();
    const initial = f.invoice("starter");
    await f.reconcile();
    f.setPlan("pro");
    const adjustment = f.invoice("pro", "paid", true);
    if (observedUpgrade) {
      await f.reconcile();
      assert.equal(f.effective(), "pro");
    }
    f.refund(2, adjustment);
    await f.reconcile("evt_UpgradeRefund");
    await f.reconcile("evt_Duplicate");
    assert.equal(f.effective(), "starter");
    assert.equal(f.cancellations(), 0);
    assert.equal(f.proofs().length, 1);
    assert.equal(f.proofs()[0].start, iso(f.start));
    assert.equal(f.proofs()[0].end, iso(f.start + monthly));
    assert.equal(f.proofs()[0].base, initial.id);
    assert.equal(f.proofs()[0].upgrade, adjustment.id);
    assert.equal(Boolean(f.proofs()[0].starterCoverage), observedUpgrade);
    f.refund(2, initial);
    await f.reconcile("evt_BaseRefund");
    assert.equal(f.effective(), "free");
    assert.equal(f.cancellations(), 1);
  });
}
