import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EditorialSource } from "../../lib/weekly-editorial/contract.ts";
import { normalizeEditorialSource } from "../../lib/weekly-editorial/generation.ts";
import { buildEditorialContent, validateEditorialOutput } from "../../lib/weekly-editorial/quality.ts";
import type { ScanResearch } from "../../lib/scan/research-provenance.ts";
import { mockAcceptanceProvider } from "./beta-acceptance-provider.mjs";

export const fixtureBackend = "http://127.0.0.1:65530";
export const fixtureUser = { id: "f6000000-0000-4000-8000-000000000002", email: "weekly-source@example.test", aud: "authenticated" };
export const fixtureScanId = "f6000000-0000-4000-8000-000000000003";
export const fixtureToken = "synthetic-weekly-scan-token";
const editionId = "f6000000-0000-4000-8000-000000000001";
const beat = "invoice-reconciliation";
export const fixtureReference = editionId + ":" + beat;
export const fixtureScanConfig = { workflowEnabled: true, persistenceShadowEnabled: false, allowedUserIds: new Set<string>() };

// The exact BETA-06A reproduction and its distinct-source control.
export const incident = "The same reconciliation incident report found that mismatched credit identifiers sent the invoice queue to manual review.";
export const originalReport = incident + " The original report included a note for the morning accounting shift.";
export const syndicatedReport = incident + " The trade bulletin credits that same report and adds its own publication footer.";
export const counterexample = "A separate accounting team describes handling credits with an identifier mapping and automatic review without staff intervention.";
export const distinctReport = "Our separate invoice team exports an exception list so its reviewers can match unmatched credits during close.";
export const founderResearch = "Our test founder observed three separate workflow handoffs while reviewing invoice exceptions.";
const claim = { id: editionId, period: "2026-11-30", attempt: 1, research_start: "2026-11-23T07:00:00Z", research_end: "2026-11-30T07:00:00Z" };
const hosts = ["example.com", "example.org", "example.net"];

export function fixtureEdition(
  excerpts = [originalReport, syndicatedReport, counterexample],
  urls = hosts.map((host) => "https://" + host + "/finance/reconciliation"),
) {
  const sources = excerpts.map((text, index) => {
    const source = normalizeEditorialSource({
      url: urls[index], publishedAt: "2026-11-25",
      title: "Fixture source " + (index + 1), provider: "serpapi", sourceType: "google_search", snippet: text,
    }, beat, hosts, claim, "2026-11-27T07:00:00Z");
    assert.ok(source);
    return source;
  });
  const citation = ({ id, excerpt }: EditorialSource) => ({ sourceId: id, excerpt });
  const report = validateEditorialOutput(JSON.stringify({
    brief: [{ ...citation(sources[0]), interpretation: "EDITORIAL_ONLY_CONTEXT" }],
    opportunities: [{
      key: beat, segment: "Invoice reconciliation teams", problem: "EDITORIAL_ONLY_HYPOTHESIS",
      observations: sources.map((source, index) => ({ ...citation(source), stance: index === 2 ? "contradicting" : "supporting" })),
      hypotheses: ["COMMERCIAL_HYPOTHESIS_ONLY"], differentiation: null, commercialAssumptions: ["COMMERCIAL_ASSUMPTION_ONLY"],
      next: { method: "interview", action: "Review the current process.", falsifier: "The existing process works." },
    }],
  }), sources);
  return buildEditorialContent({ sources, report, researchKey: "fixture", previous: null });
}

export function insufficientFixtureEdition() {
  // Each stored citation meets the editorial raw length check. Scan's
  // normalization strips the control characters, taking it below 20.
  return fixtureEdition(["First short citation", "Other short citation"].map((excerpt) => excerpt.slice(0, 17) + "\u0001".repeat(5)));
}

export function installWeeklyScanFixture() {
  const run = mkdtempSync(join(tmpdir(), "weekly-scan-fixture-"));
  const settings = {
    NEXT_PUBLIC_SUPABASE_URL: fixtureBackend,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fixture-publishable",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-service",
    OPENROUTER_API_KEY: "fixture-model",
    BETA_ACCEPTANCE_PROVIDER_LOG: join(run, "provider.log"),
  };
  const saved = Object.entries(settings).map(([key, value]) => {
    const previous = process.env[key];
    process.env[key] = value;
    return [key, previous] as const;
  });
  const previousFetch = globalThis.fetch;
  const fixture = {
    edition: fixtureEdition() as ReturnType<typeof fixtureEdition> | null,
    admitted: true,
    entitled: true,
    counters: { accepted: 0, claim: 0, reserve: 0, dispatch: 0, finish: 0, models: 0, events: 0 },
    prompts: [] as string[],
    persisted: undefined as ScanResearch | undefined,
    restore() {
      globalThis.fetch = previousFetch;
      for (const [key, value] of saved) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      rmSync(run, { recursive: true });
    },
  };

  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.href === "https://openrouter.ai/api/v1/chat/completions") {
      fixture.prompts.push(JSON.parse(String(init?.body)).messages[1].content);
      fixture.counters.models++;
      const mocked = await mockAcceptanceProvider(url, init);
      assert.ok(mocked, "Unhandled mocked model call");
      return mocked;
    }
    assert.equal(url.origin, fixtureBackend, "Unexpected fixture egress");
    switch (url.pathname) {
      case "/auth/v1/user":
        assert.equal(new Headers(init?.headers).get("authorization"), "Bearer " + fixtureToken);
        return Response.json(fixtureUser);
      case "/rest/v1/rpc/application_beta_access":
        return Response.json(fixture.admitted);
      case "/rest/v1/rpc/weekly_editorial_resolve":
        assert.deepEqual(JSON.parse(String(init?.body)), { p_reader: fixtureUser.id, p_edition: editionId });
        return Response.json(fixture.entitled ? fixture.edition : null);
      case "/rest/v1/rpc/accept_scan_request_v2":
        fixture.counters.accepted++;
        return Response.json({ accepted: true, scan_id: fixtureScanId, disposition: "created", existing_status: null,
          execution_claim_required: true, unlimited_entitlement_used: false, attempt_number: 1 });
      case "/rest/v1/rpc/claim_scan_execution_v1":
        fixture.counters.claim++;
        return Response.json({ claimed: true, resulting_status: "processing" });
      case "/rest/v1/rpc/application_reserve_provider":
        fixture.counters.reserve++;
        return Response.json(true);
      case "/rest/v1/rpc/application_dispatch_provider":
        fixture.counters.dispatch++;
        return Response.json(true);
      case "/rest/v1/rpc/application_finish_provider":
        fixture.counters.finish++;
        return Response.json(true);
      case "/rest/v1/evidence_analysis":
        fixture.persisted = JSON.parse(String(init?.body)).research_provenance;
        return new Response(null, { status: 204 });
      case "/rest/v1/operational_events":
        fixture.counters.events++;
        return new Response(null, { status: 204 });
      case "/rest/v1/scan":
      case "/rest/v1/opportunities":
        return new Response(null, { status: 204 });
      default:
        throw new Error("Unexpected fixture endpoint " + url.pathname);
    }
  };
  return fixture;
}
