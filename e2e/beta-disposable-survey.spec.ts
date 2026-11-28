import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { checkParticipantReceipt } from "./beta04-participant-support";

const app = "http://127.0.0.1:3100";
const backend = "http://127.0.0.1:56321";
test.use({ launchOptions: { executablePath: process.env.BETA_ACCEPTANCE_CHROMIUM,
  args: process.env.BETA04_DISPOSABLE_BROWSER === "1"
    ? ["--disable-background-networking", "--proxy-server=http://127.0.0.1:1", "--proxy-bypass-list=localhost;127.0.0.1"] : [],
  },
  viewport: { width: 390, height: 844 }, serviceWorkers: "block" });

test("anonymous survey commits once after lost response, then owner revokes it", async ({ page }) => {
  test.skip(process.env.BETA_ACCEPTANCE_BROWSER !== "1", "Run via the owned disposable fixture launcher");
  test.setTimeout(60_000);
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe(backend);
  const options = { auth: { autoRefreshToken: false, persistSession: false } };
  const admin = createClient(backend, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
  const external: string[] = [];
  page.on("request", (request) => {
    const origin = new URL(request.url()).origin;
    if (origin !== app && origin !== backend) external.push(origin);
  });
  await page.route("**/*", (route) => [app, backend].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());

  async function founder() {
    const email = `survey-${randomUUID()}@example.test`;
    const password = randomUUID();
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    expect(created.error).toBeNull();
    const client = createClient(backend, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, options);
    const login = await client.auth.signInWithPassword({ email, password });
    expect(login.error).toBeNull();
    return { id: created.data.user!.id, email, password, headers: { Authorization: `Bearer ${login.data.session!.access_token}` } };
  }
  const owner = await founder();
  const other = await founder();
  const scope = { p_owner_id: owner.id };
  async function rpc(name: string, args: Record<string, unknown>) {
    const { data, error } = await admin.rpc(name, { ...scope, ...args });
    expect(error).toBeNull();
    return data;
  }
  const subject = await rpc("validation_create_subject", {
    p_creation_origin: "user_entered", p_label: "Disposable founder survey", p_context_snapshot: {},
  });
  const hypothesis = await rpc("validation_create_hypothesis", {
    p_subject_id: subject.id, p_target_segment: "Operators", p_problem_claim: "Reporting is slow",
    p_expected_observable_behavior: "Manual reconciliation", p_commercial_assumption: null,
    p_support_criteria: ["Repeats weekly"], p_contradiction_criteria: ["Automatic"],
    p_inconclusive_criteria: ["Unknown"], p_scope_included: [], p_scope_excluded: [],
  });
  const experiment = await rpc("validation_create_experiment", {
    p_subject_id: subject.id, p_hypothesis_version_id: hypothesis.version.id, p_family: "survey",
    p_target_audience: ["Operators"], p_collection_method: "Survey", p_design_snapshot: {},
    p_screening_criteria: [], p_consent_privacy_mode: "anonymous_notes",
  });
  for (const [from, to] of [["draft", "ready"], ["ready", "running"]]) {
    await rpc("validation_transition_experiment_version", {
      p_version_id: experiment.version.id, p_expected_lifecycle: from, p_target_lifecycle: to,
    });
  }
  const title = "Disposable reporting research";
  await page.goto(`${app}/login`);
  await page.getByPlaceholder("Email address").fill(owner.email);
  await page.getByPlaceholder("Password", { exact: true }).fill(owner.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(`${app}/dashboard`);
  await page.goto(`${app}/validation`);
  await expect(page.getByRole("heading", { name: "Validation Hub" })).toBeVisible();
  const picker = page.getByRole("region", { name: "Choose a validation method" });
  await expect(picker.getByRole("button", { name: /^Choose / })).toHaveCount(6);
  await expect(picker.getByRole("button", { name: /^Choose /, disabled: true })).toHaveCount(0);
  await page.goto(`${app}/validation/${subject.id}`);
  await page.getByLabel("Participant-facing title").fill(title);
  await page.getByLabel("Research purpose").fill("Understand reporting");
  const questions = [
    { prompt: "What happened?", type: "short_text" },
    { prompt: "Describe it", type: "long_text" },
    { prompt: "How many hours?", type: "number" },
    { prompt: "How often?", type: "single_choice", options: ["Weekly", "Monthly"] },
    { prompt: "What tools?", type: "multiple_choice", options: ["Spreadsheet", "Email"] },
  ];
  for (const [i, question] of questions.entries()) {
    await page.getByRole("button", { name: "Add question" }).click();
    await page.getByLabel(`Question ${i + 1}`, { exact: true }).fill(question.prompt);
    await page.getByLabel(`Question ${i + 1} type`).selectOption(question.type);
    for (const [j, option] of (question.options || []).entries()) {
      await page.getByLabel(`Question ${i + 1} option ${j + 1}`).fill(option);
    }
    await page.getByRole("checkbox", { name: "Required", exact: true }).nth(i).check();
  }
  await page.getByLabel("Question 3 minimum (optional)").fill("0");
  await page.getByLabel("Question 3 maximum (optional)").fill("5");
  const save = page.waitForResponse((response) => response.url().endsWith("/api/validation/survey-plans"));
  await page.getByRole("button", { name: "Save immutable plan" }).click();
  expect((await save).status()).toBe(200);
  await page.reload();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await page.getByText("Preview questionnaire").click();
  await expect(page.getByText("Maximum 5")).toBeVisible();
  const publicationResponse = page.waitForResponse((response) => response.url().endsWith("/api/validation/survey-publications"));
  await page.getByRole("button", { name: "Publish public link" }).click();
  const publication = await publicationResponse;
  expect(publication.status(), await publication.text()).toBe(200);
  const { data: published } = await publication.json();
  await page.evaluate(() => localStorage.clear());
  await page.context().clearCookies();
  expect(published.publicPath).toMatch(/^\/validation\/survey\/[A-Za-z0-9_-]+$/);
  const revokeUrl = `${app}/api/validation/survey-publications/${published.id}/revoke`;
  expect((await page.request.post(revokeUrl, { headers: other.headers, maxRedirects: 0 })).status()).toBe(404);

  const submissions = () => admin.from("validation_survey_submissions").select("id,owner_id,experiment_version_id,consent_notice_version,submitted_at").eq("publication_id", published.id);
  let submittedBody: string | null = null;
  let committedStatus: number | undefined;
  await page.route("**/api/public/surveys/*/responses", async (route) => {
    if (submittedBody === null) {
      submittedBody = route.request().postData();
      const committed = await route.fetch({ maxRedirects: 0 });
      committedStatus = committed.status();
      await route.abort("failed");
      return;
    }
    expect(route.request().postData()).toBe(submittedBody);
    await route.continue();
  });

  await page.goto(`${app}${published.publicPath}`);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const submit = page.getByRole("button", { name: "Submit response" });
  await submit.click();
  expect(await submissions()).toMatchObject({ error: null, data: [] });
  await page.getByRole("textbox").nth(0).fill("Manual reporting");
  await page.getByRole("textbox").nth(1).fill("The team reconciles two spreadsheets every Friday.");
  await page.getByRole("spinbutton").fill("2.5");
  await page.getByRole("radio", { name: "Weekly" }).check();
  await page.getByRole("checkbox", { name: "Spreadsheet" }).check();
  const consent = page.getByRole("checkbox", { name: "I agree to share my answers with the survey creator for this research.", exact: true });
  await expect(consent).not.toBeChecked();
  await submit.click();
  await expect(consent).toBeFocused();
  expect(submittedBody).toBeNull();
  await consent.check();
  await submit.click();
  const retry = page.getByRole("button", { name: "Retry same response" });
  await expect(retry).toBeVisible();
  expect(committedStatus).toBe(200);
  const beforeRetry = await submissions();
  expect(beforeRetry).toMatchObject({ error: null, data: [{ owner_id: owner.id, experiment_version_id: experiment.version.id }] });
  expect(beforeRetry.data![0].consent_notice_version).toBe("survey-participation-v1");
  expect(beforeRetry.data![0].submitted_at).toEqual(expect.any(String));
  const retried = page.waitForResponse((response) => response.url().endsWith("/responses") && response.request().method() === "POST");
  await retry.click();
  const retryResponse = await retried;
  expect(retryResponse.status()).toBe(200);
  expect(await retryResponse.json()).toMatchObject({ data: { accepted: true, duplicate: true } });
  await expect(page.getByText("Your research response was submitted successfully.")).toBeVisible();
  const eraseResponse = process.env.BETA04_DISPOSABLE_BROWSER === "1"
    ? await checkParticipantReceipt(page, published.publicPath, JSON.parse(submittedBody!).idempotencyKey)
    : undefined;
  expect(await submissions()).toMatchObject({ error: null, data: beforeRetry.data });
  const answers = await admin.from("validation_survey_answers").select("id").eq("submission_id", beforeRetry.data![0].id);
  expect(answers.error).toBeNull();
  expect(answers.data).toHaveLength(5);
  expect((await page.request.post(revokeUrl, { headers: owner.headers, maxRedirects: 0 })).status()).toBe(200);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Survey unavailable" })).toBeVisible();
  expect(await submissions()).toMatchObject({ error: null, data: beforeRetry.data });
  if (process.env.BETA04_DISPOSABLE_BROWSER === "1") {
    const resultUrl = (plan: string) => `${app}/api/validation/survey-plans/${plan}/results`;
    const firstPlan = published.survey_plan_version_id as string;
    expect((await page.request.get(resultUrl(firstPlan), { headers: other.headers })).status()).toBe(404);
    expect((await page.request.get(resultUrl(firstPlan))).status()).toBe(401);
    const privateV1 = await page.request.get(resultUrl(firstPlan), { headers: owner.headers });
    expect(privateV1.status()).toBe(200);
    expect(privateV1.headers()["cache-control"]).toContain("no-store");
    const v1 = (await privateV1.json()).data;
    expect(v1.submissionCount).toBe(1);
    expect(v1.questions[1].values).toEqual(["The team reconciles two spreadsheets every Friday."]);
    expect(v1.questions[2].numbers).toEqual({ min: 2.5, max: 2.5, mean: 2.5 });
    expect(v1.questions[3].choices).toEqual([{ value: "Weekly", count: 1 }, { value: "Monthly", count: 0 }]);

    const plan = await page.request.post(`${app}/api/validation/survey-plans`, {
      headers: owner.headers,
      data: {
        experimentVersionId: experiment.version.id,
        supersedesSurveyPlanVersionId: firstPlan,
        title: "Revised reporting survey",
        purpose: "Test a numeric rating separately from hours",
        questions: [
          { questionRef: v1.questions[2].questionRef, prompt: "How difficult was reporting?", type: "number", required: true, min: 1, max: 5 },
          { questionRef: v1.questions[1].questionRef, prompt: "Any other detail?", type: "long_text", required: false },
        ],
      },
    });
    expect(plan.status()).toBe(200);
    const secondPlan = (await plan.json()).data.id;
    const publicationV2 = await page.request.post(`${app}/api/validation/survey-publications`, {
      headers: owner.headers, data: { surveyPlanVersionId: secondPlan },
    });
    expect(publicationV2.status()).toBe(200);
    const { data: publishedV2 } = await publicationV2.json();
    const publicV2 = `${app}${publishedV2.publicPath.replace("/validation/survey/", "/api/public/surveys/")}/responses`;
    for (const answer of [
      { questionRef: "invalid_question", value: 3 },
      { questionRef: v1.questions[2].questionRef, value: 6 },
      { questionRef: v1.questions[2].questionRef, value: "3" },
    ]) {
      const rejection = await page.request.post(publicV2, {
        data: { consent: true, consentNoticeVersion: "survey-participation-v1", idempotencyKey: randomUUID(), answers: [answer] },
      });
      expect(rejection.status()).toBe(400);
    }
    await page.unroute("**/api/public/surveys/*/responses");
    await page.goto(`${app}${publishedV2.publicPath}`);
    await page.getByRole("spinbutton").fill("4");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Submit response" }).click();
    await expect(page.getByText("Your research response was submitted successfully.")).toBeVisible();

    await page.goto(`${app}/login`);
    await page.getByPlaceholder("Email address").fill(owner.email);
    await page.getByPlaceholder("Password", { exact: true }).fill(owner.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(`${app}/dashboard`);
    await page.goto(`${app}/validation/${subject.id}`);
    await expect(page.getByText("Mean 4 · Range 4 to 4")).toBeVisible();
    await expect(page.getByText("0 of 1 submissions answered · 1 unanswered")).toBeVisible();
    await page.getByLabel("Questionnaire version").selectOption(firstPlan);
    await expect(page.getByText("Mean 2.5 · Range 2.5 to 2.5")).toBeVisible();
    await expect(page.getByText("The team reconciles two spreadsheets every Friday.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Questionnaire results" }).getByText("How difficult was reporting?")).toHaveCount(0);
    eraseResponse!();
    const after = await page.request.get(resultUrl(firstPlan), { headers: owner.headers });
    expect((await after.json()).data.submissionCount).toBe(0);
    expect((await (await page.request.get(resultUrl(secondPlan), { headers: owner.headers })).json()).data.submissionCount).toBe(1);
  }
  expect(external).toEqual([]);
});
