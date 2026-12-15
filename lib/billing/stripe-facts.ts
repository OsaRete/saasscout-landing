import "server-only";
import type Stripe from "stripe";
import { BillingError, stripeId, type BillingConfig } from "./config.ts";
import type { CommercialCatalog, PaidPlan } from "./types.ts";

export function bounded<T>(page: { data: T[]; has_more: boolean }): T[] {
  if (page.has_more) throw new BillingError("Billing history requires operator review.");
  return page.data;
}

function matchesPrice(config: BillingConfig, price: Stripe.Price, plan: PaidPlan, catalog: CommercialCatalog, selling: boolean) {
  const mapped = config.prices[plan];
  return price.id === mapped.price && stripeId(price.product) === mapped.product &&
    price.livemode === config.live && (!selling || price.active) && price.currency === "usd" &&
    price.unit_amount === catalog[plan].monthly_price_minor && price.billing_scheme === "per_unit" &&
    price.recurring?.interval === "month" && price.recurring.interval_count === 1 &&
    price.recurring.usage_type === "licensed";
}

export async function verifySalePrice(config: BillingConfig, plan: PaidPlan, catalog: CommercialCatalog) {
  const price = await config.stripe.prices.retrieve(config.prices[plan].price, { expand: ["product"] });
  const product = price.product;
  if (!matchesPrice(config, price, plan, catalog, true) || typeof product === "string" ||
      product.deleted || !product.active || product.livemode !== config.live) {
    throw new BillingError("This plan is temporarily unavailable.");
  }
  return price.id;
}

export function verifiedItem(config: BillingConfig, subscription: Stripe.Subscription, catalog: CommercialCatalog) {
  const [item] = subscription.items.data;
  if (subscription.livemode !== config.live || subscription.currency !== "usd" ||
      subscription.collection_method !== "charge_automatically" || subscription.items.has_more ||
      subscription.items.data.length !== 1 || !item || item.quantity !== 1) return null;
  const plan = (["starter", "pro"] as const).find((candidate) => matchesPrice(config, item.price, candidate, catalog, false));
  if (!plan) return null;
  return { item, plan, start: item.current_period_start, end: item.current_period_end };
}

export function belongsToInvoice(config: BillingConfig, invoice: Stripe.Invoice, customer: string, subscription: string) {
  return invoice.livemode === config.live && invoice.currency === "usd" &&
    stripeId(invoice.customer) === customer && invoice.collection_method === "charge_automatically" &&
    stripeId(invoice.parent?.subscription_details?.subscription) === subscription;
}

function planLine(config: BillingConfig, line: Stripe.InvoiceLineItem, plan: PaidPlan, subscription: string, item: string) {
  const source = line.parent?.subscription_item_details;
  const details = line.pricing?.price_details;
  return line.livemode === config.live && line.currency === "usd" && source?.subscription === subscription &&
    source.subscription_item === item && stripeId(details?.price) === config.prices[plan].price &&
    details?.product === config.prices[plan].product;
}

export function monthlyLine(config: BillingConfig, lines: Stripe.InvoiceLineItem[], plan: PaidPlan,
  subscription: string, item: string, start: number, end: number, listAmount: number) {
  return lines.find((line) => planLine(config, line, plan, subscription, item) &&
    !line.parent?.subscription_item_details?.proration && line.period.start === start &&
    line.period.end === end && line.quantity === 1 && line.amount === listAmount);
}

export function upgradeAdjustment(config: BillingConfig, invoice: Stripe.Invoice, lines: Stripe.InvoiceLineItem[],
  subscription: string, item: string, start: number, end: number, base: Stripe.InvoiceLineItem) {
  const eligible = lines.filter((line) => line.parent?.subscription_item_details?.proration &&
    line.period.end === end && line.period.start >= start && line.period.start < end);
  const charge = eligible.find((line) => planLine(config, line, "pro", subscription, item) && line.amount >= 0);
  const credit = eligible.find((line) => planLine(config, line, "starter", subscription, item) && line.amount <= 0);
  const credited = credit?.parent?.subscription_item_details?.proration_details?.credited_items;
  return invoice.billing_reason === "subscription_update" && Boolean(charge && credit &&
    charge.period.start === credit.period.start && charge.amount + credit.amount >= 0 &&
    (!credited || (credited.invoice === base.invoice && credited.invoice_line_items.includes(base.id))));
}

export function hasAdverseDispute(dispute: Stripe.Dispute) {
  return !["won", "warning_closed", "prevented"].includes(dispute.status);
}

export function hasPendingRefund(refund: Stripe.Refund) {
  return refund.status === "pending" || refund.status === "requires_action";
}

export type Settlement = "paid" | "unpaid" | "exception" | "refunded";
export async function invoiceSettlement(config: BillingConfig, invoice: Stripe.Invoice, allowZero: boolean): Promise<Settlement> {
  if (invoice.status !== "paid" || invoice.amount_remaining !== 0 || (invoice.amount_paid_off_stripe ?? 0) > 0) return "unpaid";
  // A zero-due proration can be legitimately settled by a Stripe credit or
  // rounding. Base monthly periods require an actual captured Stripe payment.
  if (invoice.amount_due === 0 && invoice.amount_paid === 0) return allowZero ? "paid" : "unpaid";
  if (invoice.amount_paid < invoice.amount_due || invoice.amount_paid <= 0) return "unpaid";

  const paid = bounded(await config.stripe.invoicePayments.list({
    invoice: invoice.id, status: "paid", limit: 10, expand: ["data.payment.payment_intent.latest_charge"],
  }));
  let verified = 0;
  let retained = 0;
  let exception = false;
  const verifiedCharges = new Map<string, number>();
  for (const entry of paid) {
    if (entry.livemode !== config.live || entry.currency !== "usd" || stripeId(entry.invoice) !== invoice.id ||
        entry.status !== "paid" || entry.amount_paid === null || entry.amount_paid <= 0) continue;
    const intent = entry.payment.payment_intent;
    if (entry.payment.type !== "payment_intent" || !intent || typeof intent === "string" ||
        intent.status !== "succeeded" || intent.livemode !== config.live || intent.currency !== "usd" ||
        stripeId(intent.customer) !== stripeId(invoice.customer)) continue;
    const charge = intent.latest_charge;
    if (!charge || typeof charge === "string" || !charge.paid || !charge.captured || charge.livemode !== config.live ||
        charge.currency !== "usd" || stripeId(charge.customer) !== stripeId(invoice.customer) ||
        stripeId(charge.payment_intent) !== intent.id || charge.amount_captured < entry.amount_paid ||
        charge.payment_method_details?.type !== "card" || !stripeId(intent.payment_method) ||
        stripeId(charge.payment_method) !== stripeId(intent.payment_method)) continue;
    const credited = verifiedCharges.get(charge.id) ?? 0;
    if (credited + entry.amount_paid > charge.amount_captured) return "unpaid";
    verifiedCharges.set(charge.id, credited + entry.amount_paid);
    const [disputes, refunds] = await Promise.all([
      config.stripe.disputes.list({ charge: charge.id, limit: 10 }),
      config.stripe.refunds.list({ charge: charge.id, limit: 25 }),
    ]);
    const refundList = bounded(refunds);
    const successfulRefunds = refundList.reduce((sum, refund) =>
      refund.status === "succeeded" && refund.currency === "usd" && stripeId(refund.charge) === charge.id
        ? sum + refund.amount : sum, 0);
    verified += entry.amount_paid;
    retained += Math.max(0, Math.min(entry.amount_paid, charge.amount_captured - successfulRefunds - credited));
    exception ||= bounded(disputes).some(hasAdverseDispute) || refundList.some(hasPendingRefund);
  }
  if (verified < invoice.amount_paid) return "unpaid";
  if (retained === 0) return "refunded";
  return exception ? "exception" : "paid";
}
