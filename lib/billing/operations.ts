import "server-only";
import type Stripe from "stripe";
import { billingSupportEmail, recurringBillingTerms, refundTerms, usdCardEligibility } from "./policy.ts";
import { BillingError, hostedUrl, stripeId, verifyStripeAccount, type BillingConfig } from "./config.ts";
import { bindCompletedCheckout, customerSubscriptions, ended, reconcileCustomer, trustedSubscription } from "./reconcile.ts";
import { billingCatalog, billingView, findAccount, withBillingWork, type BillingWork, type CheckoutAttempt } from "./store.ts";
import { belongsToInvoice, bounded, hasAdverseDispute, hasPendingRefund, verifySalePrice } from "./stripe-facts.ts";
import type { CommercialCatalog, PaidPlan } from "./types.ts";

const manage = () => new BillingError("Manage your existing subscription from Billing.", 409);
const pending = () => new BillingError("A payment is already in progress. Check Billing for its status.", 409);
const settings = (config: BillingConfig) => `${config.origin}/billing`;

async function ensureCustomer(config: BillingConfig, work: BillingWork) {
  const { account } = work;
  if (account.customer) return account.customer;

  // The same persisted key is reused after an interrupted create. After the
  // Stripe idempotency retention window, recover a unique match or fail closed.
  const metadata = { saasscout_customer: account.customerKey };
  let customer: Stripe.Customer | undefined;
  if (Date.now() - Date.parse(account.createdAt) < 23 * 3600_000) {
    customer = await config.stripe.customers.create({ metadata }, { idempotencyKey: `saasscout-customer-${account.customerKey}` });
  } else {
    const matches = await config.stripe.customers.search({
      query: `metadata['saasscout_customer']:'${account.customerKey}'`, limit: 2,
    });
    if (!matches.has_more && matches.data.length === 1) customer = matches.data[0];
  }
  if (!customer || customer.metadata.saasscout_customer !== account.customerKey || customer.livemode !== config.live) {
    throw new BillingError("Billing profile requires operator review.");
  }
  await work.bindCustomer(customer.id);
  return customer.id;
}

const checkoutPolicy = "usd-card-eligibility-v1";

export function recurringCheckoutTerms() {
  return {
    allowed_payment_method_types: ["card"],
    payment_method_collection: "always",
    currency: "usd",
    adaptive_pricing: { enabled: false },
    custom_text: { submit: { message: `${usdCardEligibility} ${recurringBillingTerms} ${refundTerms} Request a refund at ${billingSupportEmail}.` } },
  } satisfies Pick<Stripe.Checkout.SessionCreateParams,
    "allowed_payment_method_types" | "payment_method_collection" | "currency" | "adaptive_pricing" | "custom_text">;
}

async function createSession(config: BillingConfig, work: BillingWork, customer: string, attempt: CheckoutAttempt, price: string) {
  const session = await config.stripe.checkout.sessions.create({
    customer, mode: "subscription", ...recurringCheckoutTerms(),
    line_items: [{ price, quantity: 1 }],
    subscription_data: { billing_mode: { type: "classic" } },
    expires_at: Math.floor(Date.parse(attempt.expires_at) / 1000),
    metadata: { saasscout_checkout: attempt.id, saasscout_policy: checkoutPolicy },
    success_url: `${settings(config)}?checkout=returned`,
    cancel_url: `${settings(config)}?checkout=cancelled`,
  }, { idempotencyKey: `saasscout-checkout-${attempt.id}` });
  if (session.livemode !== config.live || stripeId(session.customer) !== customer ||
      !await work.bindCheckout(attempt.id, session.id, null)) throw new BillingError("Checkout could not be verified.");
  return session;
}

export async function startCheckout(config: BillingConfig, user: string, plan: PaidPlan) {
  if (!config.purchases) throw new BillingError("New subscriptions are currently unavailable.", 403);
  await verifyStripeAccount(config);
  const catalog = await billingCatalog();
  const price = await verifySalePrice(config, plan, catalog);
  return withBillingWork(config, user, true, async (work) => {
    if (work.account.openExceptions.length) throw new BillingError("An unresolved payment requires billing review.", 409);
    const customer = await ensureCustomer(config, work);
    const existing = work.account.lastCheckout;
    const expiry = existing ? Date.parse(existing.expires_at) : 0;
    let session: Stripe.Checkout.Session | null = null;
    if (existing?.session_ref) {
      session = await config.stripe.checkout.sessions.retrieve(existing.session_ref);
    } else if (existing && expiry > Date.now()) {
      if (expiry - Date.now() < 31 * 60_000) throw pending();
      const priorPrice = existing.plan === plan ? price : await verifySalePrice(config, existing.plan, catalog);
      session = await createSession(config, work, customer, existing, priorPrice);
    }

    if (session?.status === "complete") await bindCompletedCheckout(config, work, session);
    const [view, subscriptions] = await Promise.all([billingView(user, config), customerSubscriptions(config, customer)]);
    if (view.entitlement.plan !== "free" || subscriptions.some((subscription) => !ended(subscription))) throw manage();
    if (view.purchaseAvailableAt) throw new BillingError("A new subscription can start after the existing billing interval ends.", 409);

    if (session?.status === "open") {
      if (session.livemode !== config.live || stripeId(session.customer) !== customer) {
        throw new BillingError("Checkout could not be verified.");
      }
      const lines = await config.stripe.checkout.sessions.listLineItems(session.id, { limit: 2 });
      if (existing?.plan === plan && session.metadata?.saasscout_policy === checkoutPolicy && !lines.has_more && lines.data.length === 1 &&
          stripeId(lines.data[0].price) === price && lines.data[0].quantity === 1) {
        return hostedUrl(session.url, "checkout.stripe.com");
      }
      await config.stripe.checkout.sessions.expire(session.id);
    }
    const attempt = await work.createAttempt(plan);
    const created = await createSession(config, work, customer, attempt, price);
    return hostedUrl(created.url, "checkout.stripe.com");
  });
}

export async function customerPortal(config: BillingConfig, user: string) {
  if (!await findAccount(config, user, null)) throw new BillingError("There is no billing profile for this account.", 404);
  await verifyStripeAccount(config);
  return withBillingWork(config, user, false, async ({ account }) => {
    if (!account.customer) throw new BillingError("There is no billing profile for this account.", 404);
    const portal = await config.stripe.billingPortal.configurations.retrieve(config.portal);
    const features = portal.features;
    if (!portal.active || portal.livemode !== config.live || portal.login_page.enabled ||
        features.subscription_update.enabled || !features.invoice_history.enabled ||
        !features.payment_method_update.enabled || !features.subscription_cancel.enabled ||
        features.subscription_cancel.mode !== "at_period_end" || features.subscription_cancel.proration_behavior !== "none") {
      throw new BillingError("The billing portal requires configuration review.");
    }
    const session = await config.stripe.billingPortal.sessions.create({
      customer: account.customer, configuration: portal.id, return_url: settings(config),
    });
    if (session.livemode !== config.live || session.customer !== account.customer) {
      throw new BillingError("Billing portal could not be verified.");
    }
    return hostedUrl(session.url, "billing.stripe.com");
  });
}

async function refreshPaymentExceptions(config: BillingConfig, work: BillingWork, eventException?: string) {
  const refs = new Set(work.account.openExceptions);
  if (eventException) refs.add(eventException);
  if (refs.size > 10) throw new BillingError("Payment exceptions require operator review.");
  let hasOpen = false;
  for (const ref of refs) {
    const current = ref.startsWith("dp_")
      ? await config.stripe.disputes.retrieve(ref, { expand: ["charge"] })
      : await config.stripe.refunds.retrieve(ref, { expand: ["charge"] });
    const charge = typeof current.charge === "string"
      ? await config.stripe.charges.retrieve(current.charge) : current.charge;
    if (charge?.livemode !== config.live || stripeId(charge.customer) !== work.account.customer) {
      hasOpen ||= work.account.openExceptions.includes(ref);
      continue;
    }
    const open = current.object === "dispute" ? hasAdverseDispute(current) : hasPendingRefund(current);
    if (open || work.account.openExceptions.includes(ref)) await work.updateException(ref, open);
    hasOpen ||= open;
  }
  return !hasOpen;
}

export async function reconcileAccount(config: BillingConfig, user: string, event?: string,
  eventException?: string, refundPaymentIntent?: string | null) {
  const catalog = await billingCatalog();
  return withBillingWork(config, user, false, async (work) => {
    const [canConfirm, refundPayments] = await Promise.all([
      refreshPaymentExceptions(config, work, eventException),
      refundPaymentIntent ? config.stripe.invoicePayments.list({
        payment: { type: "payment_intent", payment_intent: refundPaymentIntent }, status: "paid", limit: 10,
      }).then(bounded) : [],
    ]);
    const refundInvoices = refundPayments.flatMap((payment) => {
      const id = stripeId(payment.invoice);
      return payment.livemode === config.live && id ? [id] : [];
    });
    return reconcileCustomer(config, work, catalog, event, canConfirm, refundInvoices);
  });
}

async function scheduleDowngrade(config: BillingConfig, subscription: Stripe.Subscription,
  start: number, end: number, catalog: CommercialCatalog) {
  const price = await verifySalePrice(config, "starter", catalog);
  const existing = stripeId(subscription.schedule);
  const operation = `saasscout-downgrade-${subscription.id}-${start}-${subscription.canceled_at ?? 0}`;
  const schedule = existing ? await config.stripe.subscriptionSchedules.retrieve(existing) :
    await config.stripe.subscriptionSchedules.create({ from_subscription: subscription.id }, { idempotencyKey: operation });
  if (schedule.livemode !== config.live || schedule.status !== "active" ||
      stripeId(schedule.customer) !== stripeId(subscription.customer) || stripeId(schedule.subscription) !== subscription.id ||
      !schedule.current_phase || schedule.current_phase.end_date !== end ||
      (existing && schedule.phases.some((phase) => phase.start_date >= end))) {
    throw new BillingError("An existing schedule requires billing review.", 409);
  }
  const proPhase = {
    start_date: schedule.current_phase.start_date,
    end_date: end,
    items: [{ price: config.prices.pro.price, quantity: 1 }],
    proration_behavior: "none" as const,
  };
  const starterPhase = {
    start_date: end,
    duration: { interval: "month" as const, interval_count: 1 },
    items: [{ price, quantity: 1 }],
    proration_behavior: "none" as const,
  };
  await config.stripe.subscriptionSchedules.update(schedule.id, {
    end_behavior: "release", proration_behavior: "none", phases: [proPhase, starterPhase],
  }, { idempotencyKey: `${operation}-${schedule.id}` });
}

async function cancelRenewal(config: BillingConfig, work: BillingWork) {
  const customer = work.account.customer;
  if (!customer) throw new BillingError("There is no active subscription to manage.", 409);
  const open = (await customerSubscriptions(config, customer)).filter((subscription) => !ended(subscription));
  if (open.length !== 1 || stripeId(open[0].customer) !== customer ||
      open[0].livemode !== config.live || !(await trustedSubscription(config, work, open[0])).trusted) {
    throw new BillingError("There is no verified subscription to cancel.", 409);
  }

  const subscription = open[0];
  if (subscription.cancel_at_period_end) return;
  const schedule = stripeId(subscription.schedule);
  if (schedule) {
    await config.stripe.subscriptionSchedules.release(schedule, {}, { idempotencyKey: `saasscout-cancel-${schedule}` });
  }
  const updated = await config.stripe.subscriptions.update(subscription.id, {
    cancel_at_period_end: true,
    proration_behavior: "none",
  });
  if (!updated.cancel_at_period_end && updated.status !== "canceled") throw new BillingError("Stripe could not confirm cancellation.");
}

export type ManagementAction = "upgrade" | "downgrade" | "cancel" | "resume" | "pay";

export async function manageSubscription(config: BillingConfig, user: string, action: ManagementAction) {
  if (action === "upgrade" && !config.purchases) throw new BillingError("Paid upgrades are currently unavailable.", 403);
  if (!await findAccount(config, user, null)) throw new BillingError("There is no active subscription to manage.", 404);
  await verifyStripeAccount(config);
  if (action === "cancel") {
    await withBillingWork(config, user, false, (work) => cancelRenewal(config, work));
    return {};
  }
  const catalog = await billingCatalog();
  return withBillingWork(config, user, false, async (work) => {
    const canConfirm = await refreshPaymentExceptions(config, work);
    const { selected, projection } = await reconcileCustomer(config, work, catalog, undefined, canConfirm);
    if (!selected || ended(selected.subscription)) throw new BillingError("There is no active subscription to manage.", 409);
    const { subscription, item, plan, start, end, nextPlan } = selected;
    const stripe = config.stripe;
    if (action === "pay") {
      if (!projection.paymentInvoice) throw new BillingError("There is no open subscription invoice.", 409);
      const invoice = await stripe.invoices.retrieve(projection.paymentInvoice);
      if (invoice.status !== "open" || !belongsToInvoice(config, invoice, work.account.customer!, subscription.id)) throw pending();
      return { url: hostedUrl(invoice.hosted_invoice_url, "invoice.stripe.com") };
    }

    const operation = `saasscout-${action}-${subscription.id}-${start}-${stripeId(subscription.latest_invoice)}`;
    if (action === "upgrade" || action === "downgrade") {
      const view = await billingView(user, config);
      if (view.entitlement.plan !== plan || projection.status !== "active" || !canConfirm ||
          subscription.status !== "active" || subscription.pending_update || nextPlan === "free") throw pending();
      if (action === "upgrade" && plan === "starter" && !subscription.schedule) {
        const price = await verifySalePrice(config, "pro", catalog);
        await stripe.subscriptions.update(subscription.id, {
          items: [{ id: item.id, price, quantity: 1 }],
          proration_behavior: "always_invoice", payment_behavior: "pending_if_incomplete",
        }, { idempotencyKey: operation });
      } else if (action === "downgrade" && plan === "pro") {
        if (nextPlan !== "starter") await scheduleDowngrade(config, subscription, start, end, catalog);
      } else {
        throw new BillingError("This change is unavailable for the current subscription.", 409);
      }
    } else if (action === "resume" && nextPlan === "free") {
      await stripe.subscriptions.update(subscription.id, { cancel_at_period_end: false });
    }
    await reconcileCustomer(config, work, catalog, undefined, canConfirm);
    return {};
  });
}
