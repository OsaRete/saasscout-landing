import { devices, expect, test } from "@playwright/test";
import { getScanDiscoveryContext, runScanServerOrchestration } from "../lib/scan/server-orchestration";
import { fixtureBackend, fixtureReference, fixtureScanConfig, fixtureScanId, fixtureToken, fixtureUser,
  founderResearch, insufficientFixtureEdition, installWeeklyScanFixture } from "../tests/support/weekly-scan-fixture";

const base = process.env.WEEKLY_SCAN_UI_BASE;
test.skip(!base, "Run against an isolated loopback build with the Weekly Scan fixture backend");
test.use({ launchOptions: { executablePath: process.env.WEEKLY_SCAN_CHROMIUM }, serviceWorkers: "block" });

for (const mobile of [false, true]) {
  test(`${mobile ? "mobile" : "desktop"} previews admitted Weekly groups and submits only on founder action`, async ({ browser }) => {
    const context = await browser.newContext({ ...devices[mobile ? "Pixel 5" : "Desktop Chrome"], serviceWorkers: "block" });
    const page = await context.newPage();
    const app = new URL(base!).origin;
    expect(new URL(app).hostname).toBe("127.0.0.1");
    expect(new URL(app).port).not.toBe("3000");
    const fixture = installWeeklyScanFixture();
    const submissions: { groups: number; linked: string | null; initialEvidence: FormDataEntryValue | null }[] = [];
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.name));
    try {
      await page.addInitScript(({ user, token }) => {
        localStorage.setItem("sb-127-auth-token", JSON.stringify({
          user, access_token: token, refresh_token: "fixture-refresh",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        }));
      }, { user: fixtureUser, token: fixtureToken });

      await page.route("**/*", async (route) => {
        const browserRequest = route.request();
        const url = new URL(browserRequest.url());
        if (url.origin === fixtureBackend) {
          const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
          if (browserRequest.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
          if (url.pathname === "/auth/v1/user") return route.fulfill({ headers, json: fixtureUser });
          const data = url.pathname === "/rest/v1/user_profiles" ? [{ plan: "free", scan_limit: 3, scans_used: 0 }] : [];
          return route.fulfill({ headers, json: data });
        }
        if (url.origin !== app) return route.abort();
        if (url.pathname === "/api/user/capabilities") {
          return route.fulfill({ json: { capabilities: { scansThisMonth: 0 } } });
        }
        if (url.pathname !== "/api/scan/workflow") return route.continue();

        const method = browserRequest.method();
        const request = new Request(url, {
          method, headers: browserRequest.headers(),
          ...(method === "POST" ? { body: new Uint8Array(browserRequest.postDataBuffer()!) } : {}),
        });
        const response = method === "POST"
          ? await runScanServerOrchestration(request.clone(), fixtureScanConfig)
          : await getScanDiscoveryContext(request);
        const payload = await response.json();
        if (method === "POST") {
          const form = await request.formData();
          expect([...form.keys()].sort()).toEqual(form.has("pastedEvidence")
            ? ["intent", "pastedEvidence", "weeklyOpportunity"] : ["intent", "weeklyOpportunity"]);
          submissions.push({ groups: payload.workflow?.evidenceSummary.independentSourceCount,
            linked: String(form.get("weeklyOpportunity")), initialEvidence: form.get("pastedEvidence") });
        }
        return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), json: payload });
      });

      const scan = app + "/scan?" + new URLSearchParams({ weeklyOpportunity: fixtureReference });
      const run = page.getByRole("button", { name: "Find Opportunities" });
      await page.goto(scan);
      await expect(page.getByText(/2 groups of original Weekly excerpts.*Independence across groups may be uncertain/)).toBeVisible();
      await expect(page.getByLabel("Market / Niche", { exact: true })).toHaveValue("Invoice reconciliation");
      await expect(page.getByLabel("Target audience", { exact: true })).toHaveValue("Invoice reconciliation teams");
      await expect(page.getByPlaceholder("Global, US, Brazil, LatAm...")).toHaveValue("");
      await expect(page.locator("textarea")).toHaveValue("");
      await expect(page.getByRole("link", { name: "Review Weekly source excerpts" })).toHaveAttribute("href", /#weekly-evidence$/);
      expect(fixture.counters).toEqual({ accepted: 0, claim: 0, reserve: 0, dispatch: 0, finish: 0, models: 0, events: 0 });
      await run.click();
      await expect(page).toHaveURL(app + "/results?scanId=" + fixtureScanId);
      expect(submissions[0]).toEqual({ groups: 2, linked: fixtureReference, initialEvidence: null });
      expect(fixture.persisted?.evidence.flatMap((item) => item.weeklySources ?? [])).toHaveLength(3);

      fixture.edition = insufficientFixtureEdition();
      await page.goto(scan);
      await expect(page.getByText("No Weekly excerpts meet Scan’s evidence requirements. Add original research to run the Scan.")).toBeVisible();
      await expect(run).toBeDisabled();
      expect(fixture.counters.accepted).toBe(1);
      await page.locator("textarea").fill(founderResearch);
      await run.click();
      await expect(page).toHaveURL(app + "/results?scanId=" + fixtureScanId);
      expect(submissions[1]).toEqual({ groups: 1, linked: fixtureReference, initialEvidence: founderResearch });
      expect(pageErrors).toEqual([]);
    } finally {
      try {
        await context.close();
      } finally {
        fixture.restore();
      }
    }
  });
}
