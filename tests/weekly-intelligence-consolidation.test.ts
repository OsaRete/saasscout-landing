import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getWeeklyIntelligencePeriod, mapAuthoritativeWeeklyToDashboard, rotateWeeklyRecipients } from "../lib/weekly-intelligence.ts";

function read(path: string) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("legacy generate-weekly-report route is a deprecated compatibility endpoint with no persistence path", () => {
  const route = read("app/api/generate-weekly-report/route.ts");
  assert.match(route, /deprecated/i);
  assert.match(route, /authoritative_endpoint/);
  assert.doesNotMatch(route, /weekly_reports/);
  assert.doesNotMatch(route, /weekly_niches/);
  assert.doesNotMatch(route, /\.from\("weekly_intelligence_runs"\)/);
  assert.doesNotMatch(route, /\.from\("weekly_detected_problems"\)/);
});

test("dashboard uses the canonical reader rather than private history", () => {
  const dashboard = read("app/dashboard/page.tsx");
  assert.match(dashboard, /fetch\("\/api\/weekly-intelligence"/);
  assert.doesNotMatch(dashboard, /weekly_intelligence_runs|weekly_detected_problems|weekly_reports|weekly_niches/);
});

test("central editorial generation uses system history for deduplication and only published prior editions for comparison", () => {
  const generation = read("lib/weekly-editorial/generation.ts");
  assert.deepEqual([...generation.matchAll(/\.from\("([^"]+)"\)/g)].map((match) => match[1]),
    ["weekly_editorial_editions", "weekly_editorial_editions", "weekly_editorial_editions", "application_provider_reservations", "application_spending_policy"]);
  assert.match(generation, /let cursor = calendar\.period;[\s\S]*\.lt\("period", cursor\)[\s\S]*cursor = data\.at\(-1\)!\.period/);
  assert.match(generation, /if \(row\.content\.synthetic\) continue;\s*if \(row\.period === calendar\.previous && row\.published_at\) previous = row;/);
  assert.match(generation, /history\.push\(\.\.\.\(row\.content\.sources[\s\S]*collectSources\(run, config\.plan, config\.documents, history,/);
  assert.match(generation, /createWeeklySerpApiProvider/);
  assert.match(generation, /validateEditorialOutput/);
});

test("shared claim and publication use one canonical period and a leased writer", () => {
  const migration = read("supabase/migrations/20261128170349_beta05_central_weekly_editorial.sql");
  assert.match(migration, /period date NOT NULL UNIQUE/);
  assert.match(migration, /weekly_editorial_one_processing/);
  assert.match(migration, /ON CONFLICT \(period\) DO UPDATE/);
  assert.match(migration, /e\.attempt = p_attempt AND e\.state = 'processing'/);
  assert.match(migration, /state = 'ready' AND publication_target <= p_now/);
});

test("dashboard compatibility model is derived from authoritative run and problem rows", () => {
  const result = mapAuthoritativeWeeklyToDashboard(
    {
      id: "run-1",
      period_start: "2026-07-13T00:00:00.000Z",
      period_end: "2026-07-20T00:00:00.000Z",
      summary: "Weekly summary",
      total_sources_analyzed: 4,
    },
    [
      { id: "problem-b", run_id: "run-1", problem_title: "B", affected_niches: "B2B", pain_score: 8, trend_score: 7 },
      { id: "problem-a", run_id: "run-1", problem_title: "A", affected_niches: "Agencies", pain_score: 6, trend_score: 9 },
    ],
  );

  assert.equal(result.weeklyReport?.week_start, "2026-07-13T00:00:00.000Z");
  assert.equal(result.weeklyReport?.strongest_trend, "A");
  assert.equal(result.weeklyReport?.average_trend_score, 8);
  assert.deepEqual(result.weeklyNiches.map((niche) => niche.id), ["problem-a", "problem-b"]);
});

import { normalizeWeeklyProblemsForPersistence, runAuthoritativeWeeklyGenerationForUser, type AuthoritativeWeeklyGenerationRepository } from "../lib/weekly-intelligence-service.ts";

test("scheduler calls the system service and report HTTP stays read-only", () => {
  const reader = read("app/api/weekly-intelligence/route.ts");
  const scheduler = read("app/api/cron/route.ts");
  assert.match(reader, /await requireUser\(req\)[\s\S]*readWeeklyEditions\(req, editionId\)/);
  assert.doesNotMatch(reader, /export async function POST|prepareWeeklyEdition|publishWeeklyEdition/);
  assert.match(scheduler, /await prepareWeeklyEdition\(db,/);
  assert.match(scheduler, /const mayPublish = phase !== "prepare" && publicationEnabled/);
  assert.equal([...scheduler.matchAll(/await publishWeeklyEdition\(db,/g)].length, 2);
  assert.match(scheduler, /const recovered = phase === "reconcile" && mayPublish && \["coverage", "monitoring", "opportunity"\]\.includes\(preparation\);[\s\S]*if \(recovered\)[\s\S]*await publishWeeklyEdition\(db, true, deadline\)/);
  const generation = read("lib/weekly-editorial/generation.ts");
  assert.match(generation, /rpc\(db, deadline, "weekly_release", \{ p_deployment: process\.env\.VERCEL_DEPLOYMENT_ID, p_reconcile: reconcile \}/);
  assert.doesNotMatch(generation, /"weekly_editorial_publish"/);
  assert.doesNotMatch(scheduler, /runWeeklyGenerationForUser|weekly_reports|weekly_niches/);
});

test("scheduler has no founder selection path and uses a server-only secret", () => {
  const scheduler = read("app/api/cron/route.ts");
  assert.match(scheduler, /CRON_SECRET/);
  assert.match(scheduler, /timingSafeEqual/);
  assert.match(scheduler, /query.size !== 1/);
  assert.doesNotMatch(scheduler, /user_profiles|weekly_intelligence_enabled|auth\.getUser|user_id/);
});

test("the same UTC period keeps its recipient order and successive weeks rotate priority", () => {
  const users = ["a", "b", "c", "d"];
  const periodFor = (day: number) => getWeeklyIntelligencePeriod(new Date(Date.UTC(2026, 10, day)));
  const first = rotateWeeklyRecipients(users, periodFor(2));
  assert.deepEqual(rotateWeeklyRecipients(users, periodFor(8)), first);
  assert.deepEqual(rotateWeeklyRecipients(users, periodFor(9)), [...first.slice(1), first[0]]);
  assert.equal(new Set([2, 9, 16, 23].map((day) => rotateWeeklyRecipients(users, periodFor(day))[0])).size, users.length);
  assert.deepEqual(rotateWeeklyRecipients([], periodFor(2)), []);
});

test("title normalization collapses formatting-only duplicates", () => {
  const problems = normalizeWeeklyProblemsForPersistence([
    { problem_title: "Fitness Coaches", problem_summary: "A", affected_niches: "N", suggested_solutions: "S", pain_score: 8, revenue_score: 7, urgency_score: 6, trend_score: 5, monetization_angle: "M", source_evidence: "E", buying_signal_score: 1, frequency_score: 1, opportunity_score: 1, problem_cluster: "c", source_quality_score: 1 },
    { problem_title: "fitness   coaches ", problem_summary: "B", affected_niches: "N", suggested_solutions: "S", pain_score: 9, revenue_score: 7, urgency_score: 6, trend_score: 5, monetization_angle: "M", source_evidence: "E", buying_signal_score: 1, frequency_score: 1, opportunity_score: 1, problem_cluster: "c", source_quality_score: 1 },
  ]);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].problem_title, "Fitness Coaches");
});

function fakeRepository(claimStatus: "claimed" | "completed" | "processing" | "reclaimed") {
  const calls: string[] = [];
  const repo: AuthoritativeWeeklyGenerationRepository = {
    async claimRun() { calls.push("claim"); return { status: claimStatus, run: { id: "run-1", total_sources_analyzed: 2 } }; },
    async getProblemsForRun() { calls.push("getProblems"); return [{ id: "problem-1" }]; },
    async completeRun() { calls.push("complete"); return { id: "run-1", status: "completed", total_sources_analyzed: 1 }; },
    async replaceProblems() { calls.push("replaceProblems"); return [{ id: "new-problem" }]; },
    async markRunFailed() { calls.push("markFailed"); },
  };
  return { repo, calls };
}

test("duplicate concurrent request receiving processing does not invoke aggregation or model", async () => {
  const { repo, calls } = fakeRepository("processing");
  let modelCalls = 0;
  const result = await runAuthoritativeWeeklyGenerationForUser({
    userId: "user-1",
    period: { period_start: "2026-07-13T00:00:00.000Z", period_end: "2026-07-20T00:00:00.000Z", timezone: "UTC", boundary: "[start,end)" },
    dependencies: {
      repository: repo,
      aggregate: async () => { throw new Error("aggregate should not run"); },
      analyze: async () => { modelCalls += 1; return { summary: "bad", problems: [] }; },
    },
  });
  assert.equal(result.status, "processing");
  assert.equal(modelCalls, 0);
  assert.deepEqual(calls, ["claim"]);
});

test("completed duplicate request returns existing report without model generation", async () => {
  const { repo, calls } = fakeRepository("completed");
  const result = await runAuthoritativeWeeklyGenerationForUser({
    userId: "user-1",
    period: { period_start: "2026-07-13T00:00:00.000Z", period_end: "2026-07-20T00:00:00.000Z", timezone: "UTC", boundary: "[start,end)" },
    dependencies: { repository: repo, aggregate: async () => { throw new Error("no"); }, analyze: async () => ({ summary: "bad", problems: [] }) },
  });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.problems, [{ id: "problem-1" }]);
  assert.deepEqual(calls, ["claim", "getProblems"]);
});

test("claimed generation replaces children exactly once", async () => {
  const { repo, calls } = fakeRepository("claimed");
  const result = await runAuthoritativeWeeklyGenerationForUser({
    userId: "user-1",
    period: { period_start: "2026-07-13T00:00:00.000Z", period_end: "2026-07-20T00:00:00.000Z", timezone: "UTC", boundary: "[start,end)" },
    dependencies: {
      repository: repo,
      aggregate: async () => ({ items: [{ kind: "scan", source: "completed_scans", id: "scan-1", ownerId: "user-1", title: "Scan", summary: "Evidence", occurredAt: "2026-07-14T00:00:00.000Z" }], bySource: {} }),
      analyze: async () => ({ summary: "ok", problems: [{ problem_title: "Problem", source_evidence: "scan", evidence_references: ["scan-1"] }] }),
    },
  });
  assert.equal(result.status, "claimed");
  assert.deepEqual(calls, ["claim", "replaceProblems", "complete"]);
});

test("migration cleans historical duplicates before unique title-key constraint", () => {
  const migration = read("supabase/migrations/20260721000000_consolidate_weekly_intelligence_pipeline.sql");
  assert.match(migration, /update public\.weekly_detected_problems/);
  assert.match(migration, /delete from public\.weekly_detected_problems duplicate/);
  assert.match(migration, /weekly_detected_problems_run_title_key_unique/);
  assert.match(migration, /claim_weekly_intelligence_run/);
});

test("published reports cannot be claimed, replaced or failed by runtime roles", () => {
  const migration = read("supabase/migrations/20261128170349_beta05_central_weekly_editorial.sql");
  assert.match(migration, /WHERE e.state = 'retryable' AND e.attempt < execution_limit/);
  assert.match(migration, /e\.state = 'processing' AND e\.lease_until > clock_timestamp/);
  assert.match(migration, /GRANT SELECT ON public.weekly_editorial_editions TO service_role/);
  assert.doesNotMatch(migration, /GRANT (?:UPDATE|DELETE|INSERT) ON public.weekly_editorial_editions/);
});

test("weekly scheduler returns and logs only bounded operational fields", () => {
  const scheduler = read("app/api/cron/route.ts");
  assert.match(scheduler, /console\.info\("Weekly editorial scheduler", \{ phase, period: weeklyCalendar\(now\)\.period, preparation, publication \}\)/);
  assert.match(scheduler, /weekly_storage_unavailable/);
  assert.doesNotMatch(scheduler, /error\.message|console\..*secret|authorization: authHeader/);
});

test("Vercel prepares, publishes and reconciles in separate Monday invocations", () => {
  const vercel = JSON.parse(read("vercel.json"));
  assert.deepEqual(vercel.crons, [
    { path: "/api/cron?phase=prepare", schedule: "0 7 * * 1" },
    { path: "/api/cron?phase=publish", schedule: "0 9 * * 1" },
    { path: "/api/cron?phase=reconcile", schedule: "0 10 * * 1" },
  ]);
});

test("weekly generation replaces validated children before completing the run", () => {
  const service = read("lib/weekly-intelligence-service.ts");
  assert.ok(service.indexOf("repository.replaceProblems") < service.indexOf("repository.completeRun"));
});


test("weekly claim repair preflights duplicates and keeps RPC service-role only", () => {
  const migration = read("supabase/migrations/20260805000000_repair_weekly_run_claim_contract.sql");
  assert.match(migration, /contains duplicate user-period rows/);
  assert.match(migration, /security definer/);
  assert.match(migration, /set search_path = public/);
  assert.match(migration, /revoke all on function public\.claim_weekly_intelligence_run/);
  assert.match(migration, /revoke execute on function public\.claim_weekly_intelligence_run[^;]+from anon/);
  assert.match(migration, /revoke execute on function public\.claim_weekly_intelligence_run[^;]+from authenticated/);
  assert.match(migration, /grant execute on function public\.claim_weekly_intelligence_run[^;]+to service_role/);
});

test("legacy founder claim and paid dispatch are denied at the database", () => {
  const migration = read("supabase/migrations/20261128170349_beta05_central_weekly_editorial.sql");
  assert.match(migration, /REVOKE ALL ON FUNCTION public.claim_weekly_intelligence_run[^;]+FROM PUBLIC, anon, authenticated, service_role/);
  assert.equal([...migration.matchAll(/IF p_workflow = 'weekly' THEN RETURN false/g)].length, 2);
  assert.match(migration, /WHERE singleton FOR UPDATE/);
});
