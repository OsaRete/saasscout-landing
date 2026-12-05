import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import type { EditorialContent } from "../lib/weekly-editorial/contract";

test.use({ launchOptions: { executablePath: process.env.BETA_ACCEPTANCE_CHROMIUM } });

const app = "http://127.0.0.1:3100";
const auth = "http://127.0.0.1:56321";
const password = randomUUID();
const dashboard = "SaaSScout Intelligence Control Center";

function weeklyFixtureSql(statement: string) {
  const fixtureId = process.env.BETA_MEMBERSHIP_FIXTURE_ID;
  expect(fixtureId).toMatch(/^[a-f0-9]{32}$/);
  const db = "supabase_db_beta-membership-disposable";
  const docker = (args: string[], input?: string) => {
    const result = spawnSync("docker", ["--host=unix:///var/run/docker.sock", ...args], {
      input, encoding: "utf8", timeout: 10_000,
    });
    expect(result.status, "Owned disposable Weekly fixture command").toBe(0);
    return result.stdout.trim();
  };
  expect(docker(["inspect", "--format", '{{index .Config.Labels "saasscout.beta-membership-disposable"}}', db]))
    .toBe(fixtureId);
  return docker(["exec", "-i", db, "psql", "-XqAt", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], statement);
}

async function credentials(page: Page, email: string, action: "Sign in" | "Create account") {
  await page.getByPlaceholder("Email address").fill(email);
  await page.getByPlaceholder("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: action, exact: true }).click();
}

test("disposable Auth, profiles and saved opportunities across two browser identities", async ({ browser }) => {
  test.skip(process.env.BETA_ACCEPTANCE_BROWSER !== "1", "Run via the owned disposable fixture launcher");
  test.setTimeout(90_000);
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe(auth);
  const admin = createClient(auth, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  const desktop = await browser.newContext({ serviceWorkers: "block" });
  const mobile = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  const external: string[] = [];
  for (const context of [desktop, mobile]) {
    const allowed = (url: string) => [app, auth].includes(new URL(url).origin);
    context.on("request", (request) => {
      if (!allowed(request.url())) external.push(new URL(request.url()).origin);
    });
    await context.route("**/*", (route) =>
      allowed(route.request().url()) ? route.continue() : route.abort(),
    );
  }
  const email = `browser-${randomUUID()}@example.test`;
  const secondEmail = `browser-${randomUUID()}@example.test`;
  try {
    const first = await desktop.newPage();
    await first.goto(`${app}/login`);
    await first.getByRole("link", { name: /create one/i }).click();
    await first.waitForURL(`${app}/register`, { waitUntil: "load" });
    await expect(first.getByRole("heading", { name: "Create your account" })).toBeVisible();
    const signupResponse = first.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.origin === auth && url.pathname === "/auth/v1/signup" && response.request().method() === "POST";
    });
    await credentials(first, email, "Create account");
    expect((await signupResponse).ok()).toBe(true);
    await expect(first).toHaveURL(`${app}/dashboard`);
    await expect(first.getByRole("heading", { name: dashboard })).toBeVisible();
    await expect(first.getByText("No saved ideas yet")).toBeVisible();

    const signed = createClient(auth, anon, { auth: { autoRefreshToken: false, persistSession: false } });
    const identity = await signed.auth.signInWithPassword({ email, password });
    expect(identity.error).toBeNull();
    const ownerId = identity.data.user!.id;
    await first.goto(`${app}/founder-profile`);
    const skills = first.getByPlaceholder(/React, Next.js/);
    for (const value of ["Browser profile draft", "Browser profile revision"]) {
      await skills.fill(value);
      await first.getByRole("button", { name: "Save Founder Profile" }).click();
      await expect(first.getByText("Founder profile saved successfully.")).toBeVisible();
      const row = await admin.from("founder_profiles").select("technical_skills").eq("user_id", ownerId).single();
      expect(row.error).toBeNull();
      expect(row.data?.technical_skills).toBe(value);
    }
    await first.reload();
    await expect(skills).toHaveValue("Browser profile revision");

    const second = await mobile.newPage();
    const pending = await admin.auth.admin.createUser({ email: secondEmail, password, email_confirm: false });
    expect(pending.error).toBeNull();
    await second.goto(`${app}/login`);
    await credentials(second, secondEmail, "Sign in");
    await expect(second.getByText(/verify your email before signing in/i)).toBeVisible();
    expect((await admin.auth.admin.updateUserById(pending.data.user!.id, { email_confirm: true })).error).toBeNull();
    await credentials(second, secondEmail, "Sign in");
    await expect(second.getByRole("heading", { name: dashboard })).toBeVisible();
    await second.goto(`${app}/founder-profile`);
    await expect(second.getByPlaceholder(/React, Next.js/)).toHaveValue("");
    const jwtClient = createClient(auth, anon, { auth: { autoRefreshToken: false, persistSession: false } });
    expect((await jwtClient.auth.signInWithPassword({ email: secondEmail, password })).error).toBeNull();
    const foreign = await jwtClient.from("founder_profiles").select("user_id").eq("user_id", ownerId);
    expect(foreign.error).toBeNull();
    expect(foreign.data).toEqual([]);

    const weeklyId = randomUUID();
    const weeklySummary = "Disposable private historical Weekly report";
    const weekly = await admin.from("weekly_intelligence_runs").insert({
      id: weeklyId, user_id: ownerId, summary: weeklySummary, status: "completed",
      period_start: "2026-11-09T00:00:00Z", period_end: "2026-11-16T00:00:00Z", timezone: "UTC",
    });
    expect(weekly.error).toBeNull();
    expect(await signed.from("weekly_intelligence_runs").select("summary").eq("id", weeklyId))
      .toMatchObject({ error: null, data: [{ summary: weeklySummary }] });
    expect(await jwtClient.from("weekly_intelligence_runs").select("summary").eq("id", weeklyId))
      .toMatchObject({ error: null, data: [] });

    const weeklyApi = `${app}/api/weekly-intelligence`;
    const secondSession = await jwtClient.auth.getSession();
    const secondHeaders = { Authorization: `Bearer ${secondSession.data.session!.access_token}` };
    const firstHeaders = { Authorization: `Bearer ${identity.data.session!.access_token}` };
    const otherId = pending.data.user!.id;
    const [older, latest, ready] = Array.from({ length: 3 }, () => randomUUID());
    const content = {
      version: 1, researchKey: "disposable-account-reader", synthetic: true,
      sources: [], brief: [], opportunities: [], evolution: [],
      limitations: ["Synthetic reader fixture. No sources or opportunities are asserted."],
    } satisfies EditorialContent;
    const weeklyReservations = () => weeklyFixtureSql(
      "SELECT count(*) FROM public.application_provider_reservations WHERE workflow='weekly';",
    );
    const beforeWeekly = weeklyReservations();
    weeklyFixtureSql(`
      BEGIN;
      INSERT INTO public.application_user_access(user_id,access_role,is_active,unlimited_scans,owner_administrator)
        VALUES ('${ownerId}','beta_member',false,false,true);
      INSERT INTO public.weekly_editorial_editions(id,period,state,attempt,published_at,content) VALUES
        ('${older}','2026-10-05','published',1,'2026-10-05T09:00:00Z',$fixture$${JSON.stringify(content)}$fixture$),
        ('${latest}','2026-10-12','published',1,'2026-10-12T09:00:00Z',$fixture$${JSON.stringify(content)}$fixture$),
        ('${ready}','2026-10-19','ready',1,NULL,$fixture$${JSON.stringify(content)}$fixture$);
      COMMIT;
    `);
    try {
      for (const page of [first, second]) {
        await page.goto(`${app}/weekly`);
        await expect(page.getByRole("heading", { name: "Edition for October 12, 2026" })).toBeVisible();
        await expect(page.getByText("Synthetic local acceptance edition", { exact: true })).toBeVisible();
        await expect(page.getByText(weeklySummary, { exact: true })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Refresh Weekly Intelligence" })).toHaveCount(0);
      }
      await second.getByRole("link", { name: "Edition archive" }).click();
      await expect(second.getByRole("link", { name: /^Edition for / })).toHaveText([
        "Edition for October 12, 2026", "Edition for October 5, 2026",
      ]);
      await second.getByRole("link", { name: "Edition for October 5, 2026" }).click();
      await expect(second.getByRole("heading", { name: "Edition for October 5, 2026" })).toBeVisible();
      expect((await second.request.get(weeklyApi)).status()).toBe(401);
      for (const headers of [firstHeaders, secondHeaders]) {
        expect((await second.request.get(`${weeklyApi}?editionId=${ready}`, { headers })).status()).toBe(404);
        expect((await second.request.get(`${weeklyApi}?runId=${weeklyId}`, { headers })).status()).toBe(404);
        expect((await second.request.post(weeklyApi, { headers })).status()).toBe(405);
      }
      const founderDispatch = {
        p_user_id: ownerId, p_workflow: "weekly", p_request_id: randomUUID(), p_provider: "openrouter",
      };
      expect(await admin.rpc("application_reserve_provider", { ...founderDispatch, p_slots: 1 }))
        .toMatchObject({ error: null, data: false });
      expect(await admin.rpc("application_dispatch_provider", { ...founderDispatch, p_slot: 1 }))
        .toMatchObject({ error: null, data: false });
      for (const reader of [signed, jwtClient]) {
        expect((await reader.from("weekly_editorial_editions").select("id")).error?.code).toBe("42501");
        expect((await reader.rpc("weekly_editorial_claim", { p_now: "2026-10-19T07:05:00Z" })).error?.code).toBe("42501");
      }

      weeklyFixtureSql("UPDATE public.application_beta_release SET open_free_beta=false;");
      expect((await first.request.get(weeklyApi, { headers: firstHeaders })).status()).toBe(200);
      expect((await second.request.get(weeklyApi, { headers: secondHeaders })).status()).toBe(403);
      expect(await jwtClient.rpc("weekly_editorial_read")).toMatchObject({ error: null, data: [] });
      weeklyFixtureSql("UPDATE public.application_beta_release SET open_free_beta=true;");
      expect(await admin.from("user_profiles").update({ weekly_intelligence_enabled: false }).eq("user_id", otherId))
        .toMatchObject({ error: null });
      try {
        expect(await jwtClient.rpc("weekly_editorial_read")).toMatchObject({ error: null, data: [] });
        expect(await jwtClient.rpc("weekly_editorial_archive")).toMatchObject({ error: null, data: [] });
      } finally {
        expect(await admin.from("user_profiles").update({ weekly_intelligence_enabled: true }).eq("user_id", otherId))
          .toMatchObject({ error: null });
      }
      expect(await admin.rpc("application_manage_user", { p_actor: ownerId, p_target: otherId, p_action: "suspend" }))
        .toMatchObject({ error: null });
      try {
        expect((await second.request.get(`${weeklyApi}?view=archive`, { headers: secondHeaders })).status()).toBe(403);
        expect(await jwtClient.rpc("weekly_editorial_read")).toMatchObject({ error: null, data: [] });
      } finally {
        expect(await admin.rpc("application_manage_user", { p_actor: ownerId, p_target: otherId, p_action: "reactivate" }))
          .toMatchObject({ error: null });
      }
      expect(weeklyReservations()).toBe(beforeWeekly);
    } finally {
      weeklyFixtureSql(`
        BEGIN;
        UPDATE public.application_beta_release SET open_free_beta=true;
        DELETE FROM public.application_user_access WHERE user_id='${ownerId}' AND owner_administrator;
        DELETE FROM public.weekly_editorial_editions WHERE id IN ('${older}','${latest}','${ready}');
        COMMIT;
      `);
    }

    const opportunityId = randomUUID();
    const title = "Disposable opportunity for a founder";
    const opportunityPath = `${app}/opportunity/${opportunityId}`;
    const seeded = await admin.from("opportunities").insert({ id: opportunityId, user_id: ownerId, title });
    expect(seeded.error).toBeNull();

    await first.goto(opportunityPath);
    const save = first.getByRole("button", { name: "Save Idea", exact: true });
    await first.route("**/api/saved-ideas", (route) => route.fulfill({ status: 503 }), { times: 1 });
    await save.click();
    await expect(first.getByText("Could not save this idea. Please try again.")).toBeVisible();
    const savedRows = () => admin.from("saved_ideas").select("user_id").eq("opportunity_id", opportunityId);
    expect(await savedRows()).toMatchObject({ error: null, data: [] });
    const retryResponse = first.waitForResponse((response) =>
      response.url() === `${app}/api/saved-ideas` && response.request().method() === "POST",
    );
    await save.click();
    const saved = await retryResponse;
    expect(saved.status(), await saved.text()).toBe(200);
    await expect(first.getByText("Idea saved successfully.")).toBeVisible();
    expect(await savedRows()).toMatchObject({ error: null, data: [{ user_id: ownerId }] });

    await second.goto(opportunityPath);
    await expect(second.getByRole("heading", { name: "Opportunity not found" })).toBeVisible();
    await second.goto(`${app}/saved`);
    await expect(second.getByText("No saved ideas yet")).toBeVisible();

    await first.goto(`${app}/saved`);
    await expect(first.getByText(title, { exact: true })).toBeVisible();
    await first.getByRole("link", { name: "View Details" }).click();
    await expect(first.getByText("Idea already saved.")).toBeVisible();
    await first.goto(`${app}/saved`);
    first.once("dialog", (dialog) => dialog.accept());
    await first.getByRole("button", { name: "Remove from Saved" }).click();
    await expect(first.getByText("No saved ideas yet")).toBeVisible();
    expect(await savedRows()).toMatchObject({ error: null, data: [] });

    const invalid = await second.request.get(`${app}/api/user/capabilities`, {
      headers: { Authorization: "Bearer invalid-disposable-session" },
    });
    expect(invalid.status()).toBe(401);
    const cron = await second.request.get(`${app}/api/cron`);
    expect(cron.status()).toBe(503);
    expect(await cron.json()).toMatchObject({ code: "weekly_schedule_configuration_invalid" });

    const quota = await admin.from("user_profiles").update({ scan_limit: 0 }).eq("user_id", pending.data.user!.id);
    expect(quota.error).toBeNull();
    await second.goto(`${app}/scan`);
    await expect(second.getByText(/0 scans left this UTC month/i)).toBeVisible();
    const submitScan = second.getByRole("button", { name: "Find Opportunities" });
    await expect(submitScan).toBeDisabled();
    await second.getByPlaceholder(/Context: Freelance designers/).fill("Independent bookkeeping");
    await second.getByPlaceholder(/Example: Paste Reddit posts/).fill(
      "A bookkeeper reported spending two hours reconciling duplicate invoices every Friday.",
    );
    await submitScan.click();
    await expect(second.getByText("You have reached your plan Scan limit.")).toBeVisible();
    const deniedScans = await admin.from("scan").select("id").eq("user_id", pending.data.user!.id);
    expect(deniedScans).toMatchObject({ error: null, data: [] });
    const cappedUser = pending.data.user!.id;
    expect((await admin.from("user_profiles").update({ scan_limit: 3 }).eq("user_id", cappedUser)).error).toBeNull();
    expect(await admin.rpc("application_reserve_provider", {
      p_user_id: cappedUser, p_workflow: "discovery", p_request_id: randomUUID(),
      p_provider: "openrouter", p_slots: 6,
    })).toMatchObject({ error: null, data: true });
    const budgetDenial = second.waitForResponse((response) => response.url() === `${app}/api/scan/workflow`);
    await submitScan.click();
    const blocked = await budgetDenial;
    expect(blocked.status()).toBe(503);
    expect(await blocked.json()).toMatchObject({ error: { code: "scan_global_budget_unavailable" } });
    expect(await admin.from("scan").select("id").eq("user_id", cappedUser)).toMatchObject({ error: null, data: [] });
    expect(await admin.from("application_provider_reservations").select("request_id")
      .eq("user_id", cappedUser).eq("workflow", "scan")).toMatchObject({ error: null, data: [] });


    expect((await admin.auth.admin.updateUserById(pending.data.user!.id, { ban_duration: "1h" })).error).toBeNull();
    await second.goto(`${app}/dashboard`);
    await expect(second.getByText(/workspace access is unavailable for this account/i)).toBeVisible();

    await first.goto(`${app}/dashboard`);
    await first.getByRole("button", { name: "Logout" }).click();
    await expect(first).toHaveURL(`${app}/login`);
    await first.goto(`${app}/dashboard`);
    await expect(first).toHaveURL(`${app}/login`);

    // Real confirmation and recovery now use PKCE and are covered through
    // Mailpit by beta02-auth.spec.ts. This fixture uses autoconfirm.
    await credentials(first, email, "Sign in");
    await expect(first.getByRole("heading", { name: dashboard })).toBeVisible();
    const session = await first.evaluate(() => {
      const key = Object.keys(localStorage).find((candidate) => /^sb-.*-auth-token$/.test(candidate));
      return key ? JSON.parse(localStorage.getItem(key)!) as { access_token: string; expires_at: number } : null;
    });
    expect(session).toBeTruthy();
    expect((await admin.auth.admin.signOut(session!.access_token, "global")).error).toBeNull();
    await first.clock.setFixedTime(new Date((session!.expires_at + 120) * 1000));
    await first.goto(`${app}/founder-profile`);
    await expect(first.getByRole("heading", { name: "Founder Profile", exact: true })).toHaveCount(0);
    await expect(first.getByRole("link", { name: /sign in again|sign in to check/i }).or(first.getByRole("heading", { name: "Welcome back" }))).toBeVisible();

  } finally {
    await Promise.all([desktop.close(), mobile.close()]);
    expect(external, "Unexpected browser destinations").toEqual([]);
  }
});
