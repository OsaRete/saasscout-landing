import { requireUser, requireVerifiedIdentity } from "../../_utils/auth";
import { BillingError, billingConfig } from "@/lib/billing/config";
import { billingFailure, json, readObject } from "@/lib/billing/http";
import { customerPortal, manageSubscription, startCheckout } from "@/lib/billing/operations";
import { isPaidPlan } from "@/lib/billing/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request, context: RouteContext<"/api/billing/[operation]">) {
  try {
    const { operation } = await context.params;
    const user = await (operation === "cancel" ? requireVerifiedIdentity(request) : requireUser(request));
    const config = billingConfig();
    if (!config || (operation === "checkout" && !config.purchases)) {
      throw new BillingError("New subscriptions are currently unavailable.", 403);
    }
    if (operation === "checkout") {
      const { plan } = await readObject(request, ["plan"]);
      if (!isPaidPlan(plan)) throw new BillingError("Choose Starter or Pro.", 400);
      return json({ url: await startCheckout(config, user.id, plan) });
    }
    // Every operation derives customer and subscription from the authenticated account.
    await readObject(request, []);
    if (operation === "portal") return json({ url: await customerPortal(config, user.id) });
    if (operation === "upgrade" || operation === "downgrade" || operation === "cancel" || operation === "resume" || operation === "pay") {
      return json(await manageSubscription(config, user.id, operation));
    }
    return json({ error: "Unknown billing operation." }, 404);
  } catch (error) {
    return billingFailure(error);
  }
}
