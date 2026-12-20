import { isPaidPlan, type PaidPlan } from "../billing/types";
import { isAuthRetryableFetchError, type AuthError } from "@supabase/supabase-js";

export const AUTH_UNAVAILABLE = "The sign-in service is temporarily unavailable. Please try again.";
export const LOCAL_APP_ORIGIN = "http://localhost:3000";
export const LOCAL_ORIGIN_MESSAGE = "Open SaaSScout at localhost:3000 to continue.";

export function authCallbackUrl() {
  const origin = window.location.origin;
  if (origin === "http://127.0.0.1:3000") return null;
  return new URL("/auth/callback", origin).href;
}

export function authServiceUnavailable(error: AuthError) {
  return isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500;
}


export function billingContinuation(plan?: PaidPlan) {
  return plan ? `/billing?plan=${plan}` : "/dashboard";
}

const billingPlanKey = "saasscout-billing-plan";

export function rememberBillingPlan(plan?: PaidPlan, account?: string) {
  try {
    if (account && plan) {
      window.localStorage.setItem(`${billingPlanKey}:${account}`, JSON.stringify({
        plan, expiresAt: Date.now() + 24 * 60 * 60_000,
      }));
    } else if (plan) {
      window.sessionStorage.setItem(billingPlanKey, plan);
    } else {
      window.sessionStorage.removeItem(billingPlanKey);
    }
  } catch { /* Sign-in still works when storage is unavailable. */ }
}

export function consumeBillingPlan(account: string) {
  try {
    const accountKey = `${billingPlanKey}:${account}`;
    const registration = window.localStorage.getItem(accountKey);
    window.localStorage.removeItem(accountKey);
    const roundTrip = window.sessionStorage.getItem(billingPlanKey);
    window.sessionStorage.removeItem(billingPlanKey);
    if (registration) {
      const intent = JSON.parse(registration);
      if (isPaidPlan(intent?.plan) && intent.expiresAt > Date.now()) return intent.plan;
    }
    return isPaidPlan(roundTrip) ? roundTrip : undefined;
  } catch { /* Sign-in still works when storage is unavailable. */ }
}
