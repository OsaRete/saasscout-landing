import { withProviderBudget, ProviderBudgetError } from "../../../lib/spending/provider-budget.ts";
import { requireDiscoveryProviderAvailability } from "../../../lib/spending/discovery-admission.ts";
// app/api/discover-opportunities/route.ts

import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { AuthError, requireUser } from "../_utils/auth";
import {
  discoverOpportunitiesWorkflow,
  DiscoverOpportunitiesWorkflowError,
} from "@/lib/intelligence/discover-opportunities-workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);

    const requestId = req.headers.get("idempotency-key")?.toLowerCase();
    if (!requestId || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
      throw new AuthError("A valid Discovery request ID is required.", 400);
    }
    const client = createSupabaseAdminClient();
    const previous = await client.from("application_discovery_admissions").select("request_id")
      .eq("user_id", user.id).eq("request_id", requestId).maybeSingle();
    if (previous.error) throw new AuthError("Discovery admission unavailable.", 503);
    if (previous.data) throw new AuthError("This Discovery request was already admitted. Check Discovery history before starting another.", 409);
    await requireDiscoveryProviderAvailability(client);
    const { data: admission, error } = await client.rpc("application_admit_discovery_details", {
      p_user_id: user.id, p_request_id: requestId,
    });
    if (error || typeof admission?.status !== "string") throw new AuthError("Discovery admission unavailable.", 503);
    if (admission.status === "limit_exceeded") throw new AuthError("You have reached your Discovery allowance for the current period.", 429);
    if (admission.status === "already_admitted") throw new AuthError("This Discovery request was already admitted. Check Discovery history before starting another.", 409);
    if (admission.status !== "admitted") throw new AuthError("Discovery access denied.", 403);
    if (typeof admission.plan !== "string") throw new AuthError("Discovery entitlement unavailable.", 503);
    // Once admitted, an ambiguous failure remains charged and this key never dispatches again.
    let result;
    try {
      result = await withProviderBudget({ userId: user.id, workflow: "discovery", requestId: requestId.toLowerCase() }, () => discoverOpportunitiesWorkflow(user.id, admission.plan));
    } catch (failure) {
      await client.from("application_discovery_admissions").update({ status: "failed" }).eq("user_id", user.id).eq("request_id", requestId);
      throw failure;
    }
    await client.from("application_discovery_admissions").update({ status: "completed" }).eq("user_id", user.id).eq("request_id", requestId);

    return NextResponse.json(result);
  } catch (error) {
    console.error("Discover opportunities request failed.", { category: error instanceof Error ? error.name : "unknown" });

    // The OpenAI SDK wraps a fetch rejection as a connection error.
    const budgetError = error instanceof ProviderBudgetError ? error
      : error instanceof Error && error.cause instanceof ProviderBudgetError ? error.cause
      : null;
    if (budgetError) {
      return NextResponse.json({ success: false, error: budgetError.message }, { status: budgetError.status });
    }

    if (error instanceof AuthError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status }
      );
    }

    if (error instanceof DiscoverOpportunitiesWorkflowError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: "Could not discover opportunities.",
      },
      { status: 500 }
    );
  }
}
