import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";

import { collectExternalSources } from "../lib/evidence/sources/discovery-external-sources.ts";

import { withProviderBudget } from "../lib/spending/provider-budget.ts";
const admittedSources = (limit: number) => withProviderBudget(
  { userId: "synthetic-user", workflow: "discovery", requestId: "synthetic-request" },
  () => collectExternalSources(limit),
  { rpc: async () => ({ data: true, error: null }) },
);

const searchReceipt = { id: "0123456789abcdef01234567", status: "Success" };

const originalSerpApiKey = process.env.SERPAPI_API_KEY;
const originalXBearerToken = process.env.X_BEARER_TOKEN;

afterEach(() => {
  if (originalSerpApiKey === undefined) delete process.env.SERPAPI_API_KEY;
  else process.env.SERPAPI_API_KEY = originalSerpApiKey;
  if (originalXBearerToken === undefined) delete process.env.X_BEARER_TOKEN;
  else process.env.X_BEARER_TOKEN = originalXBearerToken;
  mock.restoreAll();
});

describe("collectExternalSources", () => {
  it("preserves Google/X source shape, categorization, scoring, deduplication and final limit", async () => {
    process.env.SERPAPI_API_KEY = "serp-key";
    process.env.X_BEARER_TOKEN = "x-token";

    const requestedUrls: string[] = [];
    mock.method(globalThis, "fetch", async (url: string | URL) => {
      const urlValue = String(url);
      requestedUrls.push(urlValue);

      if (urlValue.startsWith("https://serpapi.com/search.json")) {
        return new Response(
          JSON.stringify({
            search_metadata: searchReceipt, organic_results: [
              {
                title: "Manual workflow for agency clients",
                link: "https://example.com/manual-workflow",
                snippet: "Agencies wasting time in google sheets for client operations.",
                position: 3,
              },
              {
                title: "Duplicate manual workflow result",
                link: "https://example.com/manual-workflow",
                snippet: "Duplicate should be removed by URL.",
                position: 4,
              },
            ],
          }),
          { status: 200 }
        );
      }

      return new Response(
        JSON.stringify({
          data: [
            {
              id: "tweet-1",
              text: "Our agency business is wasting time on manual workflow and client operations every day.",
              lang: "en",
              created_at: "2026-11-25T13:00:00Z",
              public_metrics: {
                like_count: 4,
                reply_count: 3,
                quote_count: 2,
                bookmark_count: 1,
                impression_count: 100,
              },
            },
            {
              id: "tweet-2",
              text: "RT @someone business workflow should not pass",
              lang: "en",
              public_metrics: { like_count: 1000 },
            },
          ],
        }),
        { status: 200 }
      );
    });

    const { sources } = await admittedSources(2);

    assert.equal(
      requestedUrls.filter((url) => url.startsWith("https://serpapi.com/search.json")).length,
      4
    );
    assert.equal(
      requestedUrls.some((url) => url.startsWith("https://api.x.com/2/tweets/search/recent")),
      true
    );
    assert.equal(sources.length, 2);
    for (const source of sources) assert.ok(source.collected_at && Number.isFinite(Date.parse(source.collected_at)));
    assert.deepEqual(sources.map(({ collected_at, ...source }) => {
      assert.ok(collected_at);
      return source;
    }), [
      {
        title: "Manual workflow for agency clients",
        url: "https://example.com/manual-workflow",
        snippet: "Agencies wasting time in google sheets for client operations.",
        source_type: "google_search",
        evidence_role: "problem",
        published_at: null,
        source_rank: 3,
        signal_score: 0,
        category: "Sales",
      },
      {
        title: "X Signal: Our agency business is wasting time on manual workflow and client operations every day.",
        url: "https://x.com/i/web/status/tweet-1",
        snippet: "Our agency business is wasting time on manual workflow and client operations every day.",
        source_type: "x",
        published_at: "2026-11-25T13:00:00.000Z",
        source_rank: 1,
        signal_score: 17,
        category: "Sales",
      },
    ]);
  });

  it("preserves X API failure behavior by returning only non-X results", async () => {
    process.env.SERPAPI_API_KEY = "serp-key";
    process.env.X_BEARER_TOKEN = "x-token";

    mock.method(globalThis, "fetch", async (url: string | URL) => {
      const urlValue = String(url);

      if (urlValue.startsWith("https://serpapi.com/search.json")) {
        return new Response(
          JSON.stringify({
            search_metadata: searchReceipt, organic_results: [
              {
                title: "Spreadsheet operations problem",
                link: "https://example.com/spreadsheet-operations",
                snippet: "Teams still using spreadsheets to manage operations.",
                position: 1,
              },
            ],
          }),
          { status: 200 }
        );
      }

      return new Response(JSON.stringify({ error: "rate limited" }), { status: 429 });
    });

    const errorLog = mock.method(console, "error", () => {});

    const { sources } = await admittedSources(3);

    assert.equal(errorLog.mock.callCount(), 1);
    assert.equal(sources.some((source) => source.source_type === "x"), false);
    assert.equal(sources[0].source_type, "google_search");
  });
});

it("optional X budget denial never dispatches X and retains metered Google sources", async () => {
  process.env.SERPAPI_API_KEY = "mock";
  process.env.X_BEARER_TOKEN = "mock";
  let requests = 0;
  mock.method(globalThis, "fetch", async (url: string | URL) => {
    assert.ok(String(url).startsWith("https://serpapi.com/search.json"));
    requests++;
    return new Response(JSON.stringify({search_metadata: searchReceipt, organic_results:[{title:"Manual workflow",link:"https://example.test/manual",snippet:"We review invoices manually when records do not match."}]}));
  });
  const { sources } = await withProviderBudget({userId:"synthetic",workflow:"discovery",requestId:"x-disabled"},
    () => collectExternalSources(2),
    {rpc:async (_name,args)=>({data:args.p_provider!=="x",error:null})});
  assert.equal(requests, 4);
  assert.equal(sources.length,1);
});

const prioritizedQueries = [
  "accounts payable invoice matching duplicate invoices manual reconciliation workaround forum",
  "field service work orders scheduling technician dispatch manual workaround forum",
  "appointment rescheduling missed appointments manual follow-up practice discussion",
  "inventory stock count discrepancy manual adjustment workaround operator discussion",
];

it("skips explicit research solicitations and keeps an operator counterexample within the per-query limit", async () => {
  process.env.SERPAPI_API_KEY = "mock";
  delete process.env.X_BEARER_TOKEN;
  mock.method(globalThis, "fetch", async (input: string | URL) => Response.json({
    search_metadata: searchReceipt, organic_results: new URL(input).searchParams.get("q") === prioritizedQueries[0] ? [
      { title: "Small business owners, what tasks take longest?", link: "https://example.com/solicitation",
        snippet: "I’m genuinely trying to understand where a new product could help." },
      { title: "Market research", link: "https://example.com/ideas",
        snippet: "I’m researching SaaS/product ideas and gathering pain points." },
      { title: "Invoice settlement", link: "https://example.com/report",
        snippet: "We still reconcile invoices in a spreadsheet when identifiers mismatch." },
      { title: "Independent operational report", link: "https://example.org/control",
        snippet: "Our team still handles credit exceptions in a spreadsheet after invoice matching." },
      { title: "Workflow", link: "https://example.net/lower-ranked", snippet: "We reconcile invoice exceptions separately." },
    ] : [],
  }));
  const { sources } = await admittedSources(5);
  assert.deepEqual(sources.map(({ url }) => url), ["https://example.com/report", "https://example.org/control"]);
});

it("ranks a lower search result with observed friction ahead of promo and duplicate results", async () => {
  process.env.SERPAPI_API_KEY = "mock";
  delete process.env.X_BEARER_TOKEN;
  const report = { title: "Work order imports", link: "https://example.com/community/imports",
    snippet: "We manually re-enter work orders when imports fail to preserve the technician assignment." };
  const control = { title: "Current control", link: "https://example.org/guide",
    snippet: "The existing assignment checklist handles dispatch without manual review." };
  mock.method(globalThis, "fetch", async (input: string | URL) => {
    const url = new URL(input);
    assert.equal(url.searchParams.get("num"), "10");
    return Response.json({ search_metadata: searchReceipt, organic_results: url.searchParams.get("q") === prioritizedQueries[0] ? [
      { title: "Get started", link: "https://example.com/promo", snippet: "Book a demo for our seamless all-in-one solution today." },
      control, report,
      { ...report, link: report.link + "?utm_source=tracking" },
      { ...report, link: "https://example.net/syndicated" },
    ] : [] });
  });
  const { sources } = await admittedSources(5);
  assert.deepEqual(sources.map(({ url, evidence_role }) => [url, evidence_role]), [
    [report.link, "problem"], [control.link, "context"],
  ]);
});

for (const allowance of [4, 2, 0]) {
  it(`uses prioritized sequential searches with ${allowance} available units`, async () => {
    process.env.SERPAPI_API_KEY = "mock";
    delete process.env.X_BEARER_TOKEN;

    const attemptedReservations: unknown[] = [];
    const queries: string[] = [];
    let activeRequest: unknown = null;

    mock.method(globalThis, "fetch", async (input: string | URL) => {
      const url = new URL(input);
      assert.equal(url.origin, "https://serpapi.com");
      assert.notEqual(activeRequest, null);
      queries.push(url.searchParams.get("q")!);
      return Response.json({ search_metadata: searchReceipt, organic_results: [{
        title: "Synthetic search result",
        link: `https://example.test/source/${queries.length}`,
        snippet: `We manually review invoice exceptions for fixture ${queries.length}.`,
      }] });
    });

    const result = await withProviderBudget(
      { userId: "synthetic-user", workflow: "discovery", requestId: "budget-test" },
      () => collectExternalSources(10),
      { rpc: async (name, args) => {
        assert.equal(args.p_provider, "serpapi");
        if (name === "application_reserve_provider") {
          assert.equal(activeRequest, null, "previous dispatch must finish before the next reservation");
          assert.equal(args.p_slots, 1);
          attemptedReservations.push(args.p_request_id);
          return { data: attemptedReservations.length <= allowance, error: null };
        }
        assert.equal(args.p_slot, 1);
        if (name === "application_dispatch_provider") {
          assert.equal(activeRequest, null);
          activeRequest = args.p_request_id;
        } else {
          assert.equal(name, "application_finish_provider");
          assert.equal(activeRequest, args.p_request_id);
          activeRequest = null;
        }
        return { data: true, error: null };
      } },
    );

    assert.equal(activeRequest, null);
    assert.deepEqual(attemptedReservations,
      prioritizedQueries.slice(0, allowance + 1).map((_, index) => `budget-test:${index + 1}`));
    assert.deepEqual(queries, prioritizedQueries.slice(0, allowance));
    assert.deepEqual(result.sources.map((source) => source.url),
      queries.map((_, index) => `https://example.test/source/${index + 1}`));
    assert.equal(result.limitedSearchCoverage, allowance < prioritizedQueries.length);
  });
}

it("stops after an unsuccessful SerpAPI dispatch and retains earlier evidence", async () => {
  process.env.SERPAPI_API_KEY = "mock";
  delete process.env.X_BEARER_TOKEN;

  const fetchMock = mock.method(globalThis, "fetch", async (input: string | URL) => {
    const query = new URL(input).searchParams.get("q");
    if (query === prioritizedQueries[0]) {
      return Response.json({ search_metadata: searchReceipt, organic_results: [{
        title: "Synthetic result",
        link: "https://example.test/source",
        snippet: "We review invoices manually when records do not match.",
      }] });
    }
    return Response.json({ error: "Unavailable" }, { status: 503 });
  });

  const result = await admittedSources(10);
  assert.equal(fetchMock.mock.callCount(), 2);
  assert.equal(result.limitedSearchCoverage, true);
  assert.deepEqual(result.sources.map((source) => source.url), ["https://example.test/source"]);
});

it("keeps collecting after SerpApi reports a successful but empty search", async () => {
  process.env.SERPAPI_API_KEY = "mock";
  delete process.env.X_BEARER_TOKEN;
  const fetchMock = mock.method(globalThis, "fetch", async (input: string | URL) =>
    new URL(input).searchParams.get("q") === prioritizedQueries[0]
      ? Response.json({ search_metadata: searchReceipt, search_information: { organic_results_state: "Fully empty" },
        error: "Google hasn't returned any results for this query." })
      : Response.json({ search_metadata: searchReceipt, organic_results: [{
        title: "Work order export", link: "https://example.test/export",
        snippet: "We manually re-enter work orders when records do not match.",
      }] }));
  const result = await admittedSources(5);
  assert.equal(fetchMock.mock.callCount(), 4);
  assert.equal(result.allSearchesFailed, false);
  assert.equal(result.limitedSearchCoverage, false);
  assert.deepEqual(result.sources.map(({ url }) => url), ["https://example.test/export"]);
});

for (const failure of ["transport loss", "invalid JSON", "unsuccessful HTTP response"] as const) {
  it(`retains SerpAPI sources after optional X ${failure} without retrying X`, async () => {
    process.env.SERPAPI_API_KEY = "mock";
    process.env.X_BEARER_TOKEN = "mock";
    const origins: string[] = [];

    mock.method(globalThis, "fetch", async (input: string | URL) => {
      const { origin } = new URL(input);
      origins.push(origin);
      if (origin === "https://serpapi.com") {
        return Response.json({ search_metadata: searchReceipt, organic_results: [{
          title: "Synthetic result",
          link: "https://example.test/source",
        snippet: "We review invoices manually when records do not match.",
        }] });
      }
      if (failure === "transport loss") throw new TypeError("Synthetic transport loss");
      if (failure === "unsuccessful HTTP response") return Response.json({}, { status: 503 });
      return new Response("Invalid JSON");
    });
    mock.method(console, "error", () => {});

    const { sources, limitedSearchCoverage } = await admittedSources(10);

    assert.equal(limitedSearchCoverage, true);
    assert.deepEqual(sources.map((source) => source.url), ["https://example.test/source"]);
    assert.deepEqual(origins, [...Array(4).fill("https://serpapi.com"), "https://api.x.com"]);
  });
}
