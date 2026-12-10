import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { chromium, devices, expect } from "@playwright/test";

const fixture = realpathSync(process.argv[2]);
assert.notEqual(fixture, realpathSync(process.cwd()));
for (const file of [".env", ".env.local", ".env.production", ".env.production.local"])
  assert.ok(!existsSync(file), "Run from a disposable source copy without any application environment files");
const project = "beta05-fresh";
const api = "http://127.0.0.1:57521";
const app = "http://127.0.0.1:3150";
const db = `supabase_db_${project}`;
const cli = (dir, ...args) => execFileSync("node_modules/.bin/supabase", ["--workdir", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const status = JSON.parse(cli(fixture, "status", "--output-format", "json"));
assert.ok(!status.linked_project && !existsSync(join(fixture, "supabase/.temp/project-ref")));
assert.equal(status.API_URL, api);
assert.equal(new URL(status.DB_URL).host, "127.0.0.1:57522");
for (const [container, port] of [[db, "5432/tcp"], [`supabase_kong_${project}`, "8000/tcp"]]) {
  const [record] = JSON.parse(execFileSync("docker", ["inspect", container], { encoding: "utf8" }));
  assert.equal(record.Config.Labels["com.supabase.cli.project"], project);
  assert.ok(record.State.Running);
  assert.ok(record.NetworkSettings.Ports[port].some((binding) => binding.HostPort === (container === db ? "57522" : "57521")));
}
const sql = (input) => execFileSync("docker", ["exec", "-i", db, "psql", "-XqAt", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], { input, encoding: "utf8" }).trim();
assert.equal(sql("SELECT count(*) || ':' || max(version) FROM supabase_migrations.schema_migrations"), "62:20261210151130");
assert.equal(sql("SELECT count(*) FROM public.weekly_editorial_editions"), "0");
const stamp = join(fixture, "clock");
const mode = join(fixture, "mode");
const provider = join(fixture, "provider.log");
const egress = join(fixture, "egress.log");
const clock = (value) => writeFileSync(stamp, value);
const fixtureMode = (value) => writeFileSync(mode, value);
clock("2026-11-30T06:30:00Z");
fixtureMode("supported");
writeFileSync(provider, "");
writeFileSync(egress, "");
const providerCalls = () => readFileSync(provider, "utf8").trim().split("\n").filter(Boolean);
const env = {
  PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: "1",
  NEXT_PUBLIC_SITE_URL: app, NEXT_PUBLIC_SUPABASE_URL: api,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY ?? status.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
  CRON_SECRET: randomUUID(), WEEKLY_PUBLIC_SOURCE_HOSTS: "example.com,example.org,example.net",
  SERPAPI_API_KEY: "beta05-disposable-search", OPENROUTER_API_KEY: "beta05-disposable-model",
  WEEKLY_SCHEDULED_GENERATION_ENABLED: "true", WEEKLY_PUBLICATION_ENABLED: "true", SCAN_SERVER_WORKFLOW_ENABLED: "true",
  VALIDATION_PRIVATE_MODE: "INTERVIEWS_AND_SURVEYS", BETA05_CLOCK: stamp, BETA05_MODE: mode,
  BETA05_EGRESS: egress, BETA_ACCEPTANCE_PROVIDER_LOG: provider,
};
const next = ["--import", "./tests/support/beta05-weekly-egress.mjs", "./node_modules/next/dist/bin/next"];
if (!process.argv.includes("--no-build")) {
  const build = spawnSync(process.execPath, [...next, "build"], { env, timeout: 300_000, stdio: "inherit" });
  assert.equal(build.status, 0);
}
const client = (key) => createClient(api, key, { auth: { persistSession: false, autoRefreshToken: false } });
const service = client(env.SUPABASE_SERVICE_ROLE_KEY);
const anonymous = client(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
async function founder() {
  const email = `beta05-${randomUUID()}@example.test`;
  const password = randomUUID();
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { owner_administrator: true } });
  assert.ifError(created.error);
  const browser = client(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const session = await browser.auth.signInWithPassword({ email, password });
  assert.ifError(session.error);
  return { email, password, browser, id: created.data.user.id, token: session.data.session.access_token };
}

const baselineSurvey = readFileSync("tests/support/beta04-validation-upgrade.sql", "utf8")
  .replace(") <> 56", ") <> 62").replace("20261127180000", "20261210151130")
  .replace("Synthetic manual review.", "SYNTHETIC_PRIVATE_SURVEY");
sql(baselineSurvey);

const completeInterviewFixture = readFileSync("tests/sql/validation-b31.sql", "utf8")
  .split("-- B31_FIXTURE_SETUP_END");
assert.equal(completeInterviewFixture.length, 2);
const interviewFixture = completeInterviewFixture[0]
  .replaceAll("public.b31_test_promote", "pg_temp.beta05_fixture_promote")
  .replaceAll("Approved statement ", "SYNTHETIC_PRIVATE_QUALIFIED ")
  .replace("PRIVATE RAW ", "SYNTHETIC_PRIVATE_INTERVIEW_OBSERVATION ");
sql(`BEGIN;
${interviewFixture}
UPDATE public.validation_interview_sessions SET notes='SYNTHETIC_PRIVATE_INTERVIEW_NOTE'
  WHERE id='a0000000-0000-0000-0000-000000000005';
DO $$ BEGIN
  PERFORM pg_temp.beta05_fixture_promote(5, 'supporting', repeat('5',64));
  IF NOT EXISTS (SELECT 1 FROM public.validation_qualified_evidence_snapshots
    WHERE source_evidence LIKE 'SYNTHETIC_PRIVATE_QUALIFIED%')
  THEN RAISE EXCEPTION 'Synthetic qualified marker missing'; END IF;
END $$;
COMMIT;`);

const [a, b, owner, unverified, suspended, banned, held, noEntitlement] = await Promise.all(Array.from({ length: 8 }, founder));
sql(`UPDATE public.application_beta_release SET open_free_beta=true WHERE singleton;
INSERT INTO public.application_user_access(user_id,access_role,owner_administrator,account_suspended,deletion_requested_at) VALUES
 ('${owner.id}','beta_member',true,false,null), ('${suspended.id}','beta_member',false,true,null), ('${held.id}','beta_member',false,false,now());
UPDATE auth.users SET email_confirmed_at=NULL WHERE id='${unverified.id}';
UPDATE public.user_profiles SET weekly_intelligence_enabled=false WHERE user_id='${noEntitlement.id}';

UPDATE public.user_profiles SET updated_at=now() WHERE user_id='${a.id}';
INSERT INTO public.founder_profiles(user_id, technical_skills) VALUES ('${a.id}', 'SYNTHETIC_PRIVATE_PROFILE');
INSERT INTO public.scan(id,user_id,status,evidence) VALUES ('f5000000-0000-4000-8000-000000000011','${a.id}','completed','SYNTHETIC_PRIVATE_SCAN');
INSERT INTO public.opportunities(id,user_id,scan_id,title,score)
 VALUES ('f5000000-0000-4000-8000-000000000012','${a.id}','f5000000-0000-4000-8000-000000000011','SYNTHETIC_PRIVATE_SAVED',1);
INSERT INTO public.saved_ideas(user_id,opportunity_id) VALUES ('${a.id}','f5000000-0000-4000-8000-000000000012');
INSERT INTO public.opportunity_discoveries(user_id,status,summary) VALUES ('${a.id}','completed','SYNTHETIC_PRIVATE_DISCOVERY');
INSERT INTO public.weekly_intelligence_runs(user_id,status,period_start,period_end,timezone,summary)
 VALUES ('${a.id}','completed','2026-11-23T07:00Z','2026-11-30T07:00Z','America/Bahia','SYNTHETIC_PRIVATE_WEEKLY');
INSERT INTO public.validation_subjects(owner_id,creation_origin,label,context_snapshot)
 VALUES ('${a.id}','user_entered','SYNTHETIC_PRIVATE_VALIDATION','{}');`);
assert.ifError((await service.auth.admin.updateUserById(banned.id, { ban_duration: "1h" })).error);

function allowance(total = 100, weeklySearch = 100, weeklyModel = 100, enabled = true) {
  sql(`UPDATE public.application_spending_policy SET enabled=${enabled},total_requests=${total},serpapi_requests=100,search_requests=100,
    openrouter_requests=100,user_ai_requests=20,user_search_requests=20,max_concurrent=20,weekly_max_executions=2,
    weekly_serpapi_requests=${weeklySearch},weekly_openrouter_requests=${weeklyModel};`);
}
const withAuth = (person) => ({ Authorization: `Bearer ${person.token}` });
const request = (path, init) => fetch(app + path, { ...init, redirect: "manual" });
const callCron = (phase, headers = { Authorization: `Bearer ${env.CRON_SECRET}` }) =>
  request(`/api/cron?phase=${phase}`, { headers });
async function runClock(date, kind, expected) {
  clock(date + "T07:05:00Z");
  fixtureMode(kind);
  const result = await callCron("prepare");
  assert.equal((await result.json()).preparation, expected, kind);
}
const ledger = () => sql("SELECT count(*) FROM public.application_provider_reservations");
const state = (period) => sql(`SELECT state || ':' || attempt FROM public.weekly_editorial_editions WHERE period='${period}'`);
let browsers;
let server;
let exited;
async function stopServer() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return exited;
  server.kill();
  await Promise.race([exited, delay(3000)]);
  if (server.exitCode === null && server.signalCode === null) server.kill("SIGKILL");
  await exited;
}
async function startServer(overrides = {}) {
  server = spawn(process.execPath, [...next, "start", "--hostname", "127.0.0.1", "--port", "3150"], {
    env: { ...env, ...overrides }, stdio: "inherit",
  });
  exited = once(server, "exit");
  for (let retry = 0; retry < 60; retry++) {
    if (await request("/").then((response) => response.ok, () => false)) break;
    assert.equal(server.exitCode, null);
    assert.ok(retry < 59, "Application startup timed out");
    await delay(500);
  }
 }
try {
  await startServer();
  const projection = async (person, query = "") => {
    const response = await request("/api/weekly-intelligence" + query, { headers: withAuth(person) });
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await request("/api/weekly-intelligence")).status, 401);
  assert.deepEqual((await projection(a)).editions, []);
  assert.deepEqual(await providerCalls(), []);
  const browserEgress = [];
  browsers = await chromium.launch({ executablePath: process.env.BETA_ACCEPTANCE_CHROMIUM });
  async function browserPage(person, mobile = false) {
    const context = await browsers.newContext({ ...(mobile ? devices["Pixel 5"] : {}), serviceWorkers: "block" });
    await context.route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      if ([app, api].includes(origin)) return route.continue();
      browserEgress.push(origin);
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(app + "/login");
    try {
      await page.getByPlaceholder("Email address").fill(person.email);
      await page.getByPlaceholder("Password", { exact: true }).fill(person.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(app + "/dashboard");
    } catch {
      await context.close().catch(() => {});
      throw new Error("The disposable Weekly reader could not sign in.");
    }
    await page.goto(app + "/weekly");
    return page;
  }
  const desktop = await browserPage(a);
  await desktop.getByText("No Weekly editions have been published yet.", { exact: true }).waitFor();
  for (const person of [unverified, suspended, banned, held]) {
    assert.ok([401, 403].includes((await request("/api/weekly-intelligence", { headers: withAuth(person) })).status));
    const archive = await person.browser.rpc("weekly_editorial_archive");
    assert.ok(archive.error || archive.data?.length === 0);
    const direct = await person.browser.rpc("weekly_editorial_read");
    assert.ok(direct.error || direct.data?.length === 0);
  }
  assert.equal((await anonymous.rpc("weekly_editorial_read")).error?.code, "42501");
  assert.equal((await anonymous.rpc("weekly_editorial_archive")).error?.code, "42501");
  assert.equal((await a.browser.rpc("weekly_editorial_reader_eligible")).error?.code, "42501");
  assert.equal((await request("/api/weekly-intelligence?view=archive&before=2026-12-37", { headers: withAuth(a) })).status, 400);
  assert.equal((await a.browser.from("weekly_editorial_editions").select("*")).error?.code, "42501");
  assert.equal((await owner.browser.from("weekly_editorial_editions").insert({})).error?.code, "42501");
  assert.equal((await a.browser.rpc("weekly_editorial_dispatch", { p_edition: randomUUID(), p_attempt: 1, p_provider: "serpapi", p_slot: 1 })).error?.code, "42501");
  assert.equal((await service.rpc("claim_weekly_intelligence_run", { p_user_id: a.id, p_period_start: "2026-11-30T07:00Z", p_period_end: "2026-12-07T07:00Z", p_timezone: "America/Bahia", p_stale_before: "2026-11-30T07:00Z" })).error?.code, "42501");
  for (const path of ["/api/weekly-intelligence", "/api/generate-weekly-report"]) {
    const response = await request(path, { method: "POST", headers: withAuth(owner), body: JSON.stringify({ userId: owner.id, admin: true }) });
    assert.equal(response.status, path.endsWith("generate-weekly-report") ? 410 : 405);
  }
  for (const person of [a, owner]) assert.equal((await callCron("prepare", withAuth(person))).status, 401);
  assert.equal((await callCron("prepare&founderId=" + a.id)).status, 400);
  assert.equal((await request("/api/cron?phase=prepare", { method: "HEAD", headers: { Authorization: `Bearer ${env.CRON_SECRET}` } })).status, 405);
  assert.equal(ledger(), "0");
  allowance();

  clock("2026-11-30T07:00:00Z");
  const concurrent = await Promise.all(Array.from({ length: 5 }, () => callCron("prepare")));
  assert.ok(concurrent.every((response) => response.status === 200));
  assert.deepEqual((await Promise.all(concurrent.map((response) => response.json()))).map((result) => result.preparation).sort(),
    ["claim_unavailable", "claim_unavailable", "claim_unavailable", "claim_unavailable", "ready"]);
  assert.equal(state("2026-11-30"), "ready:1");
  assert.equal(ledger(), "3");
  const editionId = sql("SELECT id FROM public.weekly_editorial_editions WHERE period='2026-11-30'");
  const reference = `${editionId}:invoice-reconciliation`;
  assert.equal((await request(`/api/weekly-intelligence?editionId=${editionId}`, { headers: withAuth(a) })).status, 404);
  assert.equal((await request(`/api/scan/workflow?weeklyOpportunity=${reference}`, { headers: withAuth(a) })).status, 404);
  clock("2026-11-30T08:59:59Z");
  assert.notEqual((await (await callCron("publish")).json()).publication, "published");
  clock("2026-11-30T09:00:00Z");
  assert.equal((await (await callCron("publish")).json()).publication, "no_ready_edition");
  assert.equal(state("2026-11-30"), "ready:1");
  sql(`INSERT INTO public.operational_events (workflow,event_type,status,user_id,request_id,safe_metadata)
    SELECT 'weekly_intelligence','editorial_approved','completed','${owner.id}',id::text,
      jsonb_build_object('attempt', attempt, 'contentSha256', encode(sha256(convert_to(content::text, 'UTF8')), 'hex'))
    FROM public.weekly_editorial_editions WHERE id='${editionId}'`);
  const deliveries = await Promise.all([callCron("publish"), callCron("publish")]);
  assert.deepEqual((await Promise.all(deliveries.map((response) => response.json()))).map((result) => result.publication).sort(), ["no_ready_edition", "published"]);
  assert.equal(state("2026-11-30"), "published:1");
  const expected = await projection(a);
  const edition = expected.editions[0];
  assert.equal(edition.id, editionId);
  assert.deepEqual(edition.content.generation, { requestedModel: "openai/gpt-4.1-mini", promptVersion: "weekly-editorial@1" });
  assert.equal(edition.published_at, "2026-11-30T09:00:00+00:00");
  assert.deepEqual(await projection(b), expected);
  assert.deepEqual(await projection(owner), expected);
  assert.deepEqual((await projection(noEntitlement)).editions, []);
  assert.doesNotMatch(JSON.stringify(expected), /SYNTHETIC_PRIVATE_|lease_until|spending_execution_attempts/);
  for (const person of [unverified, suspended, banned, held, noEntitlement]) {
    const archive = await person.browser.rpc("weekly_editorial_archive");
    assert.ok(archive.error || archive.data?.length === 0);
    const direct = await person.browser.rpc("weekly_editorial_read");
    assert.ok(direct.error || direct.data?.length === 0);
  }
  assert.equal((await b.browser.from("saved_ideas").select("id")).data?.length, 0);
  assert.equal((await a.browser.from("saved_ideas").select("id")).data?.length, 1);
  assert.equal((await b.browser.from("weekly_intelligence_runs").select("summary")).data?.length, 0);
  assert.equal((await a.browser.from("weekly_intelligence_runs").select("summary")).data?.[0].summary, "SYNTHETIC_PRIVATE_WEEKLY");

  await desktop.reload();
  await desktop.getByRole("heading", { name: "Executive Market Brief" }).waitFor();
  const mobile = await browserPage(b, true);
  const adminPage = await browserPage(owner);
  for (const page of [desktop, mobile, adminPage]) {
    await page.getByText(edition.content.brief[0].interpretation, { exact: false }).waitFor();
    assert.equal(await page.getByRole("button", { name: /generate|refresh intelligence/i }).count(), 0);
  }
  assert.ok(await mobile.locator("body").evaluate((element) => element.scrollWidth <= window.innerWidth + 1));
  assert.equal(ledger(), "3");
  assert.deepEqual(providerCalls(), ["weekly-search", "weekly-search", "weekly-model"]);

  // Navigation is read-only. Explicit execution enters the normal Scan budget and evidence boundary.
  const opportunity = edition.content.opportunities.find(({ key }) => key === "invoice-reconciliation");
  const scanPosts = [];
  desktop.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/scan/workflow" && request.method() === "POST") scanPosts.push(request);
  });
  await desktop.getByRole("link", { name: "Open in Scan" }).click();
  await desktop.getByText("Deep Scan for Invoice reconciliation").waitFor();
  const market = desktop.getByRole("textbox", { name: "Market / Niche" });
  const audience = desktop.getByRole("textbox", { name: "Target audience" });
  await expect(market).toHaveValue("Invoice reconciliation");
  await expect(audience).toHaveValue(opportunity.segment);
  await expect(desktop.getByText(opportunity.problem, { exact: false })).toBeVisible();
  await expect(desktop.getByText(opportunity.next.action, { exact: false })).toBeVisible();
  await expect(desktop.getByPlaceholder(/Paste Reddit posts/)).toHaveValue("");
  await market.fill("Founder-edited market");
  await audience.clear();
  await expect(market).toHaveValue("Founder-edited market");
  await expect(audience).toHaveValue("");
  await desktop.goto(app + "/scan");
  await expect(market).toHaveValue("");
  await expect(audience).toHaveValue("");
  assert.deepEqual(scanPosts, []);
  assert.equal(ledger(), "3");
  const forged = `${editionId}:access-review-evidence`;
  assert.equal((await request(`/api/scan/workflow?weeklyOpportunity=${forged}`, { headers: withAuth(a) })).status, 404);
  const scan = await request("/api/scan/workflow", {
    method: "POST", headers: { ...withAuth(a), "Content-Type": "application/json" },
    body: JSON.stringify({ weeklyOpportunity: reference, intent: {} }),
  });
  assert.equal(scan.status, 200, await scan.clone().text());
  const scanId = (await scan.json()).scanId;
  assert.match(sql(`SELECT research_provenance FROM public.evidence_analysis WHERE scan_id='${scanId}'`), /weeklySources/);
  assert.equal(ledger(), "5");
  await desktop.goto(app + "/weekly");
  await desktop.getByRole("link", { name: "Plan a private validation study" }).click();
  await desktop.locator('input[placeholder="e.g. Automated reconciliation for boutique agencies"]').waitFor();
  await desktop.getByRole("button", { name: "Create validation" }).waitFor();
  const validation = await request("/api/validation/subjects", {
    method: "POST", headers: { ...withAuth(a), "Content-Type": "application/json" },
    body: JSON.stringify({ creationOrigin: "weekly", label: "Private hypothesis study", contextSnapshot: {},
      provenance: { sourceType: "weekly", sourceRowId: reference, contextSnapshot: { description: "UNTRUSTED_DRAFT_CONTEXT" } } }),
  });
  assert.ok(validation.ok, await validation.clone().text());
  const { data: subject } = await validation.json();
  assert.equal((await request(`/api/validation/subjects/${subject.id}`, { headers: withAuth(b) })).status, 404);
  const contextSnapshot = sql(`SELECT context_snapshot FROM public.validation_subject_links WHERE subject_id='${subject.id}'`);
  assert.match(contextSnapshot, /Editorial hypothesis/);
  assert.doesNotMatch(contextSnapshot, /UNTRUSTED_DRAFT_CONTEXT/);
  assert.equal(sql(`SELECT count(*) FROM public.validation_evidence_observations WHERE subject_id='${subject.id}'`), "0");
  assert.deepEqual(await projection(a), expected);

  await runClock("2026-12-07", "contradictory", "ready");
  clock("2026-12-07T09:15:00Z");
  const delayed = await projection(a);
  assert.equal(delayed.status, "delayed");
  assert.equal(delayed.editions[0].id, edition.id);
  await mobile.reload();
  await mobile.getByText(/edition for December 7, 2026 is delayed/).waitFor();
  await stopServer();
  await startServer({ WEEKLY_SCHEDULED_GENERATION_ENABLED: "false", WEEKLY_PUBLICATION_ENABLED: "false" });
  assert.equal((await (await callCron("reconcile")).json()).code, "weekly_schedule_disabled_or_outside_window");
  assert.equal(state("2026-12-07"), "ready:1");
  await stopServer();
  await startServer({ WEEKLY_SCHEDULED_GENERATION_ENABLED: "false" });
  assert.equal((await (await callCron("reconcile")).json()).publication, "published");
  await stopServer();
  await startServer();
  await mobile.reload();
  await mobile.getByText("Counterevidence", { exact: true }).waitFor();
  await mobile.getByRole("link", { name: "Edition archive" }).click();
  await mobile.getByRole("link", { name: "Edition for November 30, 2026" }).click();
  await mobile.getByRole("heading", { name: "Edition for November 30, 2026" }).waitFor();
  await runClock("2026-12-14", "insufficient", "ready");
  clock("2026-12-14T09:01:00Z");
  assert.equal((await (await callCron("publish")).json()).publication, "published");
  assert.deepEqual((await projection(a)).editions[0].content.opportunities, []);

  await runClock("2026-12-21", "fabricated", "quality");
  assert.equal(state("2026-12-21"), "withheld:1");
  assert.deepEqual(providerCalls().slice(-4), ["weekly-search", "weekly-search", "weekly-model", "weekly-model"]);
  await runClock("2026-12-21", "supported", "claim_unavailable");
  await runClock("2026-12-28", "search-timeout", "research");
  assert.equal(state("2026-12-28"), "withheld:1");
  await runClock("2027-01-04", "model-failure", "model");
  await runClock("2027-01-11", "model-timeout", "model");
  await runClock("2027-01-18", "search-failure", "research");
  assert.equal(sql("SELECT count(*) FROM public.application_provider_reservations WHERE workflow='weekly' AND finished_at IS NULL"), "4");

  const beforeBudget = ledger();
  allowance(100, 0);
  await runClock("2027-01-25", "supported", "budget");
  assert.equal(state("2027-01-25"), "retryable:1");
  allowance(0);
  await runClock("2027-01-25", "supported", "budget");
  assert.equal(state("2027-01-25"), "withheld:2");
  assert.equal(ledger(), beforeBudget);
  allowance(100, 100, 100, false);
  await runClock("2027-02-01", "supported", "claim_unavailable");
  assert.equal(ledger(), beforeBudget);
  assert.equal((await projection(a)).editions.length, 1);
  const firstArchive = await projection(a, "?view=archive");
  assert.equal(firstArchive.entries.length, 3);
  assert.equal(firstArchive.nextBefore, null);
  assert.ok(firstArchive.entries.every((entry) => !("content" in entry) && !("state" in entry)));
  assert.deepEqual(await projection(b, "?view=archive"), firstArchive);
  assert.deepEqual(await projection(owner, "?view=archive"), firstArchive);

  const callsBeforeBrowsing = providerCalls();
  const claimsBeforeBrowsing = sql("SELECT count(*) FROM public.weekly_editorial_editions");
  sql(`INSERT INTO public.weekly_editorial_editions(period,state,attempt,created_at,published_at,content)
    SELECT period::date,'published',1,period + interval '7 hours',period + interval '9 hours',
      (SELECT content FROM public.weekly_editorial_editions WHERE id='${editionId}') || '{"synthetic":true}'::jsonb
    FROM generate_series(TIMESTAMPTZ '2025-01-06 00:00Z', TIMESTAMPTZ '2025-04-14 00:00Z', INTERVAL '7 days') period;`);
  const pageOne = await projection(a, "?view=archive");
  assert.equal(pageOne.entries.length, 12);
  const pageTwo = await projection(a, `?view=archive&before=${pageOne.nextBefore}`);
  assert.equal(pageTwo.entries.length, 6);
  assert.equal(pageTwo.nextBefore, null);
  assert.equal(new Set([...pageOne.entries, ...pageTwo.entries].map(({ id }) => id)).size, 18);
  const historic = pageTwo.entries.at(-1);
  await mobile.getByRole("link", { name: "Edition archive" }).click();
  const older = mobile.getByRole("link", { name: "Older editions" });
  await older.focus();
  assert.equal(await older.evaluate((element) => element === document.activeElement), true);
  await mobile.keyboard.press("Enter");
  await mobile.getByRole("link", { name: "Edition for January 6, 2025" }).click();
  await mobile.getByText("Synthetic local acceptance edition", { exact: true }).waitFor();
  await mobile.reload();
  await mobile.getByRole("heading", { name: "Edition for January 6, 2025" }).waitFor();
  assert.match(mobile.url(), new RegExp(historic.id));
  const syntheticReference = `${historic.id}:invoice-reconciliation`;
  const syntheticContext = await request(`/api/scan/workflow?weeklyOpportunity=${syntheticReference}`, { headers: withAuth(a) });
  assert.equal(syntheticContext.status, 200);
  assert.equal((await syntheticContext.json()).synthetic, true);
  await mobile.getByRole("link", { name: "Open in Scan" }).click();
  await expect(mobile.getByRole("textbox", { name: "Target audience" })).toHaveValue(opportunity.segment);
  await expect(mobile.getByText("Scan execution is disabled for this synthetic edition.")).toBeVisible();
  const syntheticScan = await request("/api/scan/workflow", {
    method: "POST", headers: { ...withAuth(a), "Content-Type": "application/json" },
    body: JSON.stringify({ weeklyOpportunity: syntheticReference, intent: {} }),
  });
  assert.equal(syntheticScan.status, 422);
  assert.equal((await syntheticScan.json()).error.code, "scan_synthetic_weekly");
  await mobile.goto(app + "/weekly?editionId=" + randomUUID());
  await mobile.getByRole("alert").filter({ hasText: "This Weekly edition is unavailable." }).waitFor();
  assert.equal((await projection(a)).editions.length, 1);
  assert.equal(Number(sql("SELECT count(*) FROM public.weekly_editorial_editions")), Number(claimsBeforeBrowsing) + 15);
  assert.equal(ledger(), beforeBudget);
  assert.deepEqual(providerCalls(), callsBeforeBrowsing);
  assert.match(sql("SELECT count(*) FROM public.validation_qualified_evidence_snapshots"), /^1$/);
  assert.doesNotMatch(JSON.stringify(await projection(a)), /SYNTHETIC_PRIVATE_/);
  assert.doesNotMatch(JSON.stringify(await (await callCron("status")).json()), /SYNTHETIC_PRIVATE_|content|prompt/);
  assert.equal(readFileSync(egress, "utf8"), "");
  assert.deepEqual(browserEgress, []);
  console.log("BETA-05 acceptance passed (two Free founders, owner, desktop/mobile, HTTP, Auth, PostgREST, retained history, handoffs and bounded fixture dispatch).");
} finally {
  await browsers?.close();
  await stopServer();
  allowance(0, 0, 0, false);
}
