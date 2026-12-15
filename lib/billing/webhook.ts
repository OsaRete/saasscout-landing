import "server-only";
import type Stripe from "stripe";
import { BillingError, stripeApiVersion, stripeId, type BillingConfig } from "./config.ts";

export const billingEvents = [
  "checkout.session.completed", "checkout.session.expired",
  "invoice.paid", "invoice.payment_failed", "invoice.payment_action_required", "invoice.voided", "invoice.marked_uncollectible",
  "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted",
  "customer.subscription.pending_update_applied", "customer.subscription.pending_update_expired",
  "subscription_schedule.updated", "subscription_schedule.released",
  "charge.refunded", "refund.created", "refund.updated", "refund.failed",
  "charge.dispute.created", "charge.dispute.updated", "charge.dispute.closed",
] as const satisfies readonly Stripe.Event.Type[];

const supported = new Set<Stripe.Event.Type>(billingEvents);

export function parseBillingEvent(config: BillingConfig, body: Buffer, signature: string | null) {
  if (!signature || signature.length > 8192) throw new BillingError("Invalid webhook signature.", 400);
  let event: Stripe.Event;
  try {
    event = config.stripe.webhooks.constructEvent(body, signature, config.signingSecret, 300);
  } catch {
    throw new BillingError("Invalid webhook signature.", 400);
  }
  if (event.livemode !== config.live || (event.account && event.account !== config.stripeAccount) || event.context ||
      event.api_version !== stripeApiVersion || !/^evt_[A-Za-z0-9]+$/.test(event.id)) {
    throw new BillingError("Incompatible Stripe event.", 400);
  }
  return supported.has(event.type) ? event : null;
}

export async function eventCustomer(config: BillingConfig, event: Stripe.Event) {
  const object = event.data.object as {
    id: string;
    object: string;
    customer?: string | null;
    charge?: string | null;
    payment_intent?: string | null;
    livemode?: boolean;
  };
  const stripe = config.stripe;
  // Stripe Refund objects rely on their signed event and linked Charge for mode.
  if ((object.object !== "refund" || object.livemode !== undefined) && object.livemode !== config.live) {
    throw new BillingError("Incompatible Stripe object.", 400);
  }

  if (object.object === "dispute" || object.object === "refund") {
    const chargeRef = stripeId(object.charge);
    if (!chargeRef) return null;
    const charge = await stripe.charges.retrieve(chargeRef);
    if (charge.livemode !== config.live) throw new BillingError("Incompatible Stripe charge.", 400);
    return {
      customer: stripeId(charge.customer), exception: object.id,
      refundPaymentIntent: object.object === "refund" ? stripeId(charge.payment_intent) : null,
    };
  }
  // The authentic event locates the customer; the account lease and fresh
  // Stripe reads determine every entitlement update.
  return { customer: stripeId(object.customer),
    refundPaymentIntent: event.type === "charge.refunded" ? stripeId(object.payment_intent) : null };

}
