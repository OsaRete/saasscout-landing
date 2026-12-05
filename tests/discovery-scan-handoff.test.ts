import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { DISCOVERY_PROMPT_VERSION } from "../lib/intelligence/discovery-response-normalization.ts";
import { getScanDiscoveryContext } from "../lib/scan/server-orchestration.ts";

const backend = "http://127.0.0.1:65530";
const app = "http://127.0.0.1:65531/api/scan/workflow";
const owner = "f7000000-0000-4000-8000-000000000001";
const stranger = "f7000000-0000-4000-8000-000000000002";
const problemId = "f7000000-0000-4000-8000-000000000003";
const discoveryId = "f7000000-0000-4000-8000-000000000004";

function setupPreview(t: TestContext) {
  const settings = {
    NEXT_PUBLIC_SUPABASE_URL: backend,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fixture-publishable",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-service",
  };
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }

  const row = {
    id: problemId,
    discovery_id: discoveryId,
    problem_title: "Manual reconciliation for agencies",
    affected_niches: "Reporting leads at small agencies",
    problem_summary: "Many spreadsheets require a manual review.",
    suggested_solutions: "Test an exception review service.",
    research_provenance: {
      version: DISCOVERY_PROMPT_VERSION,
      citations: [{ title: "Fixture source", sourceGroup: "fixture-group", excerpt: "Only Scan can load this source excerpt." }],
    },
  };
  const fixture = { row, status: "completed", admitted: true, resultReads: 0 };
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.origin, backend);
    switch (url.pathname) {
      case "/auth/v1/user": {
        const id = new Headers(init?.headers).get("authorization")?.slice("Bearer ".length);
        assert.ok(id === owner || id === stranger);
        return Response.json({ id });
      }
      case "/rest/v1/rpc/application_beta_access":
        return Response.json(fixture.admitted);
      case "/rest/v1/discovered_problems": {
        fixture.resultReads++;
        const params = url.searchParams;
        assert.equal(params.get("user_id"), params.get("opportunity_discoveries.user_id"));
        assert.equal(params.get("opportunity_discoveries.status"), "eq.completed");
        const matches = params.get("id") === `eq.${problemId}` &&
          params.get("user_id") === `eq.${owner}` && fixture.status === "completed";
        return Response.json(matches ? [fixture.row] : []);
      }
      default:
        throw new Error("Preview attempted an unexpected operation");
    }
  });
  return fixture;
}

function preview(params: URLSearchParams, user?: string) {
  return getScanDiscoveryContext(new Request(`${app}?${params}`, {
    headers: user ? { Authorization: `Bearer ${user}` } : undefined,
  }));
}

test("Discovery preview projects bounded context for an owned result without sending raw evidence", async (t) => {
  const fixture = setupPreview(t);
  const params = new URLSearchParams({ discoveryProblemId: problemId });
  const response = await preview(params, owner);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), {
    title: fixture.row.problem_title,
    discovery: {
      audience: fixture.row.affected_niches,
      problem: fixture.row.problem_summary,
      solutionHypotheses: fixture.row.suggested_solutions,
    },
    externalSourceCount: 1,
  });
  fixture.row.affected_niches = " ".repeat(5);
  const missingAudience = await (await preview(params, owner)).json();
  assert.equal(missingAudience.discovery.audience, undefined);
  assert.equal(missingAudience.discovery.region, undefined);
});

test("Discovery preview denies unauthenticated, foreign, unfinished and ambiguous references", async (t) => {
  const fixture = setupPreview(t);
  const params = new URLSearchParams({ discoveryProblemId: problemId });
  assert.equal((await preview(params)).status, 401);
  fixture.admitted = false;
  assert.equal((await preview(params, owner)).status, 403);
  fixture.admitted = true;
  assert.equal((await preview(new URLSearchParams({ discoveryProblemId: "invalid" }), owner)).status, 404);
  assert.equal((await preview(new URLSearchParams({ discoveryProblemId: problemId, weeklyOpportunity: problemId }), owner)).status, 404);
  const repeated = new URLSearchParams(params);
  repeated.append("discoveryProblemId", problemId);
  assert.equal((await preview(repeated, owner)).status, 404);
  assert.equal(fixture.resultReads, 0);

  const foreign = await preview(params, stranger);
  assert.equal(foreign.status, 404);
  assert.doesNotMatch(await foreign.text(), /Manual reconciliation|Reporting leads/);
  fixture.status = "processing";
  assert.equal((await preview(params, owner)).status, 404);
});
