import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { DISCOVERY_PROMPT_VERSION, type DiscoveryCitation, type DiscoveryResearch } from "../intelligence/discovery-response-normalization.ts";

export const DISCOVERY_PROBLEM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class DiscoveryContextUnavailable extends Error {
  constructor() {
    super("This Discovery result is unavailable. Open one of your completed results or start a new Scan.");
  }
}

export async function loadScanDiscoveryContext(client: Pick<SupabaseClient, "from">, ownerId: string, problemId: string) {
  if (!DISCOVERY_PROBLEM_ID.test(problemId)) throw new DiscoveryContextUnavailable();
  const { data, error } = await client.from("discovered_problems")
    .select("id, discovery_id, problem_title, problem_summary, affected_niches, suggested_solutions, research_provenance, opportunity_discoveries!inner(user_id, status)")
    .eq("id", problemId)
    .eq("user_id", ownerId)
    .eq("opportunity_discoveries.user_id", ownerId)
    .eq("opportunity_discoveries.status", "completed")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new DiscoveryContextUnavailable();

  const stored = data.research_provenance as DiscoveryResearch | null;
  const research = stored?.version === DISCOVERY_PROMPT_VERSION ? stored : null;
  const groups = new Map<string, DiscoveryCitation[]>();
  for (const citation of research?.citations ?? []) {
    const group = groups.get(citation.sourceGroup) ?? [];
    group.push(citation);
    groups.set(citation.sourceGroup, group);
  }

  return {
    sourceProblemId: data.id as string,
    sourceDiscoveryId: data.discovery_id as string,
    sourceProblemTitle: data.problem_title as string,
    preview: {
      audience: data.affected_niches,
      problem: data.problem_summary,
      solutionHypotheses: data.suggested_solutions,
    },
    content: JSON.stringify({
      problem: data.problem_title,
      interpretation: data.problem_summary,
      affectedNiches: data.affected_niches,
      solutionHypotheses: data.suggested_solutions,
      unknowns: research?.unknowns,
    }).slice(0, 4000),
    externalSnippets: Array.from(groups.values(), (citations) => ({
      title: citations[0].title,
      content: citations.map(({ excerpt }) => excerpt).join("\n\n"),
      citations,
    })),
  };
}
