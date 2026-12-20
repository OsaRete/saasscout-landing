export type PaidPlan = "starter" | "pro";
export type Plan = "free" | PaidPlan;
export const isPaidPlan = (value: unknown): value is PaidPlan => value === "starter" || value === "pro";

export const planNames: Record<Plan, string> = { free: "Free", starter: "Starter", pro: "Pro" };

export type CommercialCatalog = Record<Plan, {
  display_name: string;
  currency: "USD";
  monthly_price_minor: number;
  discovery_limit: number;
  scan_limit: number;
  validation_limit: number;
}>;

export type Usage = { limit: number | null; used: number; remaining: number | null };
export type BillingStatus = "free" | "checkout" | "pending" | "payment_failed" | "active" | "expired" | "payment_exception";

export type BillingView = {
  entitlement: {
    plan: Plan;
    periodEnd: string;
    discovery: Usage;
    scan: Usage;
    validationPerMethod: number | null;
    validationRemaining: Record<string, number> | null;
  };
  billingStatus: BillingStatus;
  hasCustomer: boolean;
  hasSubscription: boolean;
  nextPlan: "free" | "starter" | null;
  changeAt: string | null;
  canPayInvoice: boolean;
  purchaseAvailableAt: string | null;
  validationUsed: Record<string, number>;
  purchasingEnabled: boolean;
  managementEnabled: boolean;
};
