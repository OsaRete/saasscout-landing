import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const app = "http://localhost:3000";
const auth = "http://127.0.0.1:56721";
const mailpit = "http://127.0.0.1:56724";
const backendPort = 56800;
const dashboard = "SaaSScout Intelligence Control Center";

test.skip(process.env.BETA02_DISPOSABLE_BROWSER !== "1", "Requires the isolated BETA-02 Auth and Mailpit fixture");
test.use({
  launchOptions: {
    executablePath: process.env.BETA_ACCEPTANCE_CHROMIUM,
    args: [`--host-resolver-rules=MAP localhost:3000 127.0.0.1:${backendPort}`],
  },
  serviceWorkers: "block",
});

async function mailLink(email: string, subject: RegExp) {
  let id: string | undefined;
  await expect.poll(async () => {
    const inbox = await fetch(`${mailpit}/api/v1/messages`).then((response) => response.json());
    id = inbox.messages.find((message: { ID: string; Subject: string; To: { Address: string }[] }) =>
      subject.test(message.Subject) && message.To.some(({ Address }) => Address === email))?.ID;
    return Boolean(id);
  }, { timeout: 10_000, message: "Expected synthetic Auth message in Mailpit" }).toBe(true);

  const message = await fetch(`${mailpit}/api/v1/message/${id}`).then((response) => response.json());
  const match = String(message.HTML).match(/href="([^"]+\/auth\/v1\/verify[^"]+)"/);
  expect(Boolean(match), "Expected Supabase verify link in synthetic message").toBe(true);
  const link = new URL(match![1].replaceAll("&amp;", "&"));
  expect(link.origin).toBe(auth);
  expect(link.searchParams.get("redirect_to")).toBe(`${app}/auth/callback`);
  return link.href;
}

async function credentials(page: Page, email: string, password: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
}

for (const [device, viewport] of [
  ["desktop", { width: 1440, height: 900 }],
  ["mobile", { width: 390, height: 844 }],
] as const) {
  test(`${device} confirmation, exact passwords, recovery and workspace admission`, async ({ page, context }) => {
    test.setTimeout(75_000);
    await page.setViewportSize(viewport);
    const external: string[] = [];
    await context.route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      if ([app, auth].includes(origin)) return route.continue();
      external.push(origin);
      return route.abort();
    });
    const email = `beta02-${randomUUID()}@example.test`;
    const original = ` ${randomUUID()}! `;
    const replacement = `  ${randomUUID()}?  `;
    const entry = await page.goto(app);
    expect((await entry?.serverAddr())?.port).toBe(backendPort);
    await expect(page.getByText("No invitation is required.", { exact: false })).toBeVisible();
    await page.getByRole("link", { name: "Join the Free Beta", exact: true }).first().click();
    await expect(page).toHaveURL(`${app}/register`);
    await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    const google = page.getByRole("button", { name: "Continue with Google" });
    await google.click();
    await expect(page.getByRole("status")).toContainText("Google sign-in is unavailable");
    await google.focus();
    await page.keyboard.press("Tab");
    const emailInput = page.getByLabel("Email address");
    await expect(emailInput).toBeFocused();
    expect(await emailInput.evaluate((field) => getComputedStyle(field).boxShadow !== "none")).toBe(true);
    await credentials(page, email, original);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("status")).toContainText("Check your inbox for a confirmation link");
    await page.goto(`${app}/dashboard`);
    await expect(page).toHaveURL(`${app}/login`);
    expect(await page.evaluate(async () => (await fetch("/api/user/capabilities")).status)).toBe(401);
    await credentials(page, email, original);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Verify your email");

    const confirmation = await mailLink(email, /confirm/i);
    await page.goto(confirmation);
    await expect(page.getByRole("heading", { name: dashboard })).toBeVisible();
    const { capabilities } = await page.evaluate(async () => {
      const key = Object.keys(localStorage).find((name) => /^sb-.*-auth-token$/.test(name));
      const session = key && JSON.parse(localStorage.getItem(key)!);
      const response = await fetch("/api/user/capabilities", {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      return response.json();
    });
    expect(capabilities).toMatchObject({
      role: null, isInternalTester: false, unlimitedScans: false, isOwnerAdministrator: false,
      scansThisMonth: 0, discoveriesThisMonth: 0,
    });
    await expect(page.getByRole("heading", { name: dashboard })).toBeVisible();

    // Make the browser deem the current token stale without changing the database clock.
    if (device === "desktop") {
      const renewed = page.waitForResponse((response) => response.url().startsWith(`${auth}/auth/v1/token?grant_type=refresh_token`) && response.ok());
      const markedStale = await page.evaluate(() => {
        const key = Object.keys(localStorage).find((name) => /^sb-.*-auth-token$/.test(name));
        if (!key) return false;
        const session = JSON.parse(localStorage.getItem(key)!);
        localStorage.setItem(key, JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) - 1 }));
        return true;
      });
      expect(markedStale).toBe(true);
      await page.reload();
      await renewed;
      await expect(page.getByRole("heading", { name: dashboard })).toBeVisible();
    } else {
      await page.reload();
      await expect(page.getByRole("heading", { name: dashboard })).toBeVisible();
    }

    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(`${app}/login`);
    await page.goto(`${app}/dashboard`);
    await expect(page).toHaveURL(`${app}/login`);
    expect(await page.evaluate(async () => (await fetch("/api/user/capabilities")).status)).toBe(401);
    await credentials(page, email, original.trim());
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("email or password is incorrect");
    await credentials(page, email, original);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { name: dashboard })).toBeVisible();
    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(`${app}/login`);

    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText("If the address can receive a reset link");
    const recovery = await mailLink(email, /reset/i);
    await page.goto(recovery);
    await expect(page.getByRole("heading", { name: "Create a new password" })).toBeVisible();
    await expect(page).toHaveURL(`${app}/auth/callback`);
    await page.getByLabel("New password", { exact: true }).fill(replacement);
    await page.getByLabel("Confirm new password", { exact: true }).fill(replacement);
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.getByRole("status")).toContainText("Password updated successfully.");
    await page.getByRole("link", { name: "Continue to Dashboard" }).click();
    await expect(page.getByRole("heading", { name: dashboard })).toBeVisible();
    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(`${app}/login`);
    for (const rejected of [original, replacement.trim()]) {
      await credentials(page, email, rejected);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.getByRole("status")).toContainText("email or password is incorrect");
    }
    await credentials(page, email, replacement);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { name: dashboard })).toBeVisible();

    // A stale or forged callback must not accept an existing session or follow next.
    await page.goto(`${app}/auth/callback?code=invalid&next=https://example.test&error_code=otp_expired`);
    await expect(page.getByRole("heading", { name: "Unable to finish sign-in" })).toBeVisible();
    await expect(page).toHaveURL(`${app}/auth/callback`);

    if (device === "desktop") {
      await page.route("**/api/user/capabilities", (route) => route.fulfill({ status: 401, json: {} }));
      await page.goto(`${app}/dashboard`);
      await expect(page.getByText("Your session expired.", { exact: false })).toBeVisible();
      await page.getByRole("link", { name: "Sign in again" }).click();
      await expect(page.getByRole("status")).toContainText("Your session expired");
    }
    expect(external).toEqual([]);
  });
}

test("Google entry points fall back to email and failed OAuth callbacks stay on SaaSScout", async ({ page }) => {
  const external: string[] = [];
  await page.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    if ([app, auth].includes(origin)) return route.continue();
    external.push(origin);
    return route.abort();
  });
  for (const path of ["/login", "/register"]) {
    const entry = await page.goto(`${app}${path}`);
    expect((await entry?.serverAddr())?.port).toBe(backendPort);
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page.getByRole("status")).toContainText("Google sign-in is unavailable");
    await expect(page.getByLabel("Email address")).toBeEnabled();
  }

  await page.route(`${auth}/auth/v1/settings`, (route) => route.fulfill({ json: { external: { google: true } } }));
  await page.route(`${auth}/auth/v1/authorize?**`, async (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get("provider")).toBe("google");
    expect(url.searchParams.get("redirect_to")).toBe(`${app}/auth/callback`);
    expect(url.searchParams.get("code_challenge")).toBeTruthy();
    await route.fulfill({
      status: 302,
      headers: { location: `${app}/auth/callback?error=access_denied&next=https://example.test` },
    });
  });
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(`${app}/auth/callback`);
  await expect(page.getByRole("heading", { name: "Unable to finish sign-in" })).toBeVisible();
  await page.getByRole("link", { name: "Back to sign-in" }).click();
  await expect(page.getByLabel("Email address")).toBeVisible();
  expect(external).toEqual([]);
});

test("recovery uses neutral messaging for unknown email and a delivery failure", async ({ page }) => {
  await page.route("**/*", (route) => [app, auth].includes(new URL(route.request().url()).origin)
    ? route.continue()
    : route.abort());
  const entry = await page.goto(`${app}/reset-password`);
  expect((await entry?.serverAddr())?.port).toBe(backendPort);
  const email = page.getByLabel("Email address");
  const send = page.getByRole("button", { name: "Send reset link" });
  await email.fill(`beta02-unknown-${randomUUID()}@example.test`);
  await send.click();
  const status = page.getByRole("status");
  await expect(status).toContainText("If the address can receive a reset link");

  let deliveryFailed = false;
  await page.route(`${auth}/auth/v1/recover?**`, (route) => {
    deliveryFailed = true;
    return route.fulfill({ status: 500, json: { code: "unexpected_failure", msg: "Email delivery failed" } });
  });
  await send.click();
  await expect(status).toContainText("If the address can receive a reset link");
  expect(deliveryFailed).toBe(true);
  await expect(status).not.toContainText("Email delivery failed");
});


test("a paid plan selection continues after a confirmation link opens in another tab", async ({ page, context }) => {
  const email = `billing-confirm-${randomUUID()}@example.test`;
  await page.goto(`${app}/register?plan=starter`);
  await expect(page.getByText("Review the Starter plan in Billing after signing in.")).toBeVisible();
  await credentials(page, email, randomUUID());
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Check your inbox for a confirmation link");
  const confirmation = await mailLink(email, /confirm/i);
  const confirming = await context.newPage();
  await confirming.goto(confirmation);
  await expect(confirming).toHaveURL(`${app}/billing?plan=starter`);
  await expect(confirming.getByRole("heading", { name: "Free plan" })).toBeVisible();
});
