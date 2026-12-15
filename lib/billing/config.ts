import "server-only";
import Stripe from "stripe";
import type { PaidPlan } from "./types.ts";

export const stripeApiVersion = "2026-11-18.endive";

export class BillingError extends Error {
  readonly status: number;

  constructor(message: string, status = 503) {
    super(message);
    this.status = status;
  }
}

export type BillingConfig = {
  live: boolean;
  realm: string;
  stripeAccount: string;
  stripe: Stripe;
  signingSecret: string;
  portal: string;
  origin: string;
  purchases: boolean;
  prices: Record<PaidPlan, { price: string; product: string }>;
};

const unavailable = () => new BillingError("Billing is temporarily unavailable.");

export function billingConfig(env: Record<string, string | undefined> = process.env): BillingConfig | null {
  const mode = env.BILLING_STRIPE_MODE;
  if (!mode || mode === "off") return null;
  if (mode !== "sandbox" && mode !== "live") throw unavailable();

  const live = mode === "live";
  const prefix = live ? "BILLING_LIVE_" : "BILLING_SANDBOX_";
  const read = (name: string, pattern: RegExp) => {
    const value = env[prefix + name];
    if (!value || !pattern.test(value)) throw unavailable();
    return value;
  };
  const origin = new URL(read("APP_ORIGIN", /^https?:\/\/[^/]+\/?$/));
  const database = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? "https://invalid.invalid");
  const loopback = (url: URL) => ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (origin.username || origin.password || origin.search || origin.hash ||
      (live
        ? origin.protocol !== "https:" || loopback(origin) || loopback(database) || env.VERCEL_ENV !== "production"
        : !loopback(origin) || !loopback(database) || env.VERCEL_ENV === "production")) throw unavailable();

  const stripeAccount = read("ACCOUNT_ID", /^acct_[A-Za-z0-9]+$/);
  const key = read("SECRET_KEY", live ? /^(sk|rk)_live_[A-Za-z0-9]+$/ : /^(sk|rk)_test_[A-Za-z0-9]+$/);
  const prices = {
    starter: { price: read("STARTER_PRICE", /^price_[A-Za-z0-9]+$/), product: read("STARTER_PRODUCT", /^prod_[A-Za-z0-9]+$/) },
    pro: { price: read("PRO_PRICE", /^price_[A-Za-z0-9]+$/), product: read("PRO_PRODUCT", /^prod_[A-Za-z0-9]+$/) },
  };
  if (prices.starter.price === prices.pro.price || prices.starter.product === prices.pro.product) throw unavailable();

  return {
    live, realm: `${mode}:${stripeAccount}`, stripeAccount, origin: origin.origin, prices,
    purchases: env[prefix + "PURCHASES"] === "enabled",
    stripe: new Stripe(key, { apiVersion: stripeApiVersion, maxNetworkRetries: 0, timeout: 5_000 }),
    signingSecret: read("WEBHOOK_SECRET", /^whsec_[A-Za-z0-9]+$/),
    portal: read("PORTAL_CONFIGURATION", /^bpc_[A-Za-z0-9]+$/),
  };
}

export async function verifyStripeAccount(config: BillingConfig) {
  const account = await config.stripe.accounts.retrieveCurrent();
  if (account.id !== config.stripeAccount) throw unavailable();
}

export function stripeId(value: string | { id: string } | null | undefined) {
  return typeof value === "string" ? value : value?.id ?? null;
}

export function hostedUrl(value: string | null | undefined, host: string) {
  if (!value) throw unavailable();
  const url = new URL(value);
  if (url.protocol !== "https:" || url.host !== host || url.username || url.password) throw unavailable();
  return url.href;
}
