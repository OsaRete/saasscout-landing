import { randomUUID } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type ConsoleMessage, type Frame, type Page, type Request, type Response } from "@playwright/test";
import { SCAN_REVIEW_FIRST_PASSAGE, SCAN_REVIEW_SECOND_PASSAGE, SCAN_REVIEW_LONG_UPLOAD, SCAN_REVIEW_OUTSIDE_LIMIT } from "../tests/support/scan-review-fixture";

const app = "http://127.0.0.1:3100";
const backend = process.env.BETA03_DISPOSABLE_BROWSER === "1" ? "http://127.0.0.1:56921" : "http://127.0.0.1:56321";

test.use({ launchOptions: { executablePath: process.env.BETA_ACCEPTANCE_CHROMIUM }, serviceWorkers: "block" });

async function openScanForQuotaCheck(page: Page) {
  const started = performance.now();
  const marketField = page.getByPlaceholder(/Context: Freelance designers/);
  const appPaths = new Set(["/scan", "/login", "/dashboard", "/results", "/api/user/capabilities", "/api/scan/workflow"]);
  const authPaths = new Set(["/auth/v1/user", "/auth/v1/token", "/rest/v1/rpc/application_beta_access", "/rest/v1/user_profiles"]);
  const pathOf = (address: string) => {
    const { origin, pathname } = new URL(address);
    if (origin === app && appPaths.has(pathname)) return pathname;
    if (origin === backend && authPaths.has(pathname)) return pathname;
    return null;
  };
  const events: Array<{ event: string; elapsedMs: number; path?: string; status?: number }> = [];
  const record = (event: string, path?: string, status?: number) => {
    if (events.length < 40) events.push({ event, elapsedMs: Math.round(performance.now() - started), path, status });
  };
  const onResponse = (response: Response) => {
    const path = pathOf(response.url());
    if (path) record("response", path, response.status());
  };
  const onFailure = (request: Request) => {
    const path = pathOf(request.url());
    if (path) record("request-failed", path);
    else if (new URL(request.url()).origin === app) record("other-app-request-failed");
  };
  const onNavigation = (frame: Frame) => {
    if (frame === page.mainFrame()) record("navigation", pathOf(frame.url()) ?? "other");
  };
  const onConsole = (message: ConsoleMessage) => {
    if (message.type() === "error" || message.type() === "warning") {
      // Keep categories only. Error text can contain URLs, headers or user data.
      const text = message.text();
      const category = /\b429\b|rate limit/i.test(text) ? "rate-limit"
        : /hydrate|hydration/i.test(text) ? "hydration"
        : /failed to fetch|networkerror/i.test(text) ? "network" : "other";
      record(`console-${message.type()}-${category}`);
    }
  };
  const onPageError = () => record("page-error");
  page.on("response", onResponse);
  page.on("requestfailed", onFailure);
  page.on("framenavigated", onNavigation);
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  try {
    const response = await page.goto(`${app}/scan`, { timeout: 10_000 });
    record("goto-complete", response ? pathOf(response.url()) ?? "other" : "none", response?.status());
    await expect(marketField, "Scan form mounted before fourth-request quota check").toBeVisible({ timeout: 8_000 });
  } catch (error) {
    const pageState = await page.locator("body").evaluate((body) => {
      const storageKey = Object.keys(localStorage).find((key) => /^sb-.*-auth-token$/.test(key));
      const expiry = storageKey ? Number(JSON.parse(localStorage.getItem(storageKey) ?? "{}").expires_at) : 0;
      return {
        authStoragePresent: Boolean(storageKey), authExpiryInFuture: expiry > Date.now() / 1000,
        formMounted: Boolean(body.querySelector("form #scan-market")),
        signInVisible: Boolean(body.querySelector('input[type="password"]')),
        admissionBlocked: /workspace access is unavailable|active Beta account is required/i.test(body.textContent ?? ""),
        loading: (body.textContent ?? "").includes("Loading SaaSScout"),
        readyState: document.readyState,
      };
    }, undefined, { timeout: 1_000 }).catch(() => null);
    console.info("Scan fourth-navigation diagnostic", JSON.stringify({
      currentPath: pathOf(page.url()) ?? "other", pageState, events,
    }));
    throw error;
  } finally {
    page.off("response", onResponse);
    page.off("requestfailed", onFailure);
    page.off("framenavigated", onNavigation);
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
  }
}

test("Scan browser submits, reserves, persists, reuses, retries and exhausts quota", async ({ page }) => {
  test.skip(process.env.BETA_ACCEPTANCE_BROWSER !== "1", "Run via the owned disposable fixture launcher");
  test.setTimeout(90_000);
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe(backend);
  const admin = createClient(backend, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const email = `scan-${randomUUID()}@example.test`;
  const password = randomUUID();
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(created.error).toBeNull();
  const userId = created.data.user!.id;
  const external: string[] = [];
  page.on("request", (request) => {
    const origin = new URL(request.url()).origin;
    if (origin !== app && origin !== backend) external.push(origin);
  });
  await page.route("**/*", (route) =>
    [app, backend].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort(),
  );

  const providerLog = () => readFileSync(process.env.BETA_ACCEPTANCE_PROVIDER_LOG!, "utf8").trim().split("\n").filter(Boolean);
  const before = providerLog().length;
  await page.goto(`${app}/login`);
  await page.getByPlaceholder("Email address").fill(email);
  await page.getByPlaceholder("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "SaaSScout Intelligence Control Center" })).toBeVisible();

  async function submit(market: string, upload = false, race = false, failTransport = false) {
    if (market === "Fourth monthly admission") await openScanForQuotaCheck(page);
    else await page.goto(`${app}/scan`);
    await page.getByPlaceholder(/Context: Freelance designers/).fill(market);
    const evidence = "Agency operators manually build weekly reports from spreadsheets.";
    if (upload) {
      await page.locator('input[type="file"]').setInputFiles({
        name: "founder-notes.txt", mimeType: "text/plain", buffer: Buffer.from(SCAN_REVIEW_LONG_UPLOAD),
      });
    } else {
      await page.getByPlaceholder(/Example: Paste Reddit posts/).fill(failTransport ? evidence + " Simulate provider timeout." : evidence);
    }
    if (race) {
      const release = `${process.env.BETA_ACCEPTANCE_PROVIDER_LOG}.release-scan`;
      rmSync(release, { force: true });
      await page.route(`${app}/api/scan/workflow`, async (route) => {
        const original = route.fetch({ maxRedirects: 0 });
        try {
          await expect.poll(() => providerLog().slice(before)).toEqual(["problem"]);
          const duplicate = await route.fetch({ maxRedirects: 0 });
          expect(duplicate.status()).toBe(202);
          const held = await duplicate.json();
          expect(held).toMatchObject({ error: { code: "scan_already_processing" } });
          expect(await admin.from("scan").select("id,status").eq("user_id", userId))
            .toMatchObject({ error: null, data: [{ id: held.scanId, status: "processing" }] });
          expect(providerLog().slice(before)).toEqual(["problem"]);
          await route.fulfill({ response: duplicate });
          await expect(page.getByText("This Scan is already in progress.", { exact: false })).toBeVisible();
          await expect(page).toHaveURL(`${app}/scan`);
        } finally {
          writeFileSync(release, "");
        }
        const completed = await original;
        expect(completed.status(), await completed.text()).toBe(200);
      }, { times: 1 });
    }
    const response = page.waitForResponse((value) => value.url() === `${app}/api/scan/workflow`);
    await page.getByRole("button", { name: "Find Opportunities" }).click();
    return response;
  }

  const held = await submit("Agency reporting acceptance", true, true);
  const { scanId } = await held.json();
  expect(held.status()).toBe(202);
  await expect.poll(async () => (await admin.from("scan").select("status").eq("id", scanId).single()).data?.status)
    .toBe("completed");
  const reused = await submit("Agency reporting acceptance", true);
  expect(await reused.json()).toMatchObject({ scanId, reused: true });
  await expect(page).toHaveURL(`${app}/results?scanId=${scanId}`);
  await page.goto(`${app}/scans`);
  await page.getByRole("link", { name: "View Results", exact: true }).click();
  await expect(page).toHaveURL(`${app}/results?scanId=${scanId}`);
  await page.reload();
  await expect(page.getByText("Agency reporting acceptance", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Evidence excerpts" })).toBeVisible();
  expect(SCAN_REVIEW_LONG_UPLOAD.indexOf(SCAN_REVIEW_FIRST_PASSAGE)).toBe(1537);
  const uploadedSource = page.locator(`[id="${scanId}-uploaded-txt-001"]`);
  const excerpt = uploadedSource.locator("blockquote");
  await expect(excerpt).toContainText(SCAN_REVIEW_FIRST_PASSAGE);
  await expect(excerpt).toContainText(SCAN_REVIEW_SECOND_PASSAGE);
  await expect(excerpt).not.toContainText(SCAN_REVIEW_OUTSIDE_LIMIT);
  await expect(uploadedSource).toContainText("Only part of the source text is shown.");
  await expect(page.locator(`a[href="#${scanId}-uploaded-txt-001"]`).first()).toBeVisible();
  await page.getByRole("button", { name: /Save idea/i }).first().click();
  await expect.poll(async () => (await admin.from("saved_ideas").select("id").eq("user_id", userId)).data?.length).toBe(1);
  await page.getByRole("link", { name: "View Intelligence Report", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Problem Summary", exact: true })).toBeVisible();
  await page.evaluate(() => {
    window.print = () => document.body.dataset.fixturePrintOpened = "true";
  });
  await page.getByRole("button", { name: "Export PDF" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-fixture-print-opened", "true");
  await page.getByRole("link", { name: "Review the source excerpts and analysis" }).click();
  await expect(page).toHaveURL(`${app}/results?scanId=${scanId}&section=evidence`);
  await expect(page.getByRole("heading", { name: "Evidence excerpts", exact: true })).toBeVisible();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const failure = await submit("Fixture provider failure", false, false, true);
    expect(failure.ok()).toBe(false);
    expect((await failure.json()).error.stage).toBe("problem_intelligence_started");
  }
  const denied = await submit("Fourth monthly admission");
  expect(denied.status()).toBe(402);
  expect(await denied.json()).toMatchObject({ error: { code: "scan_acceptance_limit_exceeded" } });
  await expect(page.getByText("You have reached your plan Scan limit.")).toBeVisible();

  const scans = await admin.from("scan").select("id,status").eq("user_id", userId);
  expect(scans.error).toBeNull();
  expect(scans.data?.map((row) => row.status).sort()).toEqual(["completed", "failed", "failed"]);
  expect(await admin.from("evidence_analysis").select("inferred_market,research_provenance").eq("scan_id", scanId))
    .toMatchObject({ error: null, data: [{ inferred_market: "Agency ops", research_provenance: {
      version: "scan-research@1",
      evidence: [{ evidenceId: "uploaded-txt-001", origin: "upload", excerptTruncated: true,
        excerpt: expect.stringContaining(SCAN_REVIEW_FIRST_PASSAGE) }],
      problemClaims: {
        evidence_summary: { text: SCAN_REVIEW_FIRST_PASSAGE, evidenceRefs: [{ evidenceId: "uploaded-txt-001" }] },
        pain_points: [{ text: SCAN_REVIEW_SECOND_PASSAGE, evidenceRefs: [{ evidenceId: "uploaded-txt-001" }] }],
      },
    } }] });
  const opportunities = await admin.from("opportunities").select("id").eq("scan_id", scanId).eq("user_id", userId);
  expect(opportunities.error).toBeNull();
  expect(opportunities.data).toHaveLength(2);
  const ledger = await admin.from("application_provider_reservations").select("request_id,dispatched_at,finished_at")
    .eq("user_id", userId).eq("workflow", "scan");
  expect(ledger.error).toBeNull();
  expect(ledger.data).toHaveLength(6);
  expect(ledger.data?.filter((row) => row.dispatched_at)).toHaveLength(4);
  expect(ledger.data?.filter((row) => row.finished_at)).toHaveLength(2);
  for (const row of scans.data!.filter((candidate) => candidate.status === "failed")) {
    expect(ledger.data?.filter((entry) => entry.request_id === row.id && entry.dispatched_at && !entry.finished_at))
      .toHaveLength(1);
  }
  expect(providerLog().slice(before)).toEqual(["problem", "solution", "problem", "problem"]);
  const legacyId = randomUUID();
  expect((await admin.from("scan").insert({ id: legacyId, user_id: userId, market: "Synthetic historical Scan", status: "completed" })).error).toBeNull();
  expect((await admin.from("evidence_analysis").insert({ scan_id: legacyId, inferred_market: "Historical market", evidence_summary: "Legacy analysis" })).error).toBeNull();
  await page.goto(`${app}/results?scanId=${legacyId}`);
  const legacyResult = page.locator(`[id="scan-${legacyId}"]`);
  await expect(legacyResult).toContainText("Historical claim and source provenance is unavailable.");
  await expect(legacyResult.getByRole("heading", { name: "Evidence excerpts" })).toHaveCount(0);

  const legacyOpportunityId = randomUUID();
  const legacyTitle = "Synthetic historical opportunity";
  expect((await admin.from("opportunities").insert({
    id: legacyOpportunityId, user_id: userId, scan_id: legacyId, title: legacyTitle, score: 5,
  })).error).toBeNull();
  expect((await admin.from("saved_ideas").insert({ user_id: userId, opportunity_id: legacyOpportunityId })).error).toBeNull();
  await page.goto(`${app}/saved`);
  await expect(page.getByRole("heading", { name: legacyTitle, exact: true })).toBeVisible();
  await page.locator(`a[href="/opportunity/${legacyOpportunityId}"]`).click();
  await expect(page.getByRole("heading", { name: legacyTitle, exact: true })).toBeVisible();
  expect(external).toEqual([]);
});

test("Scan route retirement leaves admission and provider accounting untouched", async ({ request }) => {
  test.skip(process.env.BETA03_DISPOSABLE_BROWSER !== "1", "Requires the migrated BETA-03 fixture");
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe(backend);
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  const options = { auth: { autoRefreshToken: false, persistSession: false } };
  const admin = createClient(backend, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
  const anonymous = createClient(backend, key, options);
  const admitted = createClient(backend, key, options);
  const email = `scan-retirement-${randomUUID()}@example.test`;
  const password = randomUUID();
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(created.error).toBeNull();
  const userId = created.data.user!.id;
  const signedIn = await admitted.auth.signInWithPassword({ email, password });
  expect(signedIn.error).toBeNull();
  const headers = { Authorization: `Bearer ${signedIn.data.session!.access_token}` };
  const providerLog = process.env.BETA_ACCEPTANCE_PROVIDER_LOG!;
  const baseline = readFileSync(providerLog, "utf8");
  const before = await admin.from("application_provider_reservations").select("request_id", { count: "exact", head: true });
  expect(before.error).toBeNull();

  for (const credentials of [{}, headers]) {
    for (const payload of [
      { market: "Synthetic market" },
      { market: "Synthetic market", evidence: "Operators reconcile duplicate invoice lines during month-end reporting." },
    ]) {
      const response = await request.post(`${app}/api/scan/acceptance`, { headers: credentials, data: payload });
      expect(response.status()).toBe(410);
      expect(await response.json()).toMatchObject({ replacement: "/api/scan/workflow" });
    }
    for (const path of ["analyze-evidence", "generate-opportunities", "solution-intelligence"]) {
      expect((await request.post(`${app}/api/${path}`, { headers: credentials, data: {} })).status()).toBe(410);
    }
  }

  for (const client of [anonymous, admitted]) {
    const direct = await client.rpc("accept_scan_request_v2", {
      p_user_id: userId, p_request_fingerprint: "a".repeat(64), p_market: "Synthetic market",
      p_audience: null, p_region: null, p_evidence: null,
    });
    expect(direct.error?.code).toBe("42501");
  }

  const enabled = process.env.SCAN_SERVER_WORKFLOW_ENABLED === "true";
  const valid = { intent: { market: "Synthetic market" }, pastedEvidence: "Operators report duplicate invoice lines during reconciliation." };
  if (!enabled) {
    const response = await request.post(`${app}/api/scan/workflow`, { headers, data: valid });
    expect(response.status()).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "scan_workflow_temporarily_unavailable" } });
  } else {
    for (const data of [
      { intent: valid.intent },
      { intent: valid.intent, pastedEvidence: "too short" },
      { intent: valid.intent, discoverContext: [{ content: "Synthetic derived context cannot stand in for evidence." }] },
    ]) {
      expect((await request.post(`${app}/api/scan/workflow`, { headers, data })).status()).toBe(400);
    }
    const unusableUpload = await request.post(`${app}/api/scan/workflow`, { headers, multipart: {
      intent: JSON.stringify(valid.intent),
      files: { name: "empty-content.txt", mimeType: "text/plain", buffer: Buffer.from("  \n  ") },
    } });
    expect(unusableUpload.status()).toBe(400);
    expect(await unusableUpload.json()).toMatchObject({ error: { code: "scan_evidence_empty" } });
  }

  expect(await admin.from("scan").select("id,status").eq("user_id", userId)).toMatchObject({ data: [], error: null });
  expect(await admin.from("user_profiles").select("plan,scans_used").eq("user_id", userId).single())
    .toMatchObject({ data: { plan: "free", scans_used: 0 }, error: null });
  expect(await admin.from("application_provider_reservations").select("request_id", { count: "exact", head: true }))
    .toMatchObject({ count: before.count, error: null });
  expect(readFileSync(providerLog, "utf8")).toBe(baseline);
});
