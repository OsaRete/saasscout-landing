import assert from "node:assert/strict";
import test from "node:test";
import { getScanDiscoveryContext, runScanServerOrchestration } from "../lib/scan/server-orchestration.ts";
import { counterexample, distinctReport, fixtureEdition, fixtureReference, fixtureScanConfig, fixtureToken, founderResearch,
  incident, insufficientFixtureEdition, installWeeklyScanFixture, originalReport, syndicatedReport } from "./support/weekly-scan-fixture.ts";

const url = "http://127.0.0.1:65531/api/scan/workflow";
const auth = { Authorization: "Bearer " + fixtureToken };
const preview = (reference = fixtureReference, headers = auth) =>
  getScanDiscoveryContext(new Request(url + "?" + new URLSearchParams({ weeklyOpportunity: reference }), { headers }));
const submit = (body: object = { weeklyOpportunity: fixtureReference, intent: {} }, headers: HeadersInit = auth) =>
  runScanServerOrchestration(new Request(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body) }), fixtureScanConfig);
const untouched = (fixture: ReturnType<typeof installWeeklyScanFixture>) =>
  assert.ok(Object.values(fixture.counters).every((count) => count === 0));

test("Weekly Scan groups the BETA-06A syndication case and preserves original sources and counterevidence", async (t) => {
  const fixture = installWeeklyScanFixture();
  t.after(fixture.restore);

  const response = await preview();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  const { externalSourceCount } = await response.json();
  assert.equal(externalSourceCount, 2);
  untouched(fixture);

  const result = await submit();
  assert.equal(result.status, 200, await result.clone().text());
  const { independentSourceCount, allowedEvidenceIds } = (await result.json()).workflow.evidenceSummary;
  assert.equal(independentSourceCount, externalSourceCount);
  assert.deepEqual(allowedEvidenceIds, ["external-snippet-001", "external-snippet-002"]);
  const research = fixture.persisted;
  assert.equal(research?.weeklyOpportunity, fixtureReference);
  assert.deepEqual(research?.evidence.map(({ evidenceId }) => evidenceId), allowedEvidenceIds);
  assert.deepEqual(research?.evidence[0].weeklySources?.map(({ excerpt }) => excerpt), [originalReport, syndicatedReport]);
  const expectedSources = fixture.edition!.sources.map(({ id, title, url, excerpt, publishedAt, collectedAt }) => ({
    id, title, url, excerpt, publishedAt, collectedAt,
    stance: fixture.edition!.opportunities[0].observations.find(({ sourceId }) => sourceId === id)?.stance,
  }));
  assert.deepEqual(research?.evidence.flatMap(({ weeklySources }) => weeklySources ?? []), expectedSources);
  for (const prompt of fixture.prompts) {
    assert.equal(prompt.split(incident).length - 1, 1);
    assert.match(prompt, /trade bulletin credits that same report/);
    assert.ok(prompt.includes(counterexample));
    assert.doesNotMatch(prompt, /EDITORIAL_ONLY|COMMERCIAL_(HYPOTHESIS|ASSUMPTION)_ONLY/);
  }
  assert.deepEqual(fixture.counters, { accepted: 1, claim: 1, reserve: 0, dispatch: 2, finish: 2, models: 2, events: 2 });
});

test("Weekly Scan keeps two links for exact copies and leaves distinct reports on the same topic separate", async (t) => {
  const fixture = installWeeklyScanFixture();
  t.after(fixture.restore);

  fixture.edition = fixtureEdition([originalReport, originalReport, counterexample]);
  assert.equal((await (await preview()).json()).externalSourceCount, 2);
  assert.equal((await submit()).status, 200);
  assert.equal(fixture.prompts[0].split(originalReport).length - 1, 1);
  assert.equal(fixture.persisted?.evidence[0].weeklySources?.length, 2);

  fixture.edition = fixtureEdition([originalReport, distinctReport, counterexample]);
  assert.equal((await (await preview()).json()).externalSourceCount, 3);
  assert.equal((await submit()).status, 200);
  assert.equal(fixture.persisted?.evidence.length, 3);

  // Overlap above the existing 60-character floor is still insufficient when
  // the common line is a smaller part of both reports' distinct observations.
  const heading = "Published in the month end accounting operations newsletter for finance teams.";
  fixture.edition = fixtureEdition([heading + " " + originalReport, heading + " " + distinctReport, counterexample]);
  assert.equal((await (await preview()).json()).externalSourceCount, 3);
});

test("Weekly Scan preserves qualifying text from different copies under one evidence ID", async (t) => {
  const fixture = installWeeklyScanFixture();
  t.after(fixture.restore);
  const qualification = "The incident was corrected before close and produced zero delays.";
  fixture.edition = fixtureEdition([originalReport, incident + " " + qualification, counterexample]);
  assert.equal((await submit()).status, 200);
  assert.equal(fixture.persisted?.evidence.length, 2);
  assert.equal(fixture.persisted?.evidence[0].weeklySources?.[1].excerpt, incident + " " + qualification);
  assert.ok(fixture.prompts[0].includes(qualification));
});

test("Weekly preview and submission retain all links when joined excerpts match a complete report", async (t) => {
  const fixture = installWeeklyScanFixture();
  t.after(fixture.restore);
  const first = "Operators matched the credits manually.";
  const second = "The backlog cleared at the end of close.";
  fixture.edition = fixtureEdition([first, first + " " + second, second], [
    "https://example.com/first", "https://example.org/combined", "https://example.com/second",
  ]);
  assert.equal((await (await preview()).json()).externalSourceCount, 1);
  untouched(fixture);
  const result = await submit();
  assert.equal(result.status, 200, await result.clone().text());
  assert.equal((await result.json()).workflow.evidenceSummary.independentSourceCount, 1);
  assert.equal(fixture.persisted?.evidence[0].weeklySources?.length, 3);
});

test("Weekly Scan requires founder research when the imported excerpts fail the existing evidence gate", async (t) => {
  const fixture = installWeeklyScanFixture();
  t.after(fixture.restore);
  fixture.edition = insufficientFixtureEdition();
  assert.equal((await (await preview()).json()).externalSourceCount, 0);
  const missing = await submit();
  assert.equal(missing.status, 400);
  assert.equal((await missing.json()).error.code, "scan_workflow_evidence_failed");
  untouched(fixture);

  const result = await submit({ weeklyOpportunity: fixtureReference, intent: {}, pastedEvidence: founderResearch });
  assert.equal(result.status, 200, await result.clone().text());
  assert.equal((await result.json()).workflow.evidenceSummary.independentSourceCount, 1);
  assert.deepEqual(fixture.persisted?.evidence.map((item) => item.evidenceId), ["pasted-evidence-001"]);
});

test("Weekly Scan rejects synthetic, forged, unauthorized and unpublished references before metered work", async (t) => {
  const fixture = installWeeklyScanFixture();
  t.after(fixture.restore);

  fixture.edition = { ...fixtureEdition(), synthetic: true };
  assert.equal((await (await preview()).json()).synthetic, true);
  assert.equal((await submit()).status, 422);
  assert.equal((await submit({ weeklyOpportunity: fixtureReference, intent: {}, externalSourceCount: 3 })).status, 400);
  assert.equal((await preview("invalid")).status, 404);
  assert.equal((await getScanDiscoveryContext(new Request(
    url + "?" + new URLSearchParams([["weeklyOpportunity", fixtureReference], ["weeklyOpportunity", fixtureReference]]),
    { headers: auth },
  ))).status, 404);
  assert.equal((await getScanDiscoveryContext(new Request(
    url + "?" + new URLSearchParams({ weeklyOpportunity: fixtureReference, discoveryProblemId: "untrusted" }),
    { headers: auth },
  ))).status, 404);
  const forged = fixtureReference.replace("invoice-reconciliation", "access-review-evidence");
  assert.equal((await preview(forged)).status, 404);
  assert.equal((await submit({ weeklyOpportunity: forged, intent: {} })).status, 404);
  assert.equal((await preview(fixtureReference, { Authorization: "" })).status, 401);
  assert.equal((await submit(undefined, {})).status, 401);
  fixture.admitted = false;
  assert.equal((await preview()).status, 403);
  assert.equal((await submit()).status, 403);
  fixture.admitted = true;
  fixture.entitled = false;
  assert.equal((await preview()).status, 404);
  assert.equal((await submit()).status, 404);
  fixture.entitled = true;
  fixture.edition = null; // The published-only resolver has no result for a draft.
  assert.equal((await preview()).status, 404);
  assert.equal((await submit()).status, 404);
  untouched(fixture);
});

test("Direct Scan continues to accept founder research without Weekly context", async (t) => {
  const fixture = installWeeklyScanFixture();
  t.after(fixture.restore);
  const result = await submit({ intent: { market: "Invoice reconciliation" }, pastedEvidence: founderResearch });
  assert.equal(result.status, 200, await result.clone().text());
  assert.equal((await result.json()).workflow.evidenceSummary.independentSourceCount, 1);
  assert.equal(fixture.persisted?.weeklyOpportunity, undefined);
});
