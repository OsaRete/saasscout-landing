import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { readFileSync } from "node:fs";
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { validationTestModule } from "./support/validation-module.ts";
import { isFounderWorkspacePath } from "../lib/auth/workspace-path.ts";

function harness(t: TestContext, admitted: unknown = false, failure = false) {
  for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]) {
    const previous = process.env[name];
    process.env[name] = "synthetic";
    t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
  }
  const calls: string[] = [];
  let permission = admitted;
  const load = (path: string) => validationTestModule(path, (specifier) => {
    if (specifier === "@/lib/intelligence/discover-opportunities-workflow") return {
      discoverOpportunitiesWorkflow: async () => { throw new Error("Workflow entered before admission"); },
      DiscoverOpportunitiesWorkflowError: class extends Error {},
    };
    if (specifier === "@/lib/knowledge/evolution") return {
      runKnowledgeEvolutionWeeklyDiagnostics: async () => { throw new Error("Diagnostics entered before admission"); },
    };
    if (specifier === "@supabase/supabase-js") return {
      createClient: () => ({
        auth: { getUser: async (token: string) => {
          calls.push("auth");
          if (token === "unavailable") return { error: new AuthRetryableFetchError("fixture transport failure", 0), data: {} };
          return token === "invalid" ? { error: true, data: {} } : {
            error: null, data: { user: { id: "owner-a", app_metadata: {},
              user_metadata: { beta_admitted: true, role: "service_role", plan: "paid" },
              identities: [{ provider: token === "oauth" ? "google" : "email" }] } },
          };
        } },
        rpc: async (name: string, args?: unknown) => {
          calls.push(name);
          assert.equal(name, "application_beta_access");
          assert.equal(args, undefined, "browser supplies no membership identity");
          return { data: permission, error: failure ? { code: "failure" } : null };
        },
        from: () => { throw new Error("Database/provider work before admission"); },
      }),
    };
    if (specifier === "openai") return class { constructor() { throw new Error("Provider constructed before admission"); } };
    return undefined;
  });
  const req = (token = "password") => new Request("http://local.test/api/protected", {
    method: "POST", headers: { Authorization: `Bearer ${token}` },
    body: "body must not be read before denial",
  });
  return { calls, load, req, setMembership: (value: unknown) => { permission = value; } };
}

for (const provider of ["password", "oauth"]) {
  test(`${provider}: identity and forged metadata cannot self-authorize; explicit membership works`, async (t) => {
    const h = harness(t);
    const { requireUser } = h.load("app/api/_utils/auth.ts") as { requireUser(r: Request): Promise<{ id: string }> };
    await assert.rejects(requireUser(h.req(provider)), { status: 403 });
    h.setMembership(true);
    assert.equal((await requireUser(h.req(provider))).id, "owner-a");
    h.setMembership(false);
    await assert.rejects(requireUser(h.req(provider)), { status: 403 }, "same issued credential denied after revoke");
    assert.deepEqual(h.calls, ["auth", "application_beta_access", "auth", "application_beta_access", "auth", "application_beta_access"]);
  });
}

for (const value of [null, undefined, {}, [], "true", 1]) {
  test(`malformed admission ${JSON.stringify(value)} fails closed`, async (t) => {
    const h = harness(t, value);
    h.setMembership(value);
    const { requireUser } = h.load("app/api/_utils/auth.ts") as { requireUser(r: Request): Promise<unknown> };
    await assert.rejects(requireUser(h.req()), { status: 503 });
  });
}

test("unavailable membership fails closed; missing/invalid identity never asks for admission", async (t) => {
  const h = harness(t, true, true);
  const { requireUser } = h.load("app/api/_utils/auth.ts") as { requireUser(r: Request): Promise<unknown> };
  await assert.rejects(requireUser(h.req()), { status: 503 });
  h.calls.length = 0;
  await assert.rejects(requireUser(new Request("http://local.test")), { status: 401 });
  await assert.rejects(requireUser(h.req("invalid")), { status: 401 });
  assert.deepEqual(h.calls, ["auth"]);
  h.calls.length = 0;
  await assert.rejects(requireUser(h.req("unavailable")), { status: 503 });
  assert.deepEqual(h.calls, ["auth"]);
});

for (const route of ["discover-opportunities", "collect-sources", "admin/users", "scan/workflow", "saved-ideas", "validation/subjects"]) {
  test(`direct ${route} request stops at membership before body/provider/privileged work`, async (t) => {
    const h = harness(t);
    if (route.startsWith("validation/")) {
      const old = process.env.VALIDATION_PRIVATE_MODE;
      process.env.VALIDATION_PRIVATE_MODE = "INTERVIEWS";
      t.after(() => { if (old === undefined) delete process.env.VALIDATION_PRIVATE_MODE; else process.env.VALIDATION_PRIVATE_MODE = old; });
    }
    if (route === "scan/workflow") {
      const old = process.env.SCAN_SERVER_WORKFLOW_ENABLED;
      process.env.SCAN_SERVER_WORKFLOW_ENABLED = "true";
      t.after(() => { if (old === undefined) delete process.env.SCAN_SERVER_WORKFLOW_ENABLED; else process.env.SCAN_SERVER_WORKFLOW_ENABLED = old; });
    }
    t.mock.method(console, "error", () => {});
    t.mock.method(console, "info", () => {});
    const { POST } = h.load(`app/api/${route}/route.ts`) as { POST(r: Request): Promise<Response> };
    assert.equal((await POST(h.req())).status, 403);
    assert.deepEqual(h.calls, ["auth", "application_beta_access"]);
  });
}

test("retired Scan acceptance returns 410 before authentication or privileged work", async (t) => {
  const h = harness(t);
  const { POST } = h.load("app/api/scan/acceptance/route.ts") as { POST(r: Request): Promise<Response> };
  assert.equal((await POST(h.req())).status, 410);
  assert.deepEqual(h.calls, []);
});

test("direct weekly-intelligence reads require membership and expose no POST handler", async (t) => {
  const h = harness(t);
  const route = h.load("app/api/weekly-intelligence/route.ts") as {
    GET(request: Request): Promise<Response>;
    POST?: unknown;
  };
  assert.equal(route.POST, undefined, "Next.js rejects unsupported methods with HTTP 405");
  const response = await route.GET(new Request("http://local.test/api/weekly-intelligence", {
    headers: { Authorization: "Bearer password" },
  }));
  assert.equal(response.status, 403);
  assert.deepEqual(h.calls, ["auth", "application_beta_access"]);
});

test("retired manual Weekly generation returns HTTP 410", async () => {
  const { POST } = validationTestModule("app/api/generate-weekly-report/route.ts") as {
    POST(): Promise<Response>;
  };
  assert.equal((await POST()).status, 410);
});

test("Weekly cron rejects unauthorized requests before privileged or provider work", async (t) => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "synthetic-cron-secret";
  t.after(() => {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  });
  const privilegedWork = t.mock.fn(() => { throw new Error("Unauthorized cron entered privileged work"); });
  const { GET } = validationTestModule("app/api/cron/route.ts", (specifier) => {
    if (specifier === "@supabase/supabase-js") return { createClient: privilegedWork };
    if (specifier === "../weekly-intelligence/route") return { runWeeklyGenerationForUser: privilegedWork };
    return undefined;
  }) as { GET(request: Request): Promise<Response> };
  const url = "http://local.test/api/cron";
  assert.equal((await GET(new Request(url))).status, 401);
  assert.equal((await GET(new Request(url, {
    headers: { Authorization: "Bearer wrong-secret" },
  }))).status, 401);
  assert.equal(privilegedWork.mock.callCount(), 0);
});

test("Weekly cron requires a separate explicit opt-in before selecting recipients", async (t) => {
  const previousSecret = process.env.CRON_SECRET;
  const previousEnabled = process.env.WEEKLY_SCHEDULED_GENERATION_ENABLED;
  process.env.CRON_SECRET = "synthetic-cron-secret";
  t.after(() => {
    if (previousSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousSecret;
    if (previousEnabled === undefined) delete process.env.WEEKLY_SCHEDULED_GENERATION_ENABLED;
    else process.env.WEEKLY_SCHEDULED_GENERATION_ENABLED = previousEnabled;
  });
  const { AuthError } = validationTestModule("app/api/_utils/auth.ts") as {
    AuthError: new (message: string, status: number) => Error;
  };
  const generate = t.mock.fn(async (userId: string) => {
    if (userId === "a") throw new AuthError("Denied", 403);
    return { problems: [], sourceCounts: {} };
  });
  const selectRecipients = t.mock.fn(async (after?: string) => ({
    data: after === undefined ? [{ user_id: "a" }] : after === "a" ? [{ user_id: "b" }] : [],
    error: null,
  }));
  const { GET } = validationTestModule("app/api/cron/route.ts", (specifier) => {
    if (specifier === "@supabase/supabase-js") {
      return {
        createClient: () => ({
          from: () => ({
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => ({
                    then: (resolve: (value: unknown) => void) => selectRecipients().then(resolve),
                    gt: (_column: string, lastUserId: string) => selectRecipients(lastUserId),
                  }),
                }),
              }),
            }),
          }),
        }),
      };
    }
    if (specifier === "../_utils/auth") return { AuthError };
    if (specifier === "../weekly-intelligence/route") return { runWeeklyGenerationForUser: generate };
    return undefined;
  }) as { GET(request: Request): Promise<Response> };
  const invoke = () => GET(new Request("http://local.test/api/cron", {
    headers: { Authorization: "Bearer synthetic-cron-secret" },
  }));

  delete process.env.WEEKLY_SCHEDULED_GENERATION_ENABLED;
  assert.equal((await (await invoke()).json()).code, "weekly_schedule_disabled");
  process.env.WEEKLY_SCHEDULED_GENERATION_ENABLED = "1";
  assert.equal((await (await invoke()).json()).code, "weekly_schedule_disabled");
  assert.equal(selectRecipients.mock.callCount(), 0);

  process.env.WEEKLY_SCHEDULED_GENERATION_ENABLED = "true";
  const active = await invoke();
  assert.equal(active.status, 200);
  const result = await active.json();
  assert.equal(result.configured_recipient_count, 2);
  assert.equal(result.eligible_recipient_count, 1);
  assert.equal(result.succeeded_count, 1);
  assert.equal(result.failed_count, 0);
  assert.deepEqual(selectRecipients.mock.calls.map((call) => call.arguments[0]), [undefined, "a", "b"]);
  assert.deepEqual(generate.mock.calls.map((call) => call.arguments[0]).sort(), ["a", "b"]);
});

test("scheduled membership uses the same persisted predicate and denies revoked users", async () => {
  const { requireBetaMember } = validationTestModule("lib/auth/beta-membership.ts") as {
    requireBetaMember(id: string, client: unknown): Promise<void>;
  };
  const calls: unknown[] = [];
  let admitted = true;
  const client = { rpc: async (name: string, args: unknown) => {
    calls.push([name, args]); return { data: admitted, error: null };
  } };
  await requireBetaMember("owner-a", client);
  admitted = false;
  await assert.rejects(requireBetaMember("owner-a", client), { status: 403 });
  assert.deepEqual(calls, Array(2).fill(["application_beta_member", { p_user_id: "owner-a" }]));
  assert.match(readFileSync("app/api/weekly-intelligence/route.ts", "utf8"), /await requireBetaMember\(userId\);\s+return withProviderBudget\(\{ userId, workflow: "weekly", requestId: "unclaimed" \}, \(\) => runAuthoritativeWeeklyGenerationForUser/);
});

test("x-search retains its Production 404 and denies non-member development calls", async (t) => {
  const h = harness(t);
  const previous = process.env.NODE_ENV;
  t.after(() => { if (previous === undefined) Reflect.deleteProperty(process.env, "NODE_ENV"); else Object.assign(process.env, { NODE_ENV: previous }); });
  const { GET } = h.load("app/api/x-search/route.ts") as { GET(r: Request): Promise<Response> };
  Object.assign(process.env, { NODE_ENV: "production" });
  assert.equal((await GET(h.req())).status, 404);
  assert.deepEqual(h.calls, []);
  Object.assign(process.env, { NODE_ENV: "development" });
  assert.equal((await GET(h.req())).status, 403);
  assert.deepEqual(h.calls, ["auth", "application_beta_access"]);
});

test("account recovery/public participants are outside founder navigation admission", () => {
  for (const path of ["/login", "/reset-password", "/update-password", "/auth/callback", "/", "/validation/survey/token", "/validation/landing/token", "/validation/prototype/token", "/validation/external-mvp/token", "/validation/commercial-intent/token"]) {
    assert.equal(isFounderWorkspacePath(path), false, path);
  }
  for (const path of ["/dashboard", "/scan", "/discover", "/validation", "/validation/new", "/validation/study-a", "/founder-profile"]) assert.equal(isFounderWorkspacePath(path), true, path);
});

test("public survey release policy does not acquire founder identity or membership", async (t) => {
  const previous = { ...process.env };
  process.env.VALIDATION_PRIVATE_MODE = "SURVEYS";
  process.env.VALIDATION_PUBLIC_SURVEYS = "ENABLED";
  t.after(() => { for (const key of ["VALIDATION_PRIVATE_MODE", "VALIDATION_PUBLIC_SURVEYS"]) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; } });
  let operations = 0;
  const { publicSurveyHandler } = validationTestModule("lib/validation/server/public-survey-http.ts", (specifier) => {
    if (/server-admin$/.test(specifier)) return { createSupabaseAdminClient: () => ({}) };
    if (/surveys$/.test(specifier)) return { SurveyService: class {} };
    if (/auth$/.test(specifier)) throw new Error("Public participant requested founder auth");
    return undefined;
  }) as { publicSurveyHandler(r: Request, action: string, callback: () => Promise<unknown>): Promise<Response> };
  const response = await publicSurveyHandler(new Request("http://local.test/public/token"), "survey.resolve", async () => { operations += 1; return { published: true }; });
  assert.equal(response.status, 200);
  assert.equal(operations, 1);
});
