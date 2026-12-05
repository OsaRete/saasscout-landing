import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { contraryExcerpt, reportingExcerpt } from "../tests/support/discovery-quality-fixture";

const app = "http://127.0.0.1:3100";
const backend = process.env.BETA03_DISPOSABLE_BROWSER === "1" ? "http://127.0.0.1:56921" : "http://127.0.0.1:56321";
const discoveryEndpoint = `${app}/api/discover-opportunities`;
const workflowEndpoint = `${app}/api/scan/workflow`;
const options = { auth: { persistSession: false, autoRefreshToken: false } };

test.use({ launchOptions: { executablePath: process.env.BETA_ACCEPTANCE_CHROMIUM }, serviceWorkers: "block" });

test("Discovery cites original excerpts, reopens owner history and hands off with a private context boundary", async ({ page }) => {
  test.skip(process.env.BETA_ACCEPTANCE_BROWSER !== "1", "Run via the owned disposable fixture launcher");
  test.setTimeout(90_000);
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe(backend);
  const admin = createClient(backend, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  const providerLog = () => readFileSync(process.env.BETA_ACCEPTANCE_PROVIDER_LOG!, "utf8").trim().split("\n").filter(Boolean);
  const before = providerLog().length;
  const external: string[] = [];
  await page.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    if (origin === app || origin === backend) return route.continue();
    external.push(origin);
    return route.abort();
  });

  async function founder() {
    const email = `discovery-${randomUUID()}@example.test`;
    const password = randomUUID();
    const result = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    expect(result.error).toBeNull();
    const browser = createClient(backend, key, options);
    const { data, error } = await browser.auth.signInWithPassword({ email, password });
    expect(error).toBeNull();
    return { email, password, browser, id: result.data.user!.id, token: data.session!.access_token };
  }

  const owner = await founder();
  const other = await founder();
  const profile = await admin.from("user_profiles").select("plan").in("user_id", [owner.id, other.id]);
  expect(profile.data).toEqual([{ plan: "free" }, { plan: "free" }]);
  await page.goto(`${app}/login`);
  await page.getByPlaceholder("Email address").fill(owner.email);
  await page.getByPlaceholder("Password", { exact: true }).fill(owner.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "SaaSScout Intelligence Control Center", exact: true })).toBeVisible();
  await page.goto(`${app}/discover`);

  let lostKey: string | undefined;
  let discoveryResult: { discovery: { id: string }; problems: { id: string; problem_title: string; affected_niches: string }[] } | undefined;
  await page.route(discoveryEndpoint, async (route) => {
    lostKey = route.request().headers()["idempotency-key"];
    const response = await route.fetch({ maxRedirects: 0 });
    expect(response.status(), await response.text()).toBe(200);
    discoveryResult = await response.json();
    await route.abort("failed");
  }, { times: 1 });
  const run = page.locator("section").filter({
    has: page.getByRole("heading", { name: /Discover SaaS opportunities/ }),
  }).getByRole("button", { name: "Run Discovery" });
  await run.click();
  await expect(page.getByText("Something went wrong analyzing market signals.")).toBeVisible();
  expect(lostKey).toMatch(/^[a-f0-9-]{36}$/);
  const result = discoveryResult!;
  const [problem] = result.problems;
  expect(problem.problem_title).toBe("Spreadsheet reconciliation for agency reports");
  const stored = await admin.from("discovered_problems").select("user_id,research_provenance").eq("id", problem.id).single();
  expect(stored).toMatchObject({ error: null, data: { user_id: owner.id, research_provenance: {
    version: "discovery@2", citations: [
      { excerpt: reportingExcerpt, relationship: "supports", publishedAt: null },
      { relationship: "supports" },
      { excerpt: contraryExcerpt, relationship: "contradicts" },
    ],
  } } });
  expect(Date.parse(stored.data!.research_provenance.citations[0].collectedAt)).toBeGreaterThan(0);
  async function submit() {
    const response = page.waitForResponse((value) => value.url() === discoveryEndpoint);
    await run.click();
    return response;
  }
  const replay = await submit();
  expect(replay.request().headers()["idempotency-key"]).toBe(lostKey);
  expect(replay.status()).toBe(409);
  const repeated = await submit();
  expect(await repeated.json()).toMatchObject({ outcome: "no_new_opportunities", problems: [] });
  await expect(page.getByText("Discovery found signals already covered in your history.")).toBeVisible();

  expect((await submit()).status()).toBe(500);
  expect((await submit()).status()).toBe(429);
  const ledger = await admin.from("application_provider_reservations").select("provider,dispatched_at")
    .eq("user_id", owner.id).eq("workflow", "discovery");
  expect(ledger.error).toBeNull();
  expect(ledger.data?.filter((entry) => entry.provider === "openrouter" && entry.dispatched_at)).toHaveLength(4);
  expect(ledger.data?.filter((entry) => entry.provider === "serpapi" && entry.dispatched_at)).toHaveLength(12);

  await page.reload();
  await expect(page.getByText(problem.problem_title, { exact: true })).toBeVisible();
  await expect(page.getByText("2 distinct supporting source groups.", { exact: false })).toBeVisible();
  await expect(page.getByText(contraryExcerpt, { exact: false })).toBeVisible();
  await expect(page.getByText("Business model hypothesis", { exact: true })).toBeVisible();

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const contextEndpoint = `${workflowEndpoint}?discoveryProblemId=${problem.id}`;
  const preview = await page.request.get(contextEndpoint, { headers: auth(owner.token) });
  expect(preview.status()).toBe(200);
  expect(preview.headers()["cache-control"]).toContain("no-store");
  expect(await preview.json()).toMatchObject({
    title: problem.problem_title,
    discovery: { audience: problem.affected_niches },
    externalSourceCount: 3,
  });
  expect((await page.request.get(contextEndpoint)).status()).toBe(401);
  expect(await other.browser.from("opportunity_discoveries").select("id").eq("id", result.discovery.id))
    .toMatchObject({ error: null, data: [] });
  expect(await other.browser.from("discovered_problems").select("research_provenance").eq("id", problem.id))
    .toMatchObject({ error: null, data: [] });
  for (const endpoint of [contextEndpoint, `${workflowEndpoint}?discoveryProblemId=invalid`, workflowEndpoint]) {
    const unavailable = await page.request.get(endpoint, { headers: auth(other.token) });
    expect(unavailable.status()).toBe(404);
    expect(await unavailable.text()).not.toContain(problem.problem_title);
  }
  expect((await page.request.post(workflowEndpoint, {
    headers: auth(other.token), data: { intent: { market: "Agencies" }, discoveryProblemId: problem.id },
  })).status()).toBe(404);
  expect((await page.request.post(workflowEndpoint, {
    headers: auth(other.token), data: { intent: { market: "Agencies" }, discoverContext: [{ content: reportingExcerpt }] },
  })).status()).toBe(400);
  expect(await admin.from("scan").select("id").eq("user_id", other.id)).toMatchObject({ error: null, data: [] });

  const beforeScanPreview = providerLog().length;
  await page.goto(`${app}/scan?market=Agencies&evidence=${encodeURIComponent(reportingExcerpt)}&problemId=${problem.id}`);
  await expect(page.getByPlaceholder(/Example: Paste Reddit posts/)).toHaveValue("");
  await expect(page.getByRole("button", { name: "Find Opportunities" })).toBeDisabled();

  await page.goto(`${app}/discover`);
  await page.getByRole("button", { name: "Prepare Deep Scan" }).click();
  await expect(page).toHaveURL(`${app}/scan?discoveryProblemId=${problem.id}`);
  await expect(page.getByText(`Deep Scan for ${problem.problem_title}`, { exact: true })).toBeVisible();
  await expect(page.getByLabel("Market / Niche", { exact: true })).toHaveValue(problem.problem_title);
  await expect(page.getByLabel("Target audience", { exact: true })).toHaveValue(problem.affected_niches);
  await expect(page.getByPlaceholder("Global, US, Brazil, LatAm...")).toHaveValue("");
  await expect(page.getByPlaceholder(/Example: Paste Reddit posts/)).toHaveValue("");
  await expect(page.getByRole("link", { name: "Review original Discovery sources" })).toHaveAttribute("href", `/discover?problemId=${problem.id}`);
  expect(providerLog().length).toBe(beforeScanPreview);
  await page.getByLabel("Target audience", { exact: true }).fill("Fixture edited audience");
  const scanResponse = page.waitForResponse((response) => response.url() === workflowEndpoint);
  await page.getByRole("button", { name: "Find Opportunities" }).click();
  const scan = await scanResponse;
  const body = await scan.json();
  expect(scan.status(), JSON.stringify(body)).toBe(200);
  expect(body.workflow.evidenceSummary).toMatchObject({ independentSourceCount: 3, derivedSourceCount: 1 });
  await expect(page).toHaveURL(`${app}/results?scanId=${body.scanId}`);
  expect(await owner.browser.from("scan").select("audience").eq("id", body.scanId).single())
    .toMatchObject({ error: null, data: { audience: "Fixture edited audience" } });
  await expect(page.getByText(contraryExcerpt, { exact: false })).toBeVisible();
  const scanResearch = await admin.from("evidence_analysis").select("research_provenance").eq("scan_id", body.scanId).single();
  expect(scanResearch).toMatchObject({ error: null, data: { research_provenance: {
    discovery: { problemId: problem.id, discoveryId: result.discovery.id },
    evidence: [{ discoveryCitations: [{ excerpt: reportingExcerpt }] }, expect.any(Object), expect.any(Object)],
  } } });
  expect(await other.browser.from("evidence_analysis").select("research_provenance").eq("scan_id", body.scanId))
    .toMatchObject({ error: null, data: [] });

  const faultLogBaseline = providerLog().length;
  for (const [expectedStatus, expectedOutcome] of [[500, undefined], [502, undefined], [200, "insufficient_evidence"]] as const) {
    const requestId = randomUUID();
    const invoke = () => page.request.post(discoveryEndpoint, {
      headers: { ...auth(other.token), "Idempotency-Key": requestId },
    });
    const response = await invoke();
    expect(response.status(), await response.text()).toBe(expectedStatus);
    if (expectedOutcome) expect(await response.json()).toMatchObject({ outcome: expectedOutcome, problems: [] });
    expect((await invoke()).status()).toBe(409);
    expect(await admin.from("application_discovery_admissions").select("status").eq("user_id", other.id).eq("request_id", requestId))
      .toMatchObject({ error: null, data: [{ status: expectedStatus === 200 ? "completed" : "failed" }] });
  }
  expect(providerLog().slice(faultLogBaseline).filter((entry) => entry === "discovery-initial")).toHaveLength(3);
  expect(await admin.from("opportunity_discoveries").select("id").eq("user_id", other.id))
    .toMatchObject({ error: null, data: [] });

  const failedSearch = await page.request.post(`${app}/api/collect-sources`, {
    headers: { ...auth(other.token), "Idempotency-Key": randomUUID() },
    data: { market: "Fixture source failure" },
  });
  expect(failedSearch.status()).toBe(502);
  expect(await failedSearch.json()).toEqual({ success: false, error: "Could not collect sources." });
  const inconclusive = await page.request.post(workflowEndpoint, {
    headers: auth(other.token), data: { intent: { market: "Fixture inconclusive Scan" },
      pastedEvidence: "Some agencies reconcile invoices manually, while agencies using a shared ledger report completing this automatically." },
  });
  const inconclusiveBody = await inconclusive.json();
  expect(inconclusive.status(), JSON.stringify(inconclusiveBody)).toBe(200);
  expect(inconclusiveBody.workflow.solutionIntelligence.validationReadiness.readiness).toBe("not_ready");
  expect(inconclusiveBody.workflow.problemIntelligence.grounding.pain_points[0].evidenceRefs[0].relevance).toBe("contradicting");
  expect(await other.browser.from("opportunities").select("id").eq("scan_id", inconclusiveBody.scanId))
    .toMatchObject({ error: null, data: [] });
  expect(await other.browser.from("evidence_analysis").select("research_provenance").eq("scan_id", inconclusiveBody.scanId))
    .toMatchObject({ error: null, data: [{ research_provenance: { solution: { nextValidationAction: { groundingMode: "inference" } } } }] });

  const third = await founder();
  const fabricated = await page.request.post(workflowEndpoint, {
    headers: auth(third.token), data: { intent: { market: "Fixture fabricated Scan reference" },
      pastedEvidence: "A coordinator manually reconciles duplicate invoice lines after each month closes." },
  });
  expect(fabricated.status()).toBe(502);
  expect(await fabricated.json()).toMatchObject({ error: { code: "scan_workflow_problem_grounding_failed" } });
  expect(providerLog().slice(before).filter((entry) => entry === "discovery-replacement")).toHaveLength(1);
  expect(external).toEqual([]);
});
