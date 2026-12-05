import { createClient } from "@supabase/supabase-js";
import type { PublicSourceRole } from "../evidence/sources/public-source-relevance.ts";

export type DiscoverySource = {
  title: string;
  url: string | null;
  snippet: string | null;
  source_type: "google_search" | "x" | "data_moat";
  source_rank: number;
  signal_score?: number;
  category?: string | null;
  collected_at?: string | null;
  published_at?: string | null;
  evidence_role?: Exclude<PublicSourceRole, "noise">;
};

type SupabaseQueryResultBuilder = {
  eq(column: string, value: string | boolean): SupabaseQueryResultBuilder;
  order(column: string, options: { ascending: boolean }): SupabaseQueryResultBuilder;
  limit(count: number): PromiseLike<{ data: Record<string, unknown>[] | null; error?: unknown }>;
};

type SupabaseTableBuilder = {
  select(columns: string): SupabaseQueryResultBuilder;
};

type SupabaseDiscoverySourcesClient = {
  from(table: string): SupabaseTableBuilder;
};

function getSupabaseAdminClient(): SupabaseDiscoverySourcesClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    process.env.SUPABASE_SERVICE_ROLE_KEY || ""
  ) as unknown as SupabaseDiscoverySourcesClient;
}

export async function collectDataMoatSources(
  userId: string,
  supabaseClient?: SupabaseDiscoverySourcesClient
) {
  // Identity comes from requireUser at the server route, never from request data.
  if (typeof userId !== "string" || !userId.trim()) {
    throw new Error("Authenticated owner is required for Discovery context.");
  }
  supabaseClient ??= getSupabaseAdminClient();

  // Both child tables inherit ownership through run_id. Filter before applying
  // limits and verify the parent again before constructing any prompt context.
  const { data: weeklyProblems, error: weeklyProblemsError } = await supabaseClient
    .from("weekly_detected_problems")
    .select("*,weekly_intelligence_runs!inner(id,user_id,is_global)")
    .eq("weekly_intelligence_runs.user_id", userId)
    .eq("weekly_intelligence_runs.is_global", false)
    .order("created_at", { ascending: false })
    .limit(15);

  if (weeklyProblemsError) throw new Error("Could not load authorized Weekly problems.");

  const { data: weeklySources, error: weeklySourcesError } = await supabaseClient
    .from("weekly_sources")
    .select("*,weekly_intelligence_runs!inner(id,user_id,is_global)")
    .eq("weekly_intelligence_runs.user_id", userId)
    .eq("weekly_intelligence_runs.is_global", false)
    .order("created_at", { ascending: false })
    .limit(20);

  if (weeklySourcesError) throw new Error("Could not load authorized Weekly sources.");

  function hasOwnedRun(item: Record<string, unknown>) {
    const run = item.weekly_intelligence_runs;
    return run !== null && typeof run === "object" && !Array.isArray(run)
      && "id" in run && "user_id" in run && "is_global" in run
      && typeof item.run_id === "string" && item.run_id === run.id
      && run.user_id === userId && run.is_global === false;
  }

  const moatSources: DiscoverySource[] = [];

  for (const item of weeklyProblems || []) {
    if (!hasOwnedRun(item)) continue;
    moatSources.push({
      title: `Weekly Problem: ${item.problem_title}`,
      url: null,
      snippet: `${item.problem_summary || ""} Evidence: ${item.source_evidence || ""}`,
      source_type: "data_moat",
      source_rank: moatSources.length + 1,
      signal_score: Number(item.trend_score || 0) * 10,
      category: "Weekly Intelligence",
    });
  }

  for (const item of weeklySources || []) {
    if (!hasOwnedRun(item)) continue;
    moatSources.push({
      title: String(item.source_title || "Weekly Source"),
      url: item.source_url ? String(item.source_url) : null,
      snippet: item.source_snippet ? String(item.source_snippet) : null,
      source_type: "data_moat",
      source_rank: moatSources.length + 1,
      signal_score: Number(item.signal_score || 0),
      category: item.category ? String(item.category) : "Weekly Source",
    });
  }

  return moatSources.slice(0, 30);
}
