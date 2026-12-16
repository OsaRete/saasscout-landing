import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const app = "http://127.0.0.1:3100";
const backend = "http://127.0.0.1:56321";
const options = { auth: { persistSession: false, autoRefreshToken: false } };

test.use({ launchOptions: { executablePath: process.env.BETA_ACCEPTANCE_CHROMIUM }, serviceWorkers: "block" });

test("Commercial labels follow verified server entitlement and preserve paid usage", async ({ page }, testInfo) => {
  test.skip(process.env.BETA_ACCEPTANCE_BROWSER !== "1", "Run via the owned disposable fixture launcher");
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe(backend);
  await page.route("**/*", (route) => [app, backend].includes(new URL(route.request().url()).origin)
    ? route.continue() : route.abort());

  const providerLog = () => readFileSync(process.env.BETA_ACCEPTANCE_PROVIDER_LOG!, "utf8");
  const providersBefore = providerLog();
  const admin = createClient(backend, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
  const browser = createClient(backend, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, options);
  const email = `commercial-${randomUUID()}@example.test`;
  const password = randomUUID();
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { plan: "pro" } });
  expect(created.error).toBeNull();
  const id = created.data.user!.id;

  const start = new Date(Date.now() - 86_400_000);
  const end = new Date(start.valueOf() + 30 * 86_400_000);
  const period = {
    p_user_id: id, p_start: start.toISOString(), p_end: end.toISOString(), p_plan: "starter",
    p_subscription_ref: `sub_fixture_${randomUUID()}`, p_revision: 1,
    p_payment_state: "confirmed", p_next_plan: null,
  };

  expect((await browser.auth.signInWithPassword({ email, password })).error).toBeNull();
  expect((await browser.rpc("application_record_paid_period", period)).error).not.toBeNull();
  expect((await browser.rpc("application_commercial_entitlements", { p_user_id: id })).error).not.toBeNull();

  await page.goto(`${app}/login`);
  await page.getByPlaceholder("Email address").fill(email);
  await page.getByPlaceholder("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "SaaSScout Intelligence Control Center" })).toBeVisible();

  const billingLink = () => page.getByRole("navigation", { name: "Product navigation" })
    .getByRole("link", { name: "Plans & Billing" });
  await billingLink().click();
  await expect(billingLink()).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Free plan" })).toBeVisible();
  const comparison = page.getByRole("region", { name: "Build with evidence. Grow with confidence." });
  for (const [plan, price, admissions, experiments] of [
    ["Free", 0, 3, 2], ["Starter", 19, 15, 10], ["Pro", 39, 40, 30],
  ] as const) {
    const card = comparison.getByRole("heading", { name: plan, exact: true }).locator("..").locator("..");
    await expect(card.getByText(`USD ${price}`, { exact: true })).toBeVisible();
    await expect(card.getByText(`${admissions} Discovery admissions`, { exact: true })).toBeVisible();
    await expect(card.getByText(`${admissions} Scan admissions`, { exact: true })).toBeVisible();
    await expect(card.getByText(`${experiments} cumulative Validation experiments per method`, { exact: true })).toBeVisible();
  }
  await expect(page.getByText("New paid subscriptions are currently unavailable.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Choose Starter|Choose Pro|Upgrade to Pro/ })).toHaveCount(0);
  await page.getByText("How do I request a refund?", { exact: true }).click();
  await expect(page.getByText(/includes the exact deadline seven full days/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
  await expect(page.getByRole("link", { name: "Request a refund by email" })).toHaveAttribute("href", /^mailto:/);


  await page.goto(`${app}/scan`);
  await expect(page.getByText("FREE · 3 scans left this UTC month", { exact: true })).toBeVisible();
  expect(await admin.rpc("application_record_paid_period", period)).toMatchObject({ error: null, data: "recorded" });
  expect(await admin.rpc("application_admit_discovery", { p_user_id: id, p_request_id: randomUUID() }))
    .toMatchObject({ error: null, data: "admitted" });

  await page.goto(`${app}/discover`);
  await expect(page.getByRole("heading", { name: "STARTER", exact: true })).toBeVisible();
  await expect(page.getByText("14 discoveries left this billing period")).toBeVisible();
  await page.goto(`${app}/scan`);
  await expect(page.getByText("STARTER · 15 scans left this billing period", { exact: true })).toBeVisible();
  await billingLink().click();
  await expect(page.getByRole("heading", { name: "Starter plan" })).toBeVisible();
  await expect(page.getByText("1 used of 15", { exact: true })).toBeVisible();
  await expect(page.getByText("14 remaining", { exact: true })).toBeVisible();
  await expect(page.getByText("Verified paid access", { exact: true })).toBeVisible();
  await expect(page.getByText(/Verified access through/)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("plans-billing-desktop.png"), fullPage: true });


  expect(await admin.rpc("application_record_paid_period", { ...period, p_plan: "pro", p_revision: 2 }))
    .toMatchObject({ error: null, data: "recorded" });
  await page.goto(`${app}/discover`);
  await expect(page.getByRole("heading", { name: "PRO", exact: true })).toBeVisible();
  await expect(page.getByText("39 discoveries left this billing period")).toBeVisible();
  await expect(page.getByRole("link", { name: /buy|upgrade|checkout/i })).toHaveCount(0);
  await page.goto(`${app}/scan`);
  await expect(page.getByText("PRO · 40 scans left this billing period", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 760 });
  await page.getByRole("button", { name: "Open product navigation" }).click();
  await billingLink().click();
  await expect(page.getByRole("heading", { name: "Pro plan" })).toBeVisible();
  await expect(page.getByText("39 remaining", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Product navigation" })).toBeHidden();
  expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(390);

  // Keep real Auth and entitlement reads. Supply Stripe management state
  // deterministically and intercept operations before they reach a server.
  await page.route(`${app}/api/billing`, async (route) => {
    const response = await route.fetch();
    const billing = await response.json();
    await route.fulfill({ response, json: {
      ...billing, billingStatus: "active", hasCustomer: true, hasSubscription: true, managementEnabled: true,
    } });
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Manage subscription in Stripe" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Schedule Starter at renewal" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel at period end" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Choose Starter|Choose Pro|Upgrade to Pro/ })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("plans-billing-mobile.png"), fullPage: true });
  await page.unroute(`${app}/api/billing`);
  await page.route(`${app}/api/billing`, (route) => route.fulfill({ status: 403, json: { error: "Workspace access is closed." } }));
  await page.route(`${app}/api/user/capabilities`, (route) => route.fulfill({ status: 403, json: { publicBeta: "closed" } }));
  await page.route(`${app}/api/billing/cancel`, (route) => route.fulfill({ json: {} }));
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: "Workspace access is closed." })).toBeVisible();
  page.once("dialog", (dialog) => { void dialog.accept(); });
  const cancellation = page.waitForRequest((request) => request.url() === `${app}/api/billing/cancel` && request.method() === "POST");
  await page.getByRole("button", { name: "Cancel at period end" }).click();
  expect((await cancellation).postDataJSON()).toEqual({});
  await expect(page.getByText(/Renewal is cancelled/)).toBeVisible();
  await page.unroute(`${app}/api/user/capabilities`);
  await page.unroute(`${app}/api/billing`);

  expect(await admin.rpc("application_record_paid_period", {
    ...period, p_plan: "pro", p_revision: 3, p_payment_state: "revoked",
  })).toMatchObject({ error: null, data: "recorded" });
  for (let admission = 0; admission < 2; admission += 1) {
    expect(await admin.rpc("application_admit_discovery", { p_user_id: id, p_request_id: randomUUID() }))
      .toMatchObject({ error: null, data: "admitted" });
  }
  await page.goto(`${app}/discover`);
  await page.getByRole("link", { name: "Compare plan allowances" }).click();
  await expect(page.getByRole("heading", { name: "Free plan" })).toBeVisible();


  await page.goto(`${app}/contact-a-professional`);
  await expect(page.getByRole("heading", { name: "Project inquiry" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Synthetic Founder");
  await page.getByLabel("Contact email").fill("founder@example.test");
  await page.getByLabel("Project type").selectOption("SaaS");
  await page.getByLabel("Project description").fill("An invoice tool for contractors.");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Prepare email draft" }).click();
  await expect(page.getByRole("link", { name: "Open email app" })).toHaveAttribute("href", /^mailto:/);

  expect(providerLog()).toBe(providersBefore);
});
