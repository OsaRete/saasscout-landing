import { requireUser } from "../_utils/auth";
import { billingConfig } from "@/lib/billing/config";
import { billingFailure, json } from "@/lib/billing/http";
import { billingCatalog, billingView } from "@/lib/billing/store";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const [view, catalog] = await Promise.all([billingView(user.id, billingConfig()), billingCatalog()]);
    return json({
      ...view,
      catalog,
      prices: { starter: catalog.starter.monthly_price_minor, pro: catalog.pro.monthly_price_minor },
    });
  } catch (error) {
    return billingFailure(error);
  }
}
