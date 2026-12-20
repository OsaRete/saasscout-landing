/** Run with an explicitly authorized Sandbox key. Prints configuration IDs only. */
import Stripe from "stripe";
import { stripeApiVersion } from "../lib/billing/config.ts";

const key = process.env.BILLING_SANDBOX_SECRET_KEY;
const expected = process.env.BILLING_SANDBOX_ACCOUNT_ID;
if (!/^(sk|rk)_test_[A-Za-z0-9]+$/.test(key ?? "") || !/^acct_[A-Za-z0-9]+$/.test(expected ?? "")) {
  throw new Error("An authorized Stripe Sandbox key and expected account ID are required.");
}
const stripe = new Stripe(key!, { apiVersion: stripeApiVersion, maxNetworkRetries: 1, timeout: 8_000 });

const namespace = "saasscout_mon01_monthly_v1";

async function plan(label: string, amount: number) {
  const slug = label.toLowerCase();
  const productId = `prod_SaaSScoutMON01${label}V1`;
  const lookup = `${namespace}_${slug}`;
  const configuredPrice = process.env[`BILLING_SANDBOX_${label.toUpperCase()}_PRICE`];
  const configuredProduct = process.env[`BILLING_SANDBOX_${label.toUpperCase()}_PRODUCT`];
  if (Boolean(configuredPrice) !== Boolean(configuredProduct)) throw new Error("Set both supplied price and product references.");
  let current: Stripe.Price | undefined;
  if (configuredPrice) {
    current = await stripe.prices.retrieve(configuredPrice, { expand: ["product"] });
  } else {
    const prices = await stripe.prices.list({ lookup_keys: [lookup], limit: 10, expand: ["data.product"] });
    if (prices.has_more || prices.data.length > 1) throw new Error("Ambiguous Stripe price mapping.");
    current = prices.data[0];
  }
  if (current) {
    const product = current.product;
    if (current.livemode || !current.active || current.unit_amount !== amount || current.currency !== "usd" ||
        current.recurring?.interval !== "month" || current.recurring.interval_count !== 1 ||
        current.recurring.usage_type !== "licensed" || current.billing_scheme !== "per_unit" ||
        typeof product === "string" || product.deleted || !product.active || product.livemode ||
        (configuredProduct ? product.id !== configuredProduct : product.metadata.saasscout_catalog !== lookup)) throw new Error("Stripe price mapping conflicts with the approved catalog.");
    return { price: current.id, product: product.id };
  }

  const matches = await stripe.products.list({ ids: [productId], limit: 2 });
  if (matches.has_more || matches.data.length > 1) throw new Error("Ambiguous Stripe product mapping.");
  const product = matches.data[0] ?? await stripe.products.create({
    id: productId, name: `SaaSScout ${label}`, metadata: { saasscout_catalog: lookup },
  }, { idempotencyKey: `${lookup}_product` });
  if (product.livemode || !product.active || product.metadata.saasscout_catalog !== lookup) {
    throw new Error("Stripe product mapping conflicts with the approved catalog.");
  }
  const price = await stripe.prices.create({
    product: product.id, currency: "usd", unit_amount: amount, lookup_key: lookup,
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
  }, { idempotencyKey: `${lookup}_price` });
  if (price.livemode) throw new Error("Stripe returned an incompatible price.");
  return { price: price.id, product: product.id };
}

async function main() {
  const account = await stripe.accounts.retrieveCurrent();
  if (account.id !== expected) throw new Error("Stripe account does not match the authorized Sandbox.");
  const [starter, pro] = await Promise.all([plan("Starter", 1900), plan("Pro", 3900)]);
  if (starter.price === pro.price || starter.product === pro.product) throw new Error("The paid plan mappings must be distinct.");
  const configuredPortal = process.env.BILLING_SANDBOX_PORTAL_CONFIGURATION;
  let existingPortal: Stripe.BillingPortal.Configuration | undefined;
  if (configuredPortal) {
    existingPortal = await stripe.billingPortal.configurations.retrieve(configuredPortal);
  } else {
    const configs = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
    const matches = configs.data.filter((config) => config.metadata?.saasscout_catalog === namespace);
    if (configs.has_more || matches.length > 1) throw new Error("Ambiguous Stripe portal configuration.");
    existingPortal = matches[0];
  }
  const portal = existingPortal ?? await stripe.billingPortal.configurations.create({
    metadata: { saasscout_catalog: namespace },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end", proration_behavior: "none" },
      subscription_update: { enabled: false },
    },
    login_page: { enabled: false },
  }, { idempotencyKey: `${namespace}_portal` });
  const { features } = portal;
  if (portal.livemode || !portal.active || portal.login_page.enabled || features.subscription_update.enabled ||
      !features.invoice_history.enabled || !features.payment_method_update.enabled ||
      !features.subscription_cancel.enabled || features.subscription_cancel.mode !== "at_period_end" ||
      features.subscription_cancel.proration_behavior !== "none") {
    throw new Error("Stripe portal configuration conflicts with the approved lifecycle.");
  }

  console.log(`BILLING_SANDBOX_STARTER_PRODUCT=${starter.product}\nBILLING_SANDBOX_STARTER_PRICE=${starter.price}`);
  console.log(`BILLING_SANDBOX_PRO_PRODUCT=${pro.product}\nBILLING_SANDBOX_PRO_PRICE=${pro.price}`);
  console.log(`BILLING_SANDBOX_PORTAL_CONFIGURATION=${portal.id}`);
}

main().catch((error: unknown) => {
  // Stripe exceptions can contain sensitive request context.
  console.error(error instanceof Stripe.errors.StripeError
    ? `Sandbox setup failed: ${error.type} ${error.code ?? ""}`
    : "Sandbox setup failed a configuration or catalog check.");
  process.exitCode = 1;
});
