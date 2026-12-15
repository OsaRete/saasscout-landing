import "server-only";
import type Stripe from "stripe";
import { BillingError, stripeId, type BillingConfig } from "./config.ts";
import type { BillingProjection, BillingWork, PeriodProof } from "./store.ts";
import { belongsToInvoice, bounded, invoiceSettlement, monthlyLine, upgradeAdjustment, verifiedItem } from "./stripe-facts.ts";
import type { CommercialCatalog, PaidPlan } from "./types.ts";

const checkoutAttempt = /^[0-9a-f-]{36}$/;
export const ended = (subscription: Stripe.Subscription) =>
  subscription.status === "canceled" || subscription.status === "incomplete_expired";

export async function bindCompletedCheckout(config: BillingConfig, work: BillingWork, session: Stripe.Checkout.Session) {
  const subscription = stripeId(session.subscription);
  const attempt = session.metadata?.saasscout_checkout;
  if (session.livemode !== config.live || session.mode !== "subscription" || session.status !== "complete" ||
      stripeId(session.customer) !== work.account.customer || !attempt || !checkoutAttempt.test(attempt) || !subscription) return false;
  return work.bindCheckout(attempt, session.id, subscription);
}

async function trustedSubscription(config: BillingConfig, work: BillingWork, subscription: Stripe.Subscription) {
  let context = await work.context(subscription.id);
  if (context.trusted) return context;
  const sessions = bounded(await config.stripe.checkout.sessions.list({ subscription: subscription.id, limit: 5 }));
  for (const session of sessions) {
    if (await bindCompletedCheckout(config, work, session)) {
      context = await work.context(subscription.id);
      break;
    }
  }
  return context;
}

export async function customerSubscriptions(config: BillingConfig, customer: string) {
  const page = await config.stripe.subscriptions.list({ customer, status: "all", limit: 50 });
  if (page.has_more) throw new BillingError("Billing subscription history requires operator review.");
  return page.data;
}

async function invoiceLines(config: BillingConfig, invoice: Stripe.Invoice) {
  if (!invoice.lines.has_more) return invoice.lines.data;
  return bounded(await config.stripe.invoices.listLineItems(invoice.id, { limit: 25 }));
}

export async function scheduledChange(config: BillingConfig, subscription: Stripe.Subscription,
  plan: PaidPlan, end: number): Promise<"starter" | "free" | null> {
  if (subscription.cancel_at_period_end || subscription.cancel_at === end) return "free";
  const scheduleId = stripeId(subscription.schedule);
  if (plan !== "pro" || !scheduleId) return null;
  const schedule = await config.stripe.subscriptionSchedules.retrieve(scheduleId);
  if (schedule.livemode !== config.live || stripeId(schedule.subscription) !== subscription.id ||
      stripeId(schedule.customer) !== stripeId(subscription.customer)) throw new BillingError("Schedule requires billing review.");
  const phase = schedule.phases.find((phase) => phase.start_date === end);
  if (phase?.items.length === 1 && phase.items[0].quantity === 1 &&
      stripeId(phase.items[0].price) === config.prices.starter.price) return "starter";
  return null;
}

const iso = (timestamp: number) => new Date(timestamp * 1000).toISOString();

export async function reconcileCustomer(config: BillingConfig, work: BillingWork, catalog: CommercialCatalog, event?: string,
  canConfirm = true) {
  const customer = work.account.customer;
  if (!customer) throw new BillingError("Billing profile is incomplete.");
  const subscriptions = await customerSubscriptions(config, customer);
  const open = subscriptions.filter((subscription) => !ended(subscription));
  if (open.length > 1) {
    throw new BillingError("Multiple subscriptions require operator review.");
  }
  const selected = open[0] ?? subscriptions[0];
  const checkout = work.account.lastCheckout;
  if (!selected) {
    const session = checkout?.session_ref ? await config.stripe.checkout.sessions.retrieve(checkout.session_ref) : null;
    const status = !canConfirm ? "payment_exception" : session?.status === "expired" ? "free" :
      checkout && Date.parse(checkout.expires_at) > Date.now() ? "checkout" : "free";
    await work.commit(null, { status, hasSubscription: false }, [], event);
    return { selected: null, projection: { status, hasSubscription: false } as BillingProjection };
  }
  const subscription = await config.stripe.subscriptions.retrieve(selected.id);
  const context = await trustedSubscription(config, work, subscription);
  if (stripeId(subscription.customer) !== customer || !context.trusted) {
    const projection: BillingProjection = { status: "pending", hasSubscription: !ended(subscription) };
    await work.commit(null, projection, [], event);
    return { selected: null, projection };
  }

  const itemFacts = verifiedItem(config, subscription, catalog);
  const hasSubscription = !ended(subscription);
  const nextPlan = itemFacts ? await scheduledChange(config, subscription, itemFacts.plan, itemFacts.end) : null;
  const now = Math.floor(Date.now() / 1000);
  const periods = new Map<string, PeriodProof>();
  let exception = !canConfirm;
  const settlements = new Map<string, Awaited<ReturnType<typeof invoiceSettlement>>>();
  async function settle(invoice: Stripe.Invoice, allowZero = false) {
    const known = settlements.get(invoice.id);
    if (known) return known;
    const result = await invoiceSettlement(config, invoice, allowZero);
    settlements.set(invoice.id, result);
    return result;
  }
  async function checkProof(reference: string, allowZero = false) {
    const invoice = await config.stripe.invoices.retrieve(reference);
    if (!belongsToInvoice(config, invoice, customer!, subscription.id)) return "exception";
    return settle(invoice, allowZero);
  }
  for (const proof of context.periods) {
    const base = await checkProof(proof.base);
    const upgrade = proof.upgrade ? await checkProof(proof.upgrade, true) : "paid";
    const valid = base === "paid" && upgrade === "paid";
    exception ||= !valid;
    periods.set(proof.start, { ...proof, state: valid && (canConfirm || proof.state === "confirmed") ? "confirmed" : "revoked",
      next: itemFacts && Date.parse(proof.end) === itemFacts.end * 1000 && (nextPlan !== "starter" || proof.plan === "pro") ? nextPlan : null });
  }

  if (!itemFacts) {
    const projection: BillingProjection = { status: "payment_exception", hasSubscription };
    await work.commit(subscription.id, projection, [...periods.values()], event);
    return { selected: null, projection };
  }

  const { plan, item, start, end } = itemFacts;
  const latestId = stripeId(subscription.latest_invoice);
  const latest = latestId ? await config.stripe.invoices.retrieve(latestId) : null;
  const paymentInvoice = latest && belongsToInvoice(config, latest, customer, subscription.id) &&
    latest.status === "open" ? latest.id : null;
  if (!exception && start <= now && now < end && end - start >= 2_419_200 && end - start <= 2_678_400 &&
      (!periods.has(iso(start)) || periods.get(iso(start))?.plan !== plan)) {
    const invoices = bounded(await config.stripe.invoices.list({
      customer, subscription: subscription.id, created: { gte: start - 172_800 }, limit: 25,
    })).filter((invoice) => belongsToInvoice(config, invoice, customer, subscription.id));
    const baseCandidates = invoices.filter((invoice) => invoice.billing_reason === "subscription_create" ||
      invoice.billing_reason === "subscription_cycle");
    for (const base of baseCandidates) {
      const lines = await invoiceLines(config, base);
      const fullPlan = monthlyLine(config, lines, plan, subscription.id, item.id, start, end, catalog[plan].monthly_price_minor);
      const starterBase = plan === "pro" &&
        monthlyLine(config, lines, "starter", subscription.id, item.id, start, end, catalog.starter.monthly_price_minor);
      if (!fullPlan && !starterBase) continue;
      const settlement = await settle(base);
      if (settlement === "exception") { exception = true; break; }
      if (settlement !== "paid") continue;
      let adjustment: Stripe.Invoice | undefined;
      if (!fullPlan && starterBase) {
        for (const invoice of invoices.filter((invoice) => invoice.billing_reason === "subscription_update" && invoice.created >= base.created)) {
          if (!upgradeAdjustment(config, invoice, await invoiceLines(config, invoice), subscription.id, item.id, start, end, starterBase)) continue;
          const result = await settle(invoice, true);
          if (result === "exception") { exception = true; break; }
          if (result === "paid") { adjustment = invoice; break; }
        }
        if (!adjustment || exception) break;
      }
      periods.set(iso(start), { start: iso(start), end: iso(end), plan, state: "confirmed",
        next: nextPlan, base: base.id, upgrade: adjustment?.id ?? null });
      break;
    }
  }

  const current = [...periods.values()].some((period) => period.state === "confirmed" &&
    Date.parse(period.start) <= now * 1000 && Date.parse(period.end) > now * 1000);
  const attempted = latest?.attempted || subscription.status === "past_due" || subscription.status === "unpaid";
  const projection: BillingProjection = {
    status: exception ? "payment_exception" : paymentInvoice && attempted ? "payment_failed" :
      subscription.pending_update ? "pending" : current ? "active" : !hasSubscription ? "expired" : "pending",
    nextPlan, changeAt: nextPlan ? iso(end) : null, paymentInvoice, hasSubscription,
  };
  await work.commit(subscription.id, projection, [...periods.values()], event);
  return { selected: { subscription, ...itemFacts, nextPlan }, projection };
}
