import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { commercialIntentTemplate } from "../lib/validation/commercial-intent";
import { externalMvpTemplate } from "../lib/validation/external-mvp";
import { LANDING_CONSENT } from "../lib/validation/landing-pages";
import { prototypeTemplate } from "../lib/validation/prototypes";
import { checkParticipantReceipt } from "./beta04-participant-support";

// Next emits localhost as its request origin when bound to loopback.
const app = "http://localhost:3100";
const backend = "http://127.0.0.1:56321";
test.use({ launchOptions: { executablePath: process.env.BETA_ACCEPTANCE_CHROMIUM,
  args: process.env.BETA04_DISPOSABLE_BROWSER === "1"
    ? ["--disable-background-networking", "--proxy-server=http://127.0.0.1:1", "--proxy-bypass-list=localhost;127.0.0.1"] : [],
  },
  viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
test.skip(process.env.BETA_ACCEPTANCE_BROWSER !== "1", "Run via the owned disposable fixture launcher");

async function fixture(page: Page, family: string) {
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe(backend);
  const options = { auth: { autoRefreshToken: false, persistSession: false } };
  const admin = createClient(backend, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
  async function founder() {
    const email = `validation-${randomUUID()}@example.test`;
    const password = randomUUID();
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    expect(created.error).toBeNull();
    const client = createClient(backend, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, options);
    const login = await client.auth.signInWithPassword({ email, password });
    expect(login.error).toBeNull();
    return { id: created.data.user!.id, email, password, client, headers: { Authorization: `Bearer ${login.data.session!.access_token}` } };
  }
  const owner = await founder();
  const stranger = await founder();
  const external: string[] = [];
  page.on("request", (request) => {
    const origin = new URL(request.url()).origin;
    if (origin !== app && origin !== backend) external.push(origin);
  });
  await page.route("**/*", (route) =>
    [app, backend].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort(),
  );
  async function study(ownerId: string) {
    const founder = ownerId === owner.id ? owner : stranger;
    async function command(path: string, data: Record<string, unknown>) {
      const response = await page.request.post(`${app}/api/validation/${path}`, {
        headers: founder.headers, data, maxRedirects: 0,
      });
      // A successful API call also verifies these founder actions require no internal grant.
      expect(response.status()).toBe(200);
      return (await response.json()).data;
    }
    const subject = await command("subjects", {
      creationOrigin: "user_entered", label: "Disposable validation study", contextSnapshot: {},
    });
    const hypothesis = await command(`subjects/${subject.id}/hypotheses`, {
      targetSegment: "Operators", problemClaim: "Operators report slow weekly reconciliation",
      expectedObservableBehavior: "Manually compare two spreadsheets",
      supportCriteria: ["Repeats the task weekly"], contradictionCriteria: ["The task is fully automated"],
      inconclusiveCriteria: ["Has not handled reports"], scope: { included: [], excluded: [] },
    });
    const experiment = await command(`subjects/${subject.id}/experiments`, {
      hypothesisVersionId: hypothesis.version.id, family,
      targetAudience: ["Operators"], collectionMethod: "Private acceptance fixture", designSnapshot: {},
      screeningCriteria: [], consentPrivacyMode: family === "customer_interview" ? "anonymous_notes" : "identified_with_explicit_consent",
    });
    const versionId: string = experiment.version.id;
    for (const [from, to] of [["draft", "ready"], ["ready", "running"]]) {
      await command(`experiment-versions/${versionId}/transition`, {
        expectedLifecycle: from, targetLifecycle: to,
      });
    }
    return { subjectId: subject.id as string, versionId };
  }
  return { admin, owner, stranger, ...await study(owner.id), external, study };
}

const landing = {
  template: "spotlight", headline: "Disposable Reporting Waitlist", description: "Share research interest in reporting.",
  benefits: ["Save reporting time"], cta: "Join the waitlist", visual: "", consent: LANDING_CONSENT, minimumVisitors: 100, targetRate: 10,
};
const prototype = prototypeTemplate("workflow");
const externalMvp = { ...externalMvpTemplate(), url: "https://example.com/try" };
const commercial = commercialIntentTemplate();

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${app}/login`);
  await page.getByPlaceholder("Email address").fill(user.email);
  await page.getByPlaceholder("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(`${app}/dashboard`);
}

test("Free founders create independent studies and follow authorized Scan and Discovery context", async ({ page }) => {
  test.setTimeout(90000);
  const { admin, owner, stranger, external } = await fixture(page, "customer_interview");
  const capabilities = await page.request.get(`${app}/api/user/capabilities`, { headers: owner.headers });
  expect(capabilities.status()).toBe(200);
  expect((await capabilities.json()).capabilities).toMatchObject({
    role: null, isInternalTester: false, isOwnerAdministrator: false, unlimitedScans: false,
  });
  const scanId = randomUUID();
  const runId = randomUUID();
  const problemId = randomUUID();
  const scanLabel = "Synthetic market for schedule reconciliation";
  const problemLabel = "Synthetic Discovery private report";
  expect((await admin.from("scan").insert({ id: scanId, user_id: owner.id, market: scanLabel, status: "completed" })).error).toBeNull();
  expect((await admin.from("opportunity_discoveries").insert({ id: runId, user_id: owner.id, summary: "Historical synthetic Discovery", status: "completed" })).error).toBeNull();
  expect((await admin.from("discovered_problems").insert({
    id: problemId, discovery_id: runId, user_id: owner.id, problem_title: problemLabel,
    problem_summary: "Synthetic private derived summary.",
  })).error).toBeNull();

  await signIn(page, owner);
  for (const source of [
    { url: `${app}/results?scanId=${scanId}`, link: "Validate a hypothesis from this scan", label: scanLabel, type: "scan", id: scanId, back: "Back to source Scan" },
    { url: `${app}/discover?problemId=${problemId}`, link: "Validate this problem", label: problemLabel, type: "discover", id: problemId, back: "Back to source Discovery" },
  ]) {
    await page.goto(source.url);
    await page.getByRole("link", { name: source.link }).click();
    await expect(page).toHaveURL(`${app}/validation/new?sourceType=${source.type}&sourceId=${source.id}`);
    await expect(page.getByLabel("Idea / validation label")).toHaveValue(source.label);
    await page.getByRole("button", { name: "Create validation" }).click();
    await expect(page.getByRole("heading", { name: source.label })).toBeVisible();
    await expect(page.getByRole("link", { name: source.back })).toHaveAttribute("href", new RegExp(source.id));
    const studyId = new URL(page.url()).pathname.split("/").pop();
    const read = await page.request.get(`${app}/api/validation/subjects/${studyId}`, { headers: owner.headers });
    const { data } = await read.json();
    expect(data.observations).toEqual([]);
    expect(data.links).toEqual([expect.objectContaining({ source_type: source.type, source_row_id: source.id })]);
    const foreignSource = await page.request.get(`${app}/api/validation/sources?type=${source.type}&id=${source.id}`, { headers: stranger.headers });
    expect(foreignSource.status()).toBe(404);
    expect(await foreignSource.text()).not.toContain(source.label);
    const foreignCreate = await page.request.post(`${app}/api/validation/subjects`, {
      headers: stranger.headers,
      data: { creationOrigin: source.type, label: "Disallowed association", provenance: { sourceType: source.type, sourceRowId: source.id } },
    });
    expect(foreignCreate.status()).toBe(404);
  }
  await page.goto(`${app}/validation/new?method=customer_interview&label=IgnoreThis`);
  await expect(page.getByLabel("Idea / validation label")).toHaveValue("");
  await page.getByLabel("Idea / validation label").fill("Synthetic independent billing study");
  await page.getByRole("button", { name: "Create validation" }).click();
  await expect(page.getByRole("heading", { name: "Synthetic independent billing study" })).toBeVisible();
  const independent = page.url();
  expect(new URL(independent).search).toBe("?method=customer_interview");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.evaluate(() => localStorage.clear());
  await signIn(page, stranger);
  await page.goto(independent);
  await expect(page.getByText("This validation workspace was not found or is not available to you.")).toBeVisible();
  expect(await page.getByText("Synthetic independent billing study").count()).toBe(0);
  expect(external).toEqual([]);
});

test("concurrent authoring respects a per-founder budget and account admission", async ({ page }) => {
  test.setTimeout(60000);
  const { admin, owner, stranger, subjectId, versionId } = await fixture(page, "customer_interview");
  const hour = new Date();
  if (hour.getUTCMinutes() === 59 && hour.getUTCSeconds() >= 55) {
    const nextWindow = new Date(hour);
    nextWindow.setUTCMinutes(60, 0, 0);
    // Reserve the last slot after a possible boundary to keep the assertion deterministic.
    await new Promise((resolve) => setTimeout(resolve, nextWindow.getTime() - Date.now() + 100));
    hour.setTime(Date.now());
  }
  hour.setUTCMinutes(0, 0, 0);
  expect((await admin.from("validation_owner_write_budget").upsert({
    owner_id: owner.id, commands: 179, window_started_at: hour.toISOString(),
  })).error).toBeNull();
  const subjects = `${app}/api/validation/subjects`;
  const counts = await Promise.all(Array.from({ length: 8 }, () => page.request.post(subjects, {
    headers: owner.headers,
    data: { creationOrigin: "user_entered", label: "Concurrent fixture creation", contextSnapshot: {} },
  })));
  expect(counts.map((response) => response.status()).sort()).toEqual([200, 429, 429, 429, 429, 429, 429, 429]);
  expect((await page.request.get(`${subjects}/${subjectId}`, { headers: owner.headers })).status()).toBe(200);
  expect((await page.request.post(`${app}/api/validation/experiment-versions/${versionId}/transition`, {
    headers: owner.headers, data: { expectedLifecycle: "running", targetLifecycle: "completed" },
  })).status()).toBe(200);
  expect((await page.request.get(subjects)).status()).toBe(401);
  for (const restrictions of [
    { account_suspended: true, deletion_requested_at: null },
    { account_suspended: false, deletion_requested_at: new Date().toISOString() },
  ]) {
    expect((await admin.from("application_user_access").upsert({
      user_id: stranger.id, access_role: "beta_member", ...restrictions,
    })).error).toBeNull();
    expect((await page.request.get(subjects, { headers: stranger.headers })).status()).toBe(403);
  }
});

const publicMethods = [
  { family: "landing_waitlist", endpoint: "landing-pages", table: "landing", title: landing.headline, content: landing, success: "Thank you. Your interest has been recorded." },
  { family: "interactive_prototype", endpoint: "prototypes", table: "prototype", title: prototype.title, content: prototype, success: "Thank you for your feedback." },
  { family: "external_mvp", endpoint: "external-mvp", table: "external_mvp", title: externalMvp.title, content: externalMvp, success: "Thank you for your feedback." },
  { family: "commercial_intent", endpoint: "commercial-intent", table: "commercial_intent", title: commercial.title, content: commercial, success: "Thank you for your response." },
] as const;

for (const method of publicMethods) {
  test(`${method.family} publishes, persists consented feedback and closes`, async ({ page }) => {
    test.setTimeout(60_000);
    const { admin, owner, stranger, subjectId, versionId, external } = await fixture(page, method.family);
    await page.goto(`${app}/login`);
    await page.getByPlaceholder("Email address").fill(owner.email);
    await page.getByPlaceholder("Password", { exact: true }).fill(owner.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(`${app}/dashboard`);
    const workspace = `${app}/validation/${subjectId}`;
    await page.goto(workspace);
    const field = {
      landing: "Headline", prototype: "Prototype name",
      external_mvp: "External MVP URL", commercial_intent: "Offer title",
    }[method.table];
    const authoredValue = method.table === "external_mvp" ? externalMvp.url : method.title;
    const input = () => page.getByLabel(field);
    if (method.table === "landing") {
      await page.getByLabel("CTA label").fill(landing.cta);
      await page.getByLabel("Description", { exact: true }).fill(landing.description);
      await page.getByLabel("Benefits (up to five, one per line)").fill(landing.benefits[0]);
    }
    await input().fill(method.table === "prototype" || method.table === "commercial_intent"
      ? `${authoredValue} updated` : authoredValue);
    const savedValue = await input().inputValue();
    const saveResponse = page.waitForResponse((response) => response.url().endsWith(`/${versionId}/save`));
    await page.getByRole("button", { name: method.table === "landing" ? "Save draft" : "Save revision", exact: true }).click();
    expect((await saveResponse).status()).toBe(200);
    await page.reload();
    await expect(input()).toHaveValue(savedValue);
    if (method.table === "commercial_intent") await page.getByRole("button", { name: "Preview", exact: true }).click();
    const publicationResponse = page.waitForResponse((response) => response.url().endsWith(`/${versionId}/publish`));
    await page.getByRole("button", { name: method.table === "landing" ? "Publish" : "Publish private link", exact: true }).click();
    const publish = await publicationResponse;
    expect(publish.status(), await publish.text()).toBe(200);
    const { data: published } = await publish.json();
    // Keep the participant on a separate browser session from the study owner.
    await page.evaluate(() => localStorage.clear());
    await page.context().clearCookies();
    const resource = `${app}/api/validation/${method.endpoint}/${versionId}`;
    const post = (action: string, data: unknown) => page.request.post(`${resource}/${action}`, { headers: owner.headers, data, maxRedirects: 0 });
    expect(published.publicPath).toMatch(/^\/validation\/[a-z-]+\/[A-Za-z0-9_-]+$/);
    const denied = await page.request.get(resource, { headers: stranger.headers, maxRedirects: 0 });
    expect(denied.status()).toBe(404);
    expect((await page.request.get(resource, { maxRedirects: 0 })).status()).toBe(401);
    expect((await page.request.post(`${resource}/unpublish`, { headers: stranger.headers, data: { revision: 1 } })).status()).toBe(404);

    await page.goto(`${app}${published.publicPath}`);
    await expect(page.getByRole("heading", { name: method.table === "prototype" || method.table === "commercial_intent" ? savedValue : method.title })).toBeVisible();
    const count = () => admin.from(`validation_${method.table}_submissions`)
      .select("id,publication_id,owner_id").eq("owner_id", owner.id);
    expect(await count()).toMatchObject({ error: null, data: [] });
    const url = published.publicPath.replace("/validation/", "/api/public/validation/");
    let requestNumber = 0;
    let committedBody: string | null = null;
    await page.route(`${app}${url}/submit`, async (route) => {
      requestNumber += 1;
      if (requestNumber === 1 && (method.table === "external_mvp" || method.table === "commercial_intent")) {
        const rejected = await route.fetch({ postData: { ...route.request().postDataJSON(), email: "invalid-email" }, maxRedirects: 0 });
        expect(rejected.status()).toBe(400);
        expect(await rejected.json()).toMatchObject({ error: { submissionRejected: true } });
        expect(await count()).toMatchObject({ error: null, data: [] });
        await route.fulfill({ response: rejected });
        return;
      }
      if (committedBody !== null) {
        expect(route.request().postData()).toBe(committedBody);
        await route.continue();
        return;
      }
      if (method.table === "landing" || method.table === "prototype") {
        const cookie = (await page.context().cookies(`${app}${url}/submit`))
          .find((value) => value.name.startsWith(method.table === "landing" ? "vl_" : "vp_"));
        expect(cookie).toBeDefined();
        const tampered = await route.fetch({ headers: {
          ...await route.request().allHeaders(), cookie: `${cookie!.name}=${cookie!.value.slice(0, -1)}${cookie!.value.endsWith("0") ? "1" : "0"}`,
        }, maxRedirects: 0 });
        expect(tampered.status()).toBe(400);
        expect(await count()).toMatchObject({ error: null, data: [] });
      }
      const committed = await route.fetch({ maxRedirects: 0 });
      expect(committed.status()).toBe(200);
      expect((await count()).data).toHaveLength(1);
      if (method.table === "landing") {
        const duplicate = await route.fetch({ maxRedirects: 0 });
        expect(duplicate.status()).toBe(200);
        expect((await count()).data).toHaveLength(1);
        await route.fulfill({ response: duplicate });
      } else {
        committedBody = route.request().postData();
        await route.abort("failed");
      }
    });
    if (method.table === "landing") {
      const send = page.getByRole("button", { name: landing.cta });
      await expect(send).toBeDisabled();
      await page.getByLabel("Email address").fill("waitlist@example.test");
      await page.getByRole("checkbox").check();
      await expect(send).toBeEnabled();
      await send.click();
    } else if (method.table === "prototype") {
      const explore = page.getByRole("button", { name: "Explore prototype" });
      await expect(explore).toBeDisabled();
      await page.getByRole("checkbox").check();
      await explore.click();
      await page.getByRole("button", { name: "Get started" }).click();
      await page.getByRole("button", { name: "Confirm", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Task complete" })).toBeVisible();
      await page.getByLabel("Could you complete the task?").selectOption("partly");
      await page.getByLabel("What worked, what was confusing, and what would you change?").fill("The next step was unclear.");
      await page.getByRole("button", { name: "Send feedback" }).click();
    } else {
      const isMvp = method.table === "external_mvp";
      if (isMvp) {
        await expect(page.getByRole("link", { name: /Open external MVP/ })).toHaveAttribute("href", externalMvp.url);
        await page.getByLabel("Did you complete the task? (self-reported)").selectOption("not_tried");
      } else {
        await expect(page.getByText(/No purchase, payment, reservation/)).toBeVisible();
        await page.getByLabel("Your nonbinding response").selectOption("interested");
      }
      for (const question of method.content.questions) {
        await page.getByLabel(question, { exact: true }).fill("The manual process already works.");
      }
      const send = page.getByRole("button", { name: isMvp ? "Send feedback" : "Submit nonbinding response" });
      await expect(send).toBeDisabled();
      await page.getByLabel(method.content.consent, { exact: true }).check();
      await page.getByLabel("Email for follow-up (optional)").fill("participant@example.test");
      await expect(send).toBeDisabled();
      await page.getByRole("checkbox", { name: /I agree to share my email/ }).check();
      await expect(send).toBeEnabled();
      await send.click();
      await expect(page.getByText("Please correct your response and submit again.", { exact: true })).toBeVisible();
      await page.getByLabel("Email for follow-up (optional)").fill("participant-corrected@example.test");
      await send.click();
    }
    if (method.table !== "landing") {
      await page.getByRole("button", { name: "Retry same response" }).click();
    }
    await expect(page.getByText(method.success, { exact: true })).toBeVisible();
    const eraseResponse = method.table !== "landing" && process.env.BETA04_DISPOSABLE_BROWSER === "1"
      ? await checkParticipantReceipt(page, published.publicPath, JSON.parse(committedBody!).requestId)
      : undefined;
    if (method.table === "prototype" && eraseResponse) {
      const repeated = await page.request.post(`${app}${url}/submit`, {
        headers: { Origin: app },
        data: { ...JSON.parse(committedBody!), requestId: randomUUID() },
      });
      expect(repeated.status()).toBe(200);
      expect((await repeated.json()).data).toEqual({ accepted: true, receiptConfirmed: false });
    }
    const rows = await count();
    expect(rows).toMatchObject({ error: null, data: [{ owner_id: owner.id, publication_id: published.publication.id }] });
    const foreignResults = await stranger.client.from(`validation_${method.table}_submissions`).select("id").eq("id", rows.data![0].id);
    expect(foreignResults.data ?? []).toEqual([]);
    const ownerResults = await page.request.get(resource, { headers: owner.headers, maxRedirects: 0 });
    expect(ownerResults.status()).toBe(200);
    const accepted = (await ownerResults.json()).data;
    expect(accepted.submissions).toHaveLength(1);
    if (method.table !== "landing") expect(accepted.submissions[0].revision).toBe(published.publication.revision);
    if (method.table === "prototype") expect(accepted.submissions[0].outcome).toBe("partly");
    if (method.table === "external_mvp") expect(accepted.submissions[0].outcome).toBe("not_tried");
    if (method.table === "commercial_intent") expect(accepted.submissions[0].outcome).toBe("interested");
    const publicResults = await page.request.get(`${app}${url}`);
    expect(publicResults.status()).toBe(200);
    expect((await publicResults.json()).data).not.toHaveProperty("submissions");
    if (method.table === "landing") {
      expect((await post("unpublish", { revision: 1 })).status()).toBe(200);
      const remove = await post("remove", { revision: 1, submissionId: rows.data![0].id });
      expect(remove.status(), await remove.text()).toBe(200);
      expect(await count()).toMatchObject({ error: null, data: [] });
    }
    if (method.table === "external_mvp" || method.table === "commercial_intent") {
      const details = () => admin.from(`validation_${method.table}_submissions`)
        .select("payload,email,contact_removed").eq("id", rows.data![0].id).single();
      const before = await details();
      expect(before).toMatchObject({ error: null, data: { email: "participant-corrected@example.test", contact_removed: false } });
      const remove = await post("remove", { revision: 1, submissionId: rows.data![0].id });
      expect(remove.status(), await remove.text()).toBe(200);
      expect(await details()).toMatchObject({ error: null, data: { email: null, contact_removed: true, payload: before.data!.payload } });
    }
    if (method.table !== "landing") {
      expect((await post("unpublish", { revision: 1 })).status()).toBe(200);
      expect(await count()).toMatchObject({ error: null, data: rows.data });
    }
    if (eraseResponse) {
      eraseResponse();
      expect(await count()).toMatchObject({ error: null, data: [] });
      const history = await page.request.get(resource, { headers: owner.headers });
      expect((await history.json()).data.submissions).toEqual([]);
    }
    await page.reload();
    await expect(page.getByText(/closed or unavailable|This page is unavailable/).first()).toBeVisible();
    expect(external).toEqual([]);
  });
}

test("interview plan, private observations and explicit polarity persist across reload", async ({ page }) => {
  test.setTimeout(75_000);
  const { admin, owner, stranger, subjectId, versionId, external, study } = await fixture(page, "customer_interview");
  await page.goto(`${app}/login`);
  await page.getByPlaceholder("Email address").fill(owner.email);
  await page.getByPlaceholder("Password", { exact: true }).fill(owner.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(`${app}/dashboard`);
  await page.goto(`${app}/validation/${subjectId}`);
  await page.getByLabel(/Primary questions/).fill("How did you complete last week's report?");
  await page.getByRole("button", { name: "Save plan version" }).click();
  await expect(page.getByText("Interview plan saved.")).toBeVisible();
  await page.getByLabel(/Optional research alias/).fill("Operator A");
  await page.getByRole("button", { name: "Create participant" }).click();
  await expect(page.getByText("Participant created and selected.")).toBeVisible();
  await page.getByRole("button", { name: "Create interview" }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  const notes = "Synthetic working note: ask about the exception workflow.";
  await page.getByText("Private working notes", { exact: true }).click();
  await page.getByLabel(/Bounded working notes/).fill(notes);
  await page.getByRole("button", { name: "Save working notes" }).click();
  await expect(page.getByText("Interview notes saved.")).toBeVisible();
  await page.reload();
  await page.getByText("Private working notes", { exact: true }).click();
  await expect(page.getByLabel(/Bounded working notes/)).toHaveValue(notes);
  for (const [polarity, content] of [
    ["supporting", "Two spreadsheets were reconciled manually every Friday."],
    ["contradicting", "Another team generates the entire report automatically."],
    ["mixed", "Manual approval remains but collection is automated."],
  ]) {
    await page.getByLabel(/Private observation content/).fill(content);
    await page.getByLabel("Optional classification").selectOption(polarity);
    if (polarity === "supporting") await page.getByLabel("Planned question (optional)").selectOption("1");
    await page.getByRole("button", { name: "Record immutable observation" }).click();
    await expect(page.getByText("Observation recorded. The form is ready for new evidence.")).toBeVisible();
  }
  await page.getByRole("button", { name: "Complete interview" }).click();
  await expect(page.getByText("Interview completed.")).toBeVisible();
  const session = await admin.from("validation_interview_sessions").select("id,status,participant_id,interview_plan_version_id")
    .eq("experiment_version_id", versionId).single();
  expect(session).toMatchObject({ error: null, data: { status: "completed", participant_id: expect.any(String), interview_plan_version_id: expect.any(String) } });
  expect(await admin.from("validation_interview_plan_versions").select("questions")
    .eq("id", session.data!.interview_plan_version_id).single())
    .toMatchObject({ error: null, data: { questions: [{ prompt: "How did you complete last week's report?" }] } });
  const observations = await admin.from("validation_evidence_observations").select("id,observation_content").eq("interview_session_id", session.data!.id);
  expect(observations.error).toBeNull();
  expect(observations.data).toHaveLength(3);
  const attribution = { planVersionId: session.data!.interview_plan_version_id, position: 1 };
  expect(observations.data!.filter((row) => row.observation_content.questionAttribution))
    .toEqual([expect.objectContaining({ observation_content: expect.objectContaining({ questionAttribution: attribution }) })]);
  expect(observations.data!.filter((row) => !Object.hasOwn(row.observation_content, "questionAttribution"))).toHaveLength(2);
  const endpoint = `${app}/api/validation/interview-observations`;
  const data = { interviewSessionId: session.data!.id, category: "other", content: "Fixture rejection probe",
    observedAt: new Date().toISOString(), ingestionKey: randomUUID() };
  const foreignStudy = await study(stranger.id);
  const foreignPlan = await admin.rpc("validation_create_interview_plan", {
    p_owner_id: stranger.id, p_experiment_version_id: foreignStudy.versionId,
    p_questions: [{ prompt: "What happened in a different interview?" }],
  });
  expect(foreignPlan.error).toBeNull();
  for (const questionAttribution of [{ ...attribution, position: 2 }, { ...attribution, planVersionId: foreignPlan.data.id }]) {
    expect((await page.request.post(endpoint, { headers: owner.headers, data: { ...data, questionAttribution } })).status()).toBe(400);
  }
  expect((await page.request.post(endpoint, { headers: stranger.headers, data: { ...data, questionAttribution: attribution } })).status()).toBe(404);

  const classifications = await admin.from("validation_evidence_classifications").select("id,observation_id,polarity,supersedes_classification_id")
    .in("observation_id", observations.data!.map((row) => row.id));
  expect(classifications.error).toBeNull();
  expect(classifications.data?.map((row) => row.polarity).sort()).toEqual(["contradicting", "mixed", "supporting"]);
  const original = classifications.data!.find((row) => row.polarity === "supporting")!;
  for (const claim of [
    { classificationSource: "server_observed" },
    { authorityStatus: "suggested" },
    { participantVerified: true },
    { qualificationStatus: "qualified" },
  ]) {
    const denied = await page.request.post(`${app}/api/validation/classifications`, {
      headers: owner.headers,
      data: { observationId: original.observation_id, polarity: "neutral", ...claim },
    });
    expect(denied.status()).toBe(400);
  }
  const concurrent = await Promise.all(["neutral", "mixed"].map((polarity) =>
    page.request.post(`${app}/api/validation/classifications`, {
      headers: owner.headers,
      data: { observationId: original.observation_id, polarity },
    }),
  ));
  expect(concurrent.map((result) => result.status())).toEqual([409, 409]);
  const correction = await page.request.post(`${app}/api/validation/classifications`, {
    headers: owner.headers, data: { observationId: original.observation_id, polarity: "neutral",
      classificationSource: "user_supplied", authorityStatus: "authoritative", supersedesClassificationId: original.id },
  });
  expect(correction.status(), await correction.text()).toBe(200);
  const history = await admin.from("validation_evidence_classifications")
    .select("id,observation_id,polarity,supersedes_classification_id").eq("observation_id", original.observation_id);
  expect(history.error).toBeNull();
  expect(history.data).toHaveLength(2);
  expect(history.data).toEqual(expect.arrayContaining([original, expect.objectContaining({
    polarity: "neutral", supersedes_classification_id: original.id,
  })]));
  await page.reload();
  await expect(page.getByText("How did you complete last week's report?", { exact: true })).toBeVisible();
  await expect(page.getByText(/Planned question 1/)).toBeVisible();
  const originalObservation = page.getByRole("listitem").filter({ hasText: "Two spreadsheets were reconciled manually every Friday." });
  await expect(originalObservation.getByText(/supporting Founder interpretation.*Superseded/)).toBeVisible();
  await expect(originalObservation.getByText(/neutral Founder interpretation.*Correction/)).toBeVisible();
  await expect(page.getByText("Recorded observation · Manual approval remains but collection is automated.")).toBeVisible();
  await page.getByText("Private working notes", { exact: true }).click();
  await expect(page.getByText(notes)).toBeVisible();
  await expect(originalObservation).toHaveCount(1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(originalObservation).toHaveCount(1);
  await expect(originalObservation.getByText(/neutral Founder interpretation.*Correction/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  expect((await page.request.get(`${app}/api/validation/interviews/${session.data!.id}`, { headers: stranger.headers })).status()).toBe(404);
  const deniedNotes = await stranger.client.from("validation_interview_sessions").select("notes").eq("id", session.data!.id);
  expect(deniedNotes.error).not.toBeNull();
  const restricted = await page.request.get(`${app}/api/validation/subjects/${subjectId}`, { headers: stranger.headers });
  expect(restricted.status()).toBe(404);
  expect(external).toEqual([]);
});
