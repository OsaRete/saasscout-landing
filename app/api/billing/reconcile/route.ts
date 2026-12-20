import { createHash, timingSafeEqual } from "node:crypto";
import { BillingError, billingConfig, verifyStripeAccount } from "@/lib/billing/config";
import { billingFailure, json, readObject } from "@/lib/billing/http";
import { reconcileAccount } from "@/lib/billing/operations";
import { findAccount } from "@/lib/billing/store";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const hash = (value: string) => createHash("sha256").update(value).digest();
    const secret = process.env.BILLING_RECONCILIATION_TOKEN;
    const presented = request.headers.get("authorization") ?? "";
    if (!secret || secret.length < 32 || !timingSafeEqual(hash(presented), hash(`Bearer ${secret}`))) {
      throw new BillingError("Operator authorization required.", 401);
    }
    const config = billingConfig();
    if (!config) throw new BillingError("Billing reconciliation is unavailable.", 503);
    const { account } = await readObject(request, ["account"]);
    if (typeof account !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(account)) {
      throw new BillingError("Invalid billing account.", 400);
    }
    if (!await findAccount(config, account, null)) throw new BillingError("Billing account not found.", 404);
    await verifyStripeAccount(config);
    await reconcileAccount(config, account);
    return json({ reconciled: true });
  } catch (error) {
    return billingFailure(error);
  }
}
