import assert from "node:assert/strict";
import test from "node:test";
import { weeklyCalendar } from "../lib/weekly-editorial/period.ts";
import { isWeeklyPeriod, parseWeeklyOpportunityRef, type EditorialSource, type PublishedEdition } from "../lib/weekly-editorial/contract.ts";
import { buildEditorialContent, validateEditorialOutput, WeeklyQualityError } from "../lib/weekly-editorial/quality.ts";
import { isEditorialSourceRelevant, normalizeEditorialSource, prepareWeeklyEdition, weeklyResearchPlan } from "../lib/weekly-editorial/generation.ts";
import { publicSourceRole } from "../lib/evidence/sources/public-source-relevance.ts";

const claim = { id: "00000000-0000-4000-8000-000000000011", attempt: 1, period: "2026-11-30",
  research_start: "2026-11-23T07:00:00Z", research_end: "2026-11-30T07:00:00Z" };
const sources = ["example.com", "example.org", "example.net"].map((host, index): EditorialSource => ({
  id: `source-${index}`, beat: "invoice-reconciliation", origin: host, url: `https://${host}/invoice`,
  title: "Synthetic reconciliation notes", excerpt: `A distinct synthetic reconciliation excerpt from ${host}.`,
  collectedAt: "2026-11-30T07:00:00Z", publishedAt: null, fingerprint: host, kind: "indexed_excerpt",
}));
const cite = ({ id, excerpt }: EditorialSource) => ({ sourceId: id, excerpt });
const candidate = () => ({
  brief: [{ ...cite(sources[0]), interpretation: "Review exceptions during invoice close." }],
  opportunities: [{
    key: "invoice-reconciliation", segment: "Small accounting teams", problem: "Investigate manual credit matching",
    observations: sources.map((source, index) => ({ ...cite(source), stance: index === 2 ? "contradicting" : "supporting" })),
    hypotheses: ["Test a review queue"], differentiation: null, commercialAssumptions: ["The close lead owns the decision"],
    next: { method: "interview", action: "Review the last credit exception", falsifier: "the accounting system handled it automatically" },
  }],
});
const validate = (value: unknown, evidence = sources) => validateEditorialOutput(JSON.stringify(value), evidence);

test("Bahia Monday period changes at local midnight, preparation at 04:00, publication at 06:00", () => {
  const at = (timestamp: string) => weeklyCalendar(new Date(timestamp));
  assert.equal(at("2026-11-30T02:59:59Z").period, "2026-11-23");
  assert.equal(at("2026-11-30T03:00:00Z").period, "2026-11-30");
  assert.equal(at("2026-11-30T06:59:59Z").canPrepare, false);
  assert.equal(at("2026-11-30T07:00:00Z").canPrepare, true);
  assert.equal(at("2026-11-30T08:59:59Z").publicationDue, false);
  assert.equal(at("2026-11-30T09:00:00Z").publicationDue, true);
  assert.equal(at("2026-11-30T15:00:00Z").canPrepare, false);
  assert.equal(at("2027-01-01T03:00:00Z").next, "2027-01-04");
});

test("private, unapproved, unsafe and out-of-window source candidates are discarded", () => {
  const normalize = (url: string, date = "2026-11-26") => normalizeEditorialSource({
    provider: "serpapi", sourceType: "google_search", url, publishedAt: date,
    title: "Synthetic source", snippet: "A synthetic, relatively long source excerpt.",
  }, "invoice-reconciliation", ["example.com"], claim, "2026-11-30T07:00:00Z");
  for (const url of ["https://reddit.com/example", "http://example.com/", "https://u:p@example.com/", "https://example.com.evil.org/"]) assert.equal(normalize(url), null);
  assert.equal(normalize("https://example.com/source", "2026-11-22"), null);
  assert.equal(normalize("https://example.com/source", "Nov 22, 2026"), null);
  assert.equal(normalize("https://example.com/source", "Nov 24, 2026")?.publishedAt, "2026-11-24");
  assert.equal(normalize("https://example.com/source", "Nov 31, 2026"), null);
  assert.equal(normalize("https://example.com/source", "2026-02-30"), null);
  assert.equal(normalize("https://example.com/source", "2 days ago"), null);
  assert.equal(normalize("https://example.com/source?secret=fixture"), null);
  assert.equal(normalize("https://example.com/source?utm_source=fixture")?.url, "https://example.com/source");
});

test("Weekly beat screening excludes unrelated search excerpts and retains relevant counterevidence", () => {
  assert.equal(isEditorialSourceRelevant({ beat: "access-review-evidence", title: "Code analysis FAQ",
    excerpt: "The tool adds a reasoning layer to manual review and static analysis." }), false);
  assert.equal(isEditorialSourceRelevant({ beat: "access-review-evidence", title: "Access certification",
    excerpt: "The review is automated when entitlements already match the policy." }), true);
  assert.equal(isEditorialSourceRelevant({ beat: "invoice-reconciliation", title: "Payroll reconciliation",
    excerpt: "Compare payroll registers with employee payments and deductions." }), false);
  assert.equal(isEditorialSourceRelevant({ beat: "invoice-reconciliation", title: "Accounting workflow",
    excerpt: "The credit matching rule handles these exceptions without a separate manual review." }), true);
  assert.equal(isEditorialSourceRelevant({ beat: "disbursement-controls", title: "Government audit",
    excerpt: "We could not reconcile the disbursements because the supporting documentation was incomplete." }), true);
  assert.equal(isEditorialSourceRelevant({ beat: "disbursement-controls", title: "Grant application",
    excerpt: "Applicants can apply before the deadline to receive a grant." }), false);
  assert.equal(publicSourceRole("Audit of program expenditures",
    "The audit found insufficient supporting documentation for the claimed program expenditures."), "problem");
});

test("Weekly can direct a bounded beat to separate approved hosts without expanding authorization", () => {
  const hosts = ["example.com", "example.org"];
  const a = { beat: "disbursement-controls", hosts: ["example.com"] };
  const b = { beat: "disbursement-controls", hosts: ["example.org"] };
  assert.deepEqual(weeklyResearchPlan(hosts, JSON.stringify([a, b])), [a, b]);
  assert.deepEqual(weeklyResearchPlan(hosts, JSON.stringify([a, a])), []);
  assert.deepEqual(weeklyResearchPlan(hosts, JSON.stringify([a, b, a])), []);
  assert.deepEqual(weeklyResearchPlan(hosts, JSON.stringify([{ ...a, hosts: ["example.net"] }])), []);
  assert.deepEqual(weeklyResearchPlan(hosts, JSON.stringify([{ ...a, beat: "unknown" }])), []);
  assert.deepEqual(weeklyResearchPlan(hosts, undefined).map(({ beat }) => beat), ["invoice-reconciliation", "access-review-evidence"]);
});

test("Weekly rejects sources dated after actual collection even in an open research week", () => {
  const result = { provider: "serpapi", sourceType: "google_search", url: "https://example.com/report",
    title: "Recent report", snippet: "A synthetic example of a relevant public source excerpt.", publishedAt: "Nov 29, 2026" };
  assert.equal(normalizeEditorialSource(result, "invoice-reconciliation", ["example.com"], claim, "2026-11-28T14:00:00Z"), null);
});

test("an editorial search polls the archive using its original edition reservation", async (t) => {
  const env = {
    VERCEL_DEPLOYMENT_ID: "dpl_fixture",
    WEEKLY_PUBLIC_SOURCE_HOSTS: "audit.example.org,b.example.org",
    WEEKLY_PUBLIC_SOURCE_PLAN: JSON.stringify([{ beat: "disbursement-controls", hosts: ["audit.example.org"] }, { beat: "disbursement-controls", hosts: ["b.example.org"] }]),
    SERPAPI_API_KEY: "fixture",
    OPENROUTER_API_KEY: "fixture",
  };
  for (const [name, value] of Object.entries(env)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  const calls: Array<[string, Record<string, unknown>]> = [];
  const db = {
    rpc: (name: string, args: Record<string, unknown>) => {
      calls.push([name, args]);
      return { abortSignal: async () => ({ data: name === "weekly_begin" ? [claim] : name === "weekly_finalize" ? "coverage" : true }) };
    },
    from: () => ({ select() { return this; }, lt() { return this; }, not() { return this; },
      order() { return this; }, limit() { return this; }, abortSignal: async () => ({ data: [] }) }),
  } as unknown as Parameters<typeof prepareWeeklyEdition>[0];
  let id = "";
  const paths: string[] = [];
  const outcome = await prepareWeeklyEdition(db, () => new Date("2026-11-30T07:05:00Z"), async (input) => {
    const url = new URL(String(input));
    paths.push(url.pathname);
    if (url.pathname === "/search.json") {
      id = String(paths.length).padStart(24, "0");
      assert.equal(url.searchParams.get("async"), "true");
      return Response.json({ search_metadata: { id, status: "Queued" } });
    }
    assert.equal(url.pathname, "/searches/" + id + ".json");
    return Response.json({ search_metadata: { id, status: "Success" }, organic_results: [] });
  });
  assert.equal(outcome, "coverage");
  assert.equal(paths.length, 4);
  const step = ["weekly_editorial_dispatch", "weekly_receipt", "weekly_editorial_finish", "weekly_record_step"];
  assert.deepEqual(calls.map(([name]) => name), ["weekly_begin", ...step, ...step, "weekly_finalize"]);
  assert.deepEqual(calls.slice(1, -1).map(([, args]) => args.p_slot), [1,1,1,1,2,2,2,2]);
});

test("editorial validation rejects made-up IDs, invented excerpts, unrelated sources, omitted counterevidence and unsupported precision", () => {
  const mutations = [
    (value: ReturnType<typeof candidate>) => { value.brief[0].sourceId = "made-up"; },
    (value: ReturnType<typeof candidate>) => { value.brief[0].excerpt = "This fabricated quote is not in the source."; },
    (value: ReturnType<typeof candidate>) => { value.opportunities[0].key = "access-review-evidence"; },
    (value: ReturnType<typeof candidate>) => { value.opportunities[0].observations.pop(); },
    (value: ReturnType<typeof candidate>) => { value.brief[0].interpretation = "Validated demand from 90% of the TAM."; },
    (value: ReturnType<typeof candidate>) => { value.opportunities[0].observations[1].stance = "context"; },
  ];
  for (const mutate of mutations) {
    const value = candidate();
    mutate(value);
    assert.throws(() => validate(value), WeeklyQualityError);
  }
  assert.equal(validate(candidate()).opportunities[0].observations[2].stance, "contradicting");
  assert.throws(() => validate(candidate(), sources.map((source, index) =>
    index === 1 ? { ...source, evidenceRole: "context" } : source)), WeeklyQualityError);
  assert.equal(validate(candidate(), sources.map((source, index) =>
    index === 2 ? { ...source, evidenceRole: "context" } : source)).opportunities[0].observations[2].stance, "contradicting");
  assert.deepEqual(validate({ brief: [], opportunities: [] }, []), { brief: [], opportunities: [] });
  assert.throws(() => validate({ brief: [], opportunities: [] }), WeeklyQualityError);
});

test("edition history distinguishes repeated, newly covered, conflicting and noncomparable observations", () => {
  const withCounter = validate(candidate());
  const input = candidate();
  input.opportunities[0].observations[2].stance = "context";
  const report = validate(input);
  const build = (previous: PublishedEdition | null, current = report) =>
    buildEditorialContent({ report: current, sources, researchKey: "fixture", previous });
  const previous: PublishedEdition = {
    id: claim.id,
    period: "2026-11-23",
    research_start: "2026-11-16T07:00:00Z",
    research_end: "2026-11-23T07:00:00Z",
    created_at: "2026-11-23T07:00:00Z",
    published_at: "2026-11-23T09:00:00Z",
    content: build(null),
  };
  assert.equal(build(null).evolution[0].signal, "insufficient");
  assert.equal(build(previous, withCounter).evolution[0].signal, "contradictory");
  assert.match(build(previous).evolution[0].detail, /repeated coverage/);
  const earlierWithoutOpportunity = { ...previous, content: { ...previous.content, opportunities: [], sources: sources.slice(1) } };
  assert.equal(build(earlierWithoutOpportunity).evolution[0].signal, "new");
  assert.equal(build({ ...previous, content: { ...previous.content, researchKey: "different" } }).evolution[0].signal, "insufficient");
  assert.deepEqual(parseWeeklyOpportunityRef(`${claim.id}:invoice-reconciliation`), { editionId: claim.id, key: "invoice-reconciliation" });
  assert.equal(parseWeeklyOpportunityRef(`${claim.id}:forged`), null);
  assert.equal(build({ ...previous, content: { ...previous.content, synthetic: true } }).evolution[0].signal, "insufficient");
});

test("archive pagination accepts only exact Monday dates", () => {
  assert.equal(isWeeklyPeriod("2026-11-30"), true);
  for (const date of ["2026-11-31", "2026-12-01", "2026-11-30T00:00:00Z", "infinity", "0000-01-03"]) {
    assert.equal(isWeeklyPeriod(date), false);
  }
});
