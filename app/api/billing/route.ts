import { requireUser } from "../_utils/auth";
import { billingConfig } from "@/lib/billing/config";
import { billingFailure, json } from "@/lib/billing/http";
import { billingView } from "@/lib/billing/store";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    return json(await billingView(user.id, billingConfig()));
  } catch (error) {
    return billingFailure(error);
  }
}
