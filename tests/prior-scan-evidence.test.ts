import assert from "node:assert/strict";
import test from "node:test";
import type { NormalizedDataMoatItem } from "../lib/data-moat/aggregation.ts";
import { validateIdeaAgainstDataMoatContext, type IdeaValidationDataMoatContext } from "../lib/idea-validation/engine.ts";
import { priorScanEvidenceContext, readPriorScanEvidence } from "../lib/results/prior-scan-evidence.ts";

const origin = { id: "origin", user_id: "owner", status: "completed", created_at: "2026-12-01T00:00:00Z" };
const sourceText = "Our forklift team records a parts delay once per shift in a handwritten log.";
const reference = "https://example.test/cases/parts";
const priorDate = "2026-11-25T00:00:00Z";
function entry(id: string, summary = sourceText, extra: Partial<NormalizedDataMoatItem> = {}): NormalizedDataMoatItem {
  return { id, ownerId: origin.user_id, title: "Warehouse study", summary, source: "completed_scans", kind: "scan",
    occurredAt: priorDate, metadata: {}, ...extra };
}
function provenance(excerpt: string, extras: Record<string, unknown> = {}) {
  return readPriorScanEvidence({ version: "scan-research@1", evidence: [{ sourceKind: "pasted_evidence", excerpt, ...extras }] });
}
function context(items: NormalizedDataMoatItem[]) {
  return { userId: origin.user_id, items, sharedContext: [], evidenceCounts: {}, aggregationDiagnostics: {} } as unknown as IdeaValidationDataMoatContext;
}

test("prior alignment excludes the current Scan, sibling opportunities, future rows, derived records, and foreign ownership", () => {
  const rows = [
    entry(origin.id), entry("sibling", sourceText, { source: "generated_opportunities", kind: "opportunity", parentId: origin.id }),
    entry("saved", sourceText, { source: "saved_ideas", kind: "saved_idea" }),
    entry("future", sourceText, { occurredAt: "2026-12-02T00:00:00Z" }),
    entry("foreign", sourceText, { ownerId: "other" }),
    entry("older"),
  ];
  const evidence = new Map(rows.map(({ id }) => [id, provenance(id === "older" ? "Warehouse staff track each forklift repair on a whiteboard near dispatch." : sourceText)]));
  assert.deepEqual(priorScanEvidenceContext(context(rows), origin, evidence).items.map(({ id }) => id), ["older"]);
  assert.deepEqual(priorScanEvidenceContext(context(rows), { ...origin, user_id: "other" }, evidence).items, []);
});

test("equivalent excerpts, canonical URLs, and copied prior records contribute at most once", () => {
  const rows = ["exact", "reuse", "earlier", "earlier-copy"].map((id) => entry(id));
  const previous = "The packing manager checks outstanding repair orders against inventory before every afternoon shift.";
  const evidence = new Map([
    [origin.id, provenance(sourceText + " " + reference)],
    ["exact", provenance(sourceText)],
    ["reuse", provenance("A separate interpretation of the same source " + reference + "?utm_source=copy#section")],
    ["earlier", provenance(previous)],
    ["earlier-copy", provenance(previous.toUpperCase())],
  ]);
  assert.deepEqual(priorScanEvidenceContext(context(rows), origin, evidence).items.map(({ id }) => id), ["earlier"]);
});

test("prior comparisons retain distinct support and contradiction, omit unrelated history and abstain without provenance", () => {
  const rows = [
    entry("support", "Warehouse forklift operators need to locate a replacement part."),
    entry("contradiction", "Warehouse forklift supervisor says this approach is not viable."),
    entry("unrelated", "Hotel guests plan meals.", { title: "Travel notes" }),
  ];
  const evidence = new Map([[origin.id, provenance(sourceText)], ...rows.map(({ id, summary }) => [id, provenance(summary)] as const)]);
  const score = (dataMoatContext: IdeaValidationDataMoatContext) => validateIdeaAgainstDataMoatContext({
    userId: origin.user_id, idea: { title: "Warehouse forklift" }, dataMoatContext, now: () => Date.parse(origin.created_at),
  });
  const result = score(priorScanEvidenceContext(context(rows), origin, evidence));
  assert.deepEqual(result.supportingSignals.map(({ itemId }) => itemId), ["support"]);
  assert.deepEqual(result.contradictorySignals.map(({ itemId }) => itemId), ["contradiction"]);
  assert.equal(score(priorScanEvidenceContext(context(rows), origin, new Map())).status, "insufficient_evidence");
});

test("mixed archived excerpts stay visible without counting the Scan as directional corroboration", () => {
  const mixed = entry("mixed", "completed");
  const evidence = new Map([
    [origin.id, provenance(sourceText)],
    [mixed.id, provenance("Forklift maintenance reporting from separate operators.", { discoveryCitations: [
      { url: "https://example.test/support", excerpt: "Forklift telemetry prevents some emergency repairs.", relationship: "supports" },
      { url: "https://example.test/counter", excerpt: "Local maintenance records already notify the operators.", relationship: "contradicts" },
    ] })],
  ]);
  const result = validateIdeaAgainstDataMoatContext({
    userId: origin.user_id, idea: { title: "Forklift telemetry" },
    dataMoatContext: priorScanEvidenceContext(context([mixed]), origin, evidence),
  });
  assert.equal(result.status, "insufficient_evidence");
  assert.equal(result.mixedPriorEvidenceCount, 1);
  assert.deepEqual(result.supportingSignals, []);
  assert.deepEqual(result.contradictorySignals, []);
});
