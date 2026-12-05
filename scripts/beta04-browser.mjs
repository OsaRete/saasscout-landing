import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";

// Run from a clean source copy. This process cannot use an active or hosted DB.
const fixture = realpathSync(process.argv[2]);
assert.notEqual(fixture, realpathSync(process.cwd()));
for (const file of [".env", ".env.local", ".env.production", ".env.production.local"])
  assert.ok(!existsSync(file), "Use a disposable source copy without application secrets");
assert.ok(!existsSync(resolve(fixture, "supabase/.temp/project-ref")));
const status = JSON.parse(readFileSync(resolve(fixture, "status.json"), "utf8"));
assert.equal(status.API_URL, "http://127.0.0.1:56321");
assert.equal(new URL(status.DB_URL).host, "127.0.0.1:56322");
assert.ok(!status.linked_project);
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3100",
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY ?? status.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
  VALIDATION_PRIVATE_MODE: "INTERVIEWS_AND_SURVEYS",
  VALIDATION_PUBLIC_SURVEYS: "ENABLED",
  VALIDATION_PRIVATE_LANDING_PAGES: "ENABLED",
  VALIDATION_PUBLIC_LANDING_PAGES: "ENABLED",
  VALIDATION_LANDING_COOKIE_SECRET: randomBytes(32).toString("hex"),
  VALIDATION_PRIVATE_PROTOTYPES: "ENABLED",
  VALIDATION_PUBLIC_PROTOTYPES: "ENABLED",
  VALIDATION_PROTOTYPE_COOKIE_SECRET: randomBytes(32).toString("hex"),
  VALIDATION_PRIVATE_EXTERNAL_MVP: "ENABLED",
  VALIDATION_PUBLIC_EXTERNAL_MVP: "ENABLED",
  VALIDATION_PRIVATE_COMMERCIAL_INTENT: "ENABLED",
  VALIDATION_PUBLIC_COMMERCIAL_INTENT: "ENABLED",
  WEEKLY_SCHEDULED_GENERATION_ENABLED: "false",
  SCAN_SERVER_WORKFLOW_ENABLED: "false",
  KNOWLEDGE_EVOLUTION_DUAL_WRITE: "0",
  BETA_ACCEPTANCE_BROWSER: "1",
  BETA_ACCEPTANCE_CHROMIUM: process.env.BETA_ACCEPTANCE_CHROMIUM,
  BETA_ACCEPTANCE_EGRESS_LOG: resolve(fixture, "beta04-egress.log"),
  BETA04_DISPOSABLE_BROWSER: "1",
};
function docker(args, input) {
  const execution = spawnSync("docker", args, { input, env, encoding: "utf8", timeout: 30000 });
  assert.equal(execution.status, 0, "Disposable Docker command failed");
  return execution.stdout.trim();
}
const db = "supabase_db_beta04-fresh";
for (const [name, port, binding] of [
  [db, "56322", "5432/tcp"],
  ["supabase_kong_beta04-fresh", "56321", "8000/tcp"],
]) {
  const [container] = JSON.parse(docker(["inspect", name]));
  assert.equal(container.Config.Labels["com.supabase.cli.project"], "beta04-fresh");
  assert.ok(container.State.Running);
  assert.ok(container.NetworkSettings.Ports[binding].some(({ HostPort }) => HostPort === port));
}
const sql = (input) => docker(["exec", "-i", db, "psql", "-U", "postgres", "-d", "postgres", "-XqAt", "-v", "ON_ERROR_STOP=1"], input);
const safety = () => sql(`SELECT count(*) FROM supabase_migrations.schema_migrations;
SELECT enabled FROM application_spending_policy;
SELECT count(*) FROM application_provider_reservations;
SELECT open_free_beta FROM application_beta_release;`);
const before = safety();
assert.match(before, /^60\nf\n0\n[ft]$/);
const qualified = () => sql(`SELECT (SELECT count(*) FROM validation_evidence_promotions),
  (SELECT count(*) FROM validation_qualified_evidence_snapshots);`);
const qualifiedBefore = qualified();
const appUrl = "http://127.0.0.1:3100";
assert.equal(await fetch(appUrl, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false), false);
writeFileSync(env.BETA_ACCEPTANCE_EGRESS_LOG, "", { mode: 0o600 });
const next = ["--import", "./tests/support/beta-acceptance-egress.mjs", "./node_modules/next/dist/bin/next"];
function run(args, childEnv = env) {
  const result = spawnSync(process.execPath, args, { env: childEnv, stdio: "inherit", timeout: 300000 });
  assert.equal(result.status, 0, `Failed: ${args.join(" ")}`);
}
if (!process.argv.includes("--no-build")) run([...next, "build"]);
sql("UPDATE public.application_beta_release SET open_free_beta=true WHERE singleton;");
async function withApp(appEnv, check) {
  const app = spawn(process.execPath, [...next, "start", "--hostname", "127.0.0.1", "--port", "3100"], {
    env: appEnv, stdio: "inherit",
  });
  const exited = once(app, "exit");
  try {
    let ready = false;
    for (let attempt = 0; attempt < 60 && app.exitCode === null; attempt++) {
      ready = await fetch(appUrl, { signal: AbortSignal.timeout(1000) }).then((response) => response.ok, () => false);
      if (ready) break;
      await delay(500);
    }
    assert.ok(ready, "Disposable production build failed to start");
    await check();
  } finally {
    if (app.exitCode === null) app.kill();
    await exited;
  }
}

async function checkPublicKillSwitch() {
  const privateOnly = { ...env };
  for (const setting of Object.keys(privateOnly)) {
    if (setting.startsWith("VALIDATION_PUBLIC_")) privateOnly[setting] = "DISABLED";
  }
  await withApp(privateOnly, async () => {
    const owner = "b04a0000-0000-4000-8000-000000000001";
    const email = "b04-upgrade-founder@example.test";
    const plan = sql(`SELECT survey_plan_version_id FROM public.validation_survey_submissions
      WHERE owner_id='${owner}' AND idempotency_key='beta04-upgrade-first';`);
    assert.match(plan, /^[0-9a-f-]{36}$/);
    assert.equal(sql(`SELECT email FROM auth.users WHERE id='${owner}';`), email);
    const options = { auth: { persistSession: false, autoRefreshToken: false } };
    const admin = createClient(status.API_URL, status.SERVICE_ROLE_KEY, options);
    const founder = createClient(status.API_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, options);
    const password = randomBytes(24).toString("base64url");
    assert.ok(!(await admin.auth.admin.updateUserById(owner, { password, email_confirm: true })).error,
      "Could not prepare synthetic upgrade owner");
    const login = await founder.auth.signInWithPassword({ email, password });
    assert.ok(!login.error && login.data.session, "Synthetic upgrade owner login failed");
    const headers = { Authorization: `Bearer ${login.data.session.access_token}` };
    const results = await fetch(`${appUrl}/api/validation/survey-plans/${plan}/results`, { headers });
    assert.equal(results.status, 200);
    assert.equal((await results.json()).data.submissionCount, 1);
    const token = "x".repeat(43);
    for (const [path, action] of [
      ["surveys", "responses"], ["validation/landing", "submit"], ["validation/prototype", "submit"],
      ["validation/external-mvp", "submit"], ["validation/commercial-intent", "submit"],
    ]) {
      const url = `${appUrl}/api/public/${path}/${token}`;
      assert.equal((await fetch(url)).status, 503);
      assert.equal((await fetch(`${url}/${action}`, { method: "POST", body: "{}" })).status, 503);
    }
    const access = () => fetch(`${appUrl}/api/validation/subjects`, { headers });
    try {
      sql(`UPDATE auth.users SET email_confirmed_at=null WHERE id='${owner}';`);
      assert.equal((await access()).status, 403);
      sql(`UPDATE auth.users SET email_confirmed_at=now(), banned_until=now() + interval '1 hour' WHERE id='${owner}';`);
      const ban = await access();
      assert.ok([401, 403].includes(ban.status), "Banned founder reached the private workspace");
    } finally {
      sql(`UPDATE auth.users SET email_confirmed_at=now(), banned_until=null WHERE id='${owner}';`);
    }
    assert.equal((await access()).status, 200);
    console.log("PASS all five public kill switches, retained Survey history, and unverified/banned founder denial.");
  });
}

try {
  if (!process.argv.includes("--only-gates")) {
    await withApp(env, () => run([
      "./node_modules/@playwright/test/cli.js", "test", "e2e/beta-disposable-survey.spec.ts",
      "e2e/beta-disposable-validation.spec.ts", "--project=chromium", "--workers=1", "--retries=0", "--reporter=line",
    ]));
  }
  await checkPublicKillSwitch();
} finally {
  sql(`UPDATE public.application_beta_release SET open_free_beta=${before.endsWith("t")} WHERE singleton;`);
  assert.equal(safety(), before, "Provider spending or release state changed");
  assert.equal(qualified(), qualifiedBefore, "Shared promotion or snapshots changed");
  assert.equal(readFileSync(env.BETA_ACCEPTANCE_EGRESS_LOG, "utf8"), "", "External server request attempted");
}
