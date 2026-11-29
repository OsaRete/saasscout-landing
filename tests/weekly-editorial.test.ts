import assert from "node:assert/strict";
import test from "node:test";
import { weeklyCalendar } from "../lib/weekly-editorial/period.ts";
import { isWeeklyPeriod, parseWeeklyOpportunityRef, type EditorialSource, type PublishedEdition } from "../lib/weekly-editorial/contract.ts";
import { buildEditorialContent, validateEditorialOutput, WeeklyQualityError } from "../lib/weekly-editorial/quality.ts";
import { normalizeEditorialSource } from "../lib/weekly-editorial/generation.ts";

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
  const normalize = (url: string, date?: string) => normalizeEditorialSource({
    provider: "serpapi", sourceType: "google_search", url, publishedAt: date,
    title: "Synthetic source", snippet: "A synthetic, relatively long source excerpt.",
  }, "invoice-reconciliation", ["example.com"], claim, "2026-11-30T07:00:00Z");
  for (const url of ["https://reddit.com/example", "http://example.com/", "https://u:p@example.com/", "https://example.com.evil.org/"]) assert.equal(normalize(url), null);
  assert.equal(normalize("https://example.com/source", "2026-11-22"), null);
  assert.equal(normalize("https://example.com/source", "2026-02-30")?.publishedAt, null);
  assert.equal(normalize("https://example.com/source", "2 days ago")?.publishedAt, null);
  assert.equal(normalize("https://example.com/source?secret=fixture"), null);
  assert.equal(normalize("https://example.com/source?utm_source=fixture")?.url, "https://example.com/source");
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
