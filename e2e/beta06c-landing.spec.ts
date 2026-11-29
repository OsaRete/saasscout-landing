import { devices, expect, test } from "@playwright/test";

const origins = {
  open: process.env.BETA06C_OPEN_BASE,
  closed: process.env.BETA06C_CLOSED_BASE,
  unavailable: process.env.BETA06C_UNAVAILABLE_BASE,
};

test.use({ launchOptions: { executablePath: process.env.BETA_ACCEPTANCE_CHROMIUM }, serviceWorkers: "block" });

for (const [state, base] of Object.entries(origins)) {
  for (const mobile of [false, true]) {
    test(`${state} landing on ${mobile ? "Pixel 5" : "desktop"}`, async ({ page }) => {
      test.skip(!base, "Requires an isolated local landing acceptance origin");
      const origin = new URL(base!).origin;
      expect(["localhost", "127.0.0.1"]).toContain(new URL(origin).hostname);
      await page.setViewportSize(mobile ? devices["Pixel 5"].viewport : { width: 1440, height: 1000 });
      const blocked: string[] = [];
      await page.route("**/*", (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === origin && ["GET", "HEAD", "OPTIONS"].includes(request.method())) return route.continue();
        blocked.push(request.method() + " " + url.origin);
        return route.abort();
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(origin);
      await expect(page.getByRole("heading", { name: "From idea to product. We do it for you." })).toBeVisible();
      await expect(page.getByText("Discover market opportunities, research and validate your ideas, and let us build your digital product.")).toBeVisible();
      await expect(page.getByText("Professional development services are quoted separately.")).toBeVisible();
      await expect(page.getByText(/contracted and delivered outside the app/)).toBeVisible();

      await expect(page.locator("figure")).toHaveCount(1);
      await expect(page.locator("figure")).toContainText("Illustrative workflow");
      await expect(page.getByRole("button", { name: /Go to slide/ })).toHaveCount(0);
      await expect(page.locator("img[src*='hero-']")).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText(/24\/7|25K\+|2\.4K\+|Market Demand 8\.6|Each opportunity is scored|Already invited/);
      await expect(page.locator("#how-it-works h3")).toHaveText(["Discovery", "Scan", "Weekly Intelligence", "Validation"]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

      await page.getByRole("link", { name: "View illustrative examples" }).click();
      await expect(page).toHaveURL(origin + "/#examples");
      await expect(page.locator("#examples h2")).toBeInViewport();
      await expect(page.getByText("Illustrative example", { exact: true })).toHaveCount(3);
      await expect(page.getByText("Pricing hypothesis to test:", { exact: true })).toHaveCount(3);
      await expect(page.locator("#examples")).not.toContainText(/\d+(\.\d+)?\/10/);

      if (!mobile) {
        for (const [label, fragment] of [["How it works", "how-it-works"], ["Signals", "signals"], ["Clarity", "clarity"], ["Beta", "join-beta"]]) {
          await page.getByRole("navigation").getByRole("link", { name: label, exact: true }).click();
          await expect(page).toHaveURL(origin + "/#" + fragment);
          await expect(page.locator("#" + fragment + " h2")).toBeInViewport();
        }
      }

      await page.goto(origin);
      const beta = page.locator("#join-beta");
      await expect(beta).toContainText("up to three Scan attempts and three Discovery attempts per UTC month");
      await expect(beta).toContainText("Already have an account? Sign in.");
      const header = page.getByRole("navigation");
      if (state === "open") {
        await expect(beta).toContainText("No invitation is required.");
        await header.getByRole("link", { name: "Join the Free Beta" }).click();
      } else {
        await expect(page.getByRole("link", { name: "Join the Free Beta" })).toHaveCount(0);
        await header.getByRole("link", { name: "Beta access" }).click();
        await expect(page).toHaveURL(origin + "/#join-beta");
        await expect(beta.getByRole("heading")).toBeInViewport();
        await expect(beta).toContainText(state === "closed"
          ? "Workspace access requires existing Beta access."
          : "Beta availability is temporarily unavailable.");
        await beta.getByRole("link", { name: "Create an account" }).click();
      }
      await expect(page).toHaveURL(origin + "/register");
      await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
      if (state === "closed") {
        await expect(page.getByText(/you’ll need an active invitation to enter the workspace/)).toBeVisible();
      }

      await page.goto(origin + "/#join-beta");
      await beta.getByRole("link", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(origin + "/login");
      await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();

      await page.goto(origin);
      const footer = page.locator("footer");
      await expect(footer.getByRole("link", { name: "Contact", exact: true })).toHaveAttribute("href", "mailto:contact@trysaasscout.com");
      for (const [label, path, intro] of [
        ["Privacy", "privacy", "This policy applies to SaaSScout accounts, research, and Validation participation."],
        ["Terms", "terms", "SaaSScout is a beta research and validation service."],
      ]) {
        await footer.getByRole("link", { name: label, exact: true }).click();
        await expect(page).toHaveURL(origin + "/" + path);
        await expect(page.getByText(intro, { exact: false })).toBeVisible();
        await page.getByRole("link", { name: /Back to SaaSScout/ }).click();
      }
      expect(errors).toEqual([]);
      expect(blocked).toEqual([]);
    });
  }
}
