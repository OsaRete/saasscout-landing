import "server-only";
import { randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "../supabase/server-admin.ts";
import { BillingError, type BillingConfig } from "./config.ts";
import type { BillingStatus, BillingView, CommercialCatalog, PaidPlan } from "./types.ts";

export type CheckoutAttempt = {
  id: string;
  plan: PaidPlan;
  expires_at: string;
  session_ref: string | null;
  subscription_ref: string | null;
};

type Account = {
  customer: string | null;
  customerKey: string;
  createdAt: string;
  status: BillingStatus;
  lastCheckout: CheckoutAttempt | null;
  openExceptions: string[];
};

export type PeriodProof = {
  start: string;
  end: string;
  plan: PaidPlan;
  state: "confirmed" | "revoked";
  base: string;
  upgrade: string | null;
  starterCoverage?: boolean;
  next?: "starter" | "free" | null;
};

export type BillingProjection = {
  status: BillingStatus;
  nextPlan?: "starter" | "free" | null;
  changeAt?: string | null;
  paymentInvoice?: string | null;
  hasSubscription: boolean;
};

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await createSupabaseAdminClient().rpc(name, args);
  if (error?.code === "42501") throw new BillingError("This account cannot perform that billing operation.", 403);
  if (error) throw new Error(`Billing database operation failed: ${name}`);
  return data as T;
}

export function billingCatalog() {
  return rpc<CommercialCatalog>("application_commercial_catalog");
}

export async function billingView(user: string, config: BillingConfig | null): Promise<BillingView> {
  const billing = await rpc<Omit<BillingView, "purchasingEnabled" | "managementEnabled">>(
    "application_stripe_billing", { p_user: user, p_realm: config?.realm ?? "" },
  );
  return { ...billing, purchasingEnabled: config?.purchases ?? false, managementEnabled: Boolean(config) };
}

export function findAccount(config: BillingConfig, user: string | null, customer: string | null) {
  return rpc<string | null>("application_stripe_account", { p_realm: config.realm, p_user: user, p_customer: customer });
}

export function recordEvent(config: BillingConfig, event: { id: string; type: string }, done = false) {
  return rpc<boolean>("application_stripe_event", {
    p_realm: config.realm, p_event: event.id, p_type: event.type, p_done: done,
  });
}

export type BillingWork = ReturnType<typeof billingWork>;

function billingWork(user: string, lease: string, account: Account) {
  const identity = { p_user: user, p_lease: lease };
  return {
    account,
    async bindCustomer(customer: string) {
      await rpc("application_stripe_bind_customer", { ...identity, p_customer: customer });
      account.customer = customer;
    },
    createAttempt: (plan: PaidPlan) => rpc<CheckoutAttempt>("application_stripe_checkout", { ...identity, p_plan: plan }),
    bindCheckout: (attempt: string, session: string, subscription: string | null) =>
      rpc<boolean>("application_stripe_bind_checkout", {
        ...identity, p_attempt: attempt, p_session: session, p_subscription: subscription,
      }),
    updateException: (exception: string, open: boolean) =>
      rpc<void>("application_stripe_payment_exception", { ...identity, p_exception: exception, p_open: open }),
    context: (subscription: string, refundInvoices: string[] = []) => rpc<{ trusted: boolean; periods: PeriodProof[] }>("application_stripe_context", {
      ...identity, p_subscription: subscription, p_refund_invoices: refundInvoices,
    }),
    commit: (subscription: string | null, billing: BillingProjection | null, periods: PeriodProof[], event?: string) =>
      rpc<void>("application_stripe_commit", {
        ...identity, p_sub: subscription, p_periods: periods, p_status: billing?.status ?? null,
        p_next_plan: billing?.nextPlan ?? null, p_change_at: billing?.changeAt ?? null,
        p_payment_invoice: billing?.paymentInvoice ?? null, p_has_subscription: billing?.hasSubscription ?? false,
        p_event: event ?? null,
      }),
  };
}

export async function withBillingWork<T>(
  config: BillingConfig, user: string, create: boolean, run: (work: BillingWork) => Promise<T>,
) {
  const lease = randomUUID();
  const account = await rpc<Account | null>("application_stripe_begin", {
    p_realm: config.realm, p_user: user, p_lease: lease, p_create: create,
  });
  if (!account) throw new BillingError("Billing is already updating. Please try again shortly.", 409);
  try {
    return await run(billingWork(user, lease, account));
  } finally {
    // Expiry fences an interrupted worker even if the release itself fails.
    await rpc("application_stripe_release", { p_user: user, p_lease: lease }).catch(() => {});
  }
}
