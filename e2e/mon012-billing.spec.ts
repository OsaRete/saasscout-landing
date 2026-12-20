import { expect, test, devices } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const app = "http://localhost:3112";
const applicationApi = "http://127.0.0.1:3112";
const backend = "http://127.0.0.1:58731";

test.setTimeout(65_000);
test.skip(process.env.MON012_BROWSER !== "1", "Requires the isolated MON-01.2 fixture");

for (const viewport of [devices["Desktop Chrome"], devices["iPhone 13"]]) {
  test.describe(viewport.isMobile ? "mobile billing" : "desktop billing", () => {
    test.use({ viewport: viewport.viewport, userAgent: viewport.userAgent, hasTouch: viewport.hasTouch });

    test("pricing and authenticated Billing use verified Free usage", async ({ page }) => {
      expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe(backend);
      await page.route("**/*", (route) => [app, backend].includes(new URL(route.request().url()).origin)
        ? route.continue() : route.abort());
      const admin = createClient(backend, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
      const email = `mon012-${randomUUID()}@example.test`;
      const password = randomUUID();
      const { data: { user }, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      expect(error).toBeNull();
      const post = (path: string, data: unknown, token?: string) => fetch(`${applicationApi}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(data), signal: AbortSignal.timeout(5_000),
      });
      const pageErrors: string[] = [];
      page.on("pageerror", (e) => pageErrors.push(e.message));

      try {
        await page.goto(app);
        await page.getByRole("link", { name: "Pricing", exact: true }).click();
        await expect(page.getByRole("heading", { name: "SaaSScout pricing" })).toBeVisible();
        await expect(page.getByText(/Cards issued in Brazil are currently not supported for USD subscriptions/)).toBeVisible();
        await expect(page.getByText(/billed monthly by card in USD and renew automatically/)).toBeVisible();
        await expect(page.getByText(/7 calendar days of the relevant initial, renewal, or paid upgrade payment/)).toBeVisible();
        await expect(page.getByRole("link", { name: "Request a refund by email" })).toHaveAttribute("href", /^mailto:/);
        await expect(page.getByText("USD 19")).toBeVisible();
        await expect(page.getByText("USD 39")).toBeVisible();
        for (const allowance of [2, 10, 30]) {
          await expect(page.getByText(`${allowance} cumulative Validation experiments per method`, { exact: true })).toBeVisible();
        }
        await expect(page.getByRole("link", { name: "Join the Free Beta" })).toBeVisible();
        expect((await post("/api/billing/checkout", { plan: "starter" })).status).toBe(401);

        await page.goto(`${app}/billing?plan=starter`);
        await page.getByRole("link", { name: "Sign in", exact: true }).click();
        await expect(page).toHaveURL(/\/login\?plan=starter$/);
        await page.getByLabel("Email address").fill(email);
        await page.getByLabel("Password", { exact: true }).fill(password);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await expect(page).toHaveURL(/\/billing\?plan=starter$/);
        await expect(page.getByRole("heading", { name: "Free plan" })).toBeVisible();
        await expect(page.getByText(/Cards issued in Brazil are currently not supported for USD subscriptions/)).toBeVisible();
        await expect(page.getByText("No payment method required.", { exact: true }).first()).toBeVisible();
        await expect(page.getByRole("link", { name: "Request a refund by email" })).toHaveAttribute("href", /^mailto:/);
        await expect(page.getByRole("link", { name: "Billing terms" })).toHaveAttribute("href", "/terms#billing");
        await expect(page.getByText("3 remaining", { exact: true })).toHaveCount(2);
        await expect(page.getByText("0 used of 2 · 2 remaining", { exact: true })).toHaveCount(6);
        await expect(page.getByText("New paid subscriptions are currently unavailable.")).toBeVisible();

        await page.goto(`${app}/billing?checkout=returned`);
        await expect(page.getByText("Payment confirmation pending", { exact: true })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Free plan" })).toBeVisible();
        expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(viewport.viewport.width);
        expect(pageErrors).toEqual([]);
        const browser = createClient(backend, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
        const { data } = await browser.auth.signInWithPassword({ email, password });
        const token = data.session!.access_token;
        expect((await post("/api/billing/checkout", { plan: "starter" }, token)).status).toBe(403);
        expect((await post("/api/billing/reconcile", { account: user!.id }, token)).status).toBe(401);
      } finally {
        await admin.auth.admin.deleteUser(user!.id);
      }
    });
  });
}
