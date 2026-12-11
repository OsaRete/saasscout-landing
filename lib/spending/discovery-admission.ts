import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { ProviderBudgetError } from "./provider-budget.ts";

// A read can reject known platform-wide blocks without spending a founder admission.
// It cannot promise capacity. Reservation and dispatch RPCs remain authoritative.
export async function requireDiscoveryProviderAvailability(client: Pick<SupabaseClient, "from">) {
  const { data: policy, error } = await client.from("application_spending_policy")
    .select("enabled,total_requests,search_requests,openrouter_requests,serpapi_requests,x_requests,max_concurrent,weekly_openrouter_requests,weekly_serpapi_requests")
    .eq("singleton", true).maybeSingle();
  if (error || !policy?.enabled || policy.total_requests < 2 || policy.search_requests < 1 ||
      policy.openrouter_requests < 1 || policy.max_concurrent < 1 || !process.env.OPENROUTER_API_KEY) throw new ProviderBudgetError();
  const modelLimit = policy.openrouter_requests - policy.weekly_openrouter_requests;
  const searchLimit = policy.search_requests - policy.weekly_serpapi_requests;
  const totalLimit = policy.total_requests - policy.weekly_openrouter_requests - policy.weekly_serpapi_requests;
  const searchProviders = [
    { name: "serpapi", limit: policy.serpapi_requests - policy.weekly_serpapi_requests, configured: process.env.SERPAPI_API_KEY },
    { name: "x", limit: policy.x_requests, configured: process.env.X_BEARER_TOKEN },
  ].filter(({ limit, configured }) => configured && limit > 0);
  if (!searchProviders.length) throw new ProviderBudgetError();

  const now = new Date();
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const count = () => client.from("application_provider_reservations")
    .select("slot", { count: "exact", head: true }).gte("reserved_at", since).is("weekly_edition_id", null);
  const [total, search, model, ...providers] = await Promise.all([
    count(), count().in("provider", ["serpapi", "x"]), count().eq("provider", "openrouter"),
    ...searchProviders.map(({ name }) => count().eq("provider", name)),
  ]);
  const available = (row: { count: number | null; error: unknown }, limit: number) =>
    !row.error && row.count !== null && row.count < limit;
  if (!available(total, totalLimit - 1) || !available(search, searchLimit) ||
      !available(model, modelLimit) ||
      !providers.some((provider, index) => available(provider, searchProviders[index].limit))) throw new ProviderBudgetError();
}
