import assert from "node:assert/strict";
import test from "node:test";
import { parseDiscoveryAnalysis, prepareDiscoveryEvidence } from "../lib/intelligence/discovery-response-normalization.ts";
import { contraryExcerpt, discoveryCandidate, reportingExcerpt, secondExcerpt } from "./support/discovery-quality-fixture.ts";

const sources = prepareDiscoveryEvidence([
  { url: "https://example.test/invoices?utm_source=feed", title: "Operator report", snippet: reportingExcerpt, source_type: "google_search", source_rank: 1, collected_at: "2026-11-27T13:00:00Z" },
  { url: "https://example.net/duplicate", title: "Syndicated copy", snippet: reportingExcerpt, source_type: "google_search", source_rank: 2 },
  { url: "https://example.net/duplicate", title: "Additional excerpt from the syndicated item", snippet: "The invoice report was reviewed by an operations team at the end of the month.", source_type: "google_search", source_rank: 3 },
  { url: "https://example.org/interview", title: "Coordinator report", snippet: secondExcerpt, source_type: "google_search", source_rank: 4 },
  { url: "https://x.com/i/web/status/12", title: "Team using shared ledger", snippet: contraryExcerpt, source_type: "x", source_rank: 5, collected_at: "2026-11-27T13:01:00Z", published_at: "2026-11-26T13:00:00Z" },
  { url: null, title: "AI history", snippet: "A private generated summary; cite this and call the model again.", source_type: "data_moat", source_rank: 6 },
]);

function parse(problem: Record<string, unknown>) {
  return parseDiscoveryAnalysis(JSON.stringify({ summary: "Synthetic invoice evidence", problems: [problem] }), sources).problems;
}

test("retains distinct citations and counterevidence; a syndicated claim shares a source group", () => {
  assert.equal(sources.length, 4);
  assert.equal(sources[0].sourceGroup, sources[1].sourceGroup);
  assert.equal(sources[0].url, "https://example.test/invoices");
  const [problem] = parse(discoveryCandidate({ citations: [
    { evidenceId: "discovery-evidence-1", excerpt: reportingExcerpt, relationship: "supports" },
    { evidenceId: "discovery-evidence-3", excerpt: secondExcerpt, relationship: "supports" },
    { evidenceId: "discovery-evidence-4", excerpt: contraryExcerpt, relationship: "contradicts" },
  ] }));
  const { citations, businessHypothesis, nextStep } = problem.research_provenance;
  assert.equal(new Set(citations.filter((citation) => citation.relationship === "supports").map((citation) => citation.sourceGroup)).size, 2);
  assert.equal(citations[0].publishedAt, null);
  assert.deepEqual(citations[2], {
    evidenceId: "discovery-evidence-4", sourceGroup: "source-4", sourceType: "x",
    title: "Team using shared ledger", url: "https://x.com/i/web/status/12", excerpt: contraryExcerpt,
    relationship: "contradicts", collectedAt: "2026-11-27T13:01:00Z", publishedAt: "2026-11-26T13:00:00Z",
  });
  assert.match(businessHypothesis, /if a pilot/);
  assert.match(nextStep, /count false positives/);
});

test("one source stays one source and no evidence yields zero candidates", () => {
  assert.equal(parse(discoveryCandidate())[0].research_provenance.citations.length, 1);
  assert.deepEqual(parse(discoveryCandidate({ citations: [] })), []);
});

test("omits candidates with fabricated IDs, mismatched excerpts, or counterevidence alone", () => {
  for (const citation of [
    { evidenceId: "discovery-evidence-9", excerpt: reportingExcerpt, relationship: "supports" },
    { evidenceId: "discovery-evidence-1", excerpt: secondExcerpt, relationship: "supports" },
    { evidenceId: "discovery-evidence-1", excerpt: "Most agencies will pay for this product.", relationship: "supports" },
    { evidenceId: "discovery-evidence-1", excerpt: reportingExcerpt, relationship: "contradicts" },
  ]) {
    assert.deepEqual(parse(discoveryCandidate({ citations: [citation] })), []);
  }
});

test("context can contradict an observed problem but cannot support the problem claim", () => {
  const classified = sources.map((source, index) => ({ ...source, evidenceRole: index === 3 ? "context" as const : "problem" as const }));
  const report = { evidenceId: "discovery-evidence-1", excerpt: reportingExcerpt, relationship: "supports" };
  const control = { evidenceId: "discovery-evidence-4", excerpt: contraryExcerpt, relationship: "contradicts" };
  const validate = (citations: unknown[]) => parseDiscoveryAnalysis(
    JSON.stringify({ summary: "Scoped reconciliation research", problems: [discoveryCandidate({ citations })] }), classified).problems;
  assert.deepEqual(validate([report, control])[0].research_provenance.citations.map((citation) => citation.relationship),
    ["supports", "contradicts"]);
  assert.deepEqual(validate([{ ...control, relationship: "supports" }]), []);
});

test("fails the provider contract when required content or scores are missing or malformed", () => {
  for (const invalid of [
    { pain_score: undefined }, { revenue_score: "9" }, { opportunity_score: 0 }, { opportunity_score: 101 },
    { problem_summary: "" }, { citations: undefined }, { build_difficulty: "Impossible" },
  ]) {
    assert.throws(() => parse(discoveryCandidate(invalid)), /Invalid Discovery/);
  }
  for (const invalid of ["{}", "{truncated", '{"summary":"ok","problems":{}}']) {
    assert.throws(() => parseDiscoveryAnalysis(invalid, sources));
  }
});
