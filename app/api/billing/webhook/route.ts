import { BillingError, billingConfig, verifyStripeAccount } from "@/lib/billing/config";
import { billingFailure, json, rawBody } from "@/lib/billing/http";
import { reconcileAccount } from "@/lib/billing/operations";
import { findAccount, recordEvent } from "@/lib/billing/store";
import { eventCustomer, parseBillingEvent } from "@/lib/billing/webhook";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const config = billingConfig();
    if (!config) throw new BillingError("Stripe webhooks are unavailable.", 503);
    const event = parseBillingEvent(config, await rawBody(request, 512 * 1024), request.headers.get("stripe-signature"));
    if (!event) return json({ received: true });

    await verifyStripeAccount(config);
    if (await recordEvent(config, event)) return json({ received: true });
    const context = await eventCustomer(config, event);
    const user = context?.customer ? await findAccount(config, null, context.customer) : null;
    if (user) {
      await reconcileAccount(config, user, event.id, context?.exception, context?.refundPaymentIntent);
    } else {
      await recordEvent(config, event, true);
    }
    return json({ received: true });
  } catch (error) {
    if (!(error instanceof BillingError) || error.status >= 409) {
      console.warn("Stripe webhook reconciliation will retry.");
      // Stripe expects a non-2xx response for retry, including lease contention.
      return json({ error: "Retry reconciliation." }, 503);
    }
    return billingFailure(error);
  }
}
