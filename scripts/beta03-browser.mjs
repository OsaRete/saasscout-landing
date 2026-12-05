import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const fixture = realpathSync(process.argv[2]);
const app = realpathSync(process.cwd());
assert.notEqual(fixture, app);
for (const path of [".env", ".env.local", ".env.production", ".env.production.local"]) {
  assert.ok(!existsSync(resolve(app, path)), "Use a clean app copy with synthetic configuration");
}
const connection = JSON.parse(readFileSync(resolve(fixture, "status.json"), "utf8"));
assert.equal(connection.linked_project, null);
assert.equal(new URL(connection.API_URL).origin, "http://127.0.0.1:56921");
assert.equal(new URL(connection.DB_URL).hostname, "127.0.0.1");
assert.equal(new URL(connection.DB_URL).port, "56922");

const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3100",
  NEXT_PUBLIC_SUPABASE_URL: connection.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: connection.PUBLISHABLE_KEY ?? connection.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: connection.SERVICE_ROLE_KEY,
  OPENROUTER_API_KEY: "disposable-transport-trap",
  SERPAPI_API_KEY: "disposable-transport-trap",
  SCAN_SERVER_WORKFLOW_ENABLED: "true",
  SCAN_ARTIFACT_PERSISTENCE_SHADOW_ENABLED: "false",
  WEEKLY_SCHEDULED_GENERATION_ENABLED: "false",
  BETA03_DISPOSABLE_BROWSER: "1",
  BETA_ACCEPTANCE_BROWSER: "1",
  BETA_ACCEPTANCE_CHROMIUM: process.env.BETA_ACCEPTANCE_CHROMIUM,
  BETA_ACCEPTANCE_EGRESS_LOG: resolve(fixture, "browser-egress.log"),
  BETA_ACCEPTANCE_PROVIDER_LOG: resolve(fixture, "browser-provider.log"),
};
const db = "supabase_db_beta03-fresh";
function docker(args, input) {
  const result = spawnSync("docker", args, { env, input, encoding: "utf8", timeout: 20_000 });
  assert.equal(result.status, 0, `Docker fixture command failed: ${result.stderr}`);
  return result.stdout.trim();
}

function inspect(name, port, containerPort) {
  const [container] = JSON.parse(docker(["inspect", name]));
  assert.equal(container.State.Running, true);
  assert.equal(container.Config.Labels["com.supabase.cli.project"], "beta03-fresh");
  assert.equal(realpathSync(container.Config.Labels["com.supabase.cli.workdir"]), fixture);
  assert.ok(container.NetworkSettings.Ports[containerPort].some(({ HostPort }) => HostPort === port));
}
inspect(db, "56922", "5432/tcp");
inspect("supabase_kong_beta03-fresh", "56921", "8000/tcp");
const sql = (query) => docker(["exec", "-i", db, "psql", "-U", "postgres", "-XqAt", "-v", "ON_ERROR_STOP=1"], query);
assert.equal(sql(`SELECT max(version), count(*) FROM supabase_migrations.schema_migrations;
SELECT open_free_beta FROM application_beta_release;
SELECT enabled FROM application_spending_policy;
SELECT count(*) FROM application_provider_reservations;`), "20261127180000|56\nf\nf\n0");
const appUrl = "http://127.0.0.1:3100";
assert.equal(await fetch(appUrl, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false), false);
writeFileSync(env.BETA_ACCEPTANCE_EGRESS_LOG, "", { mode: 0o600 });
writeFileSync(env.BETA_ACCEPTANCE_PROVIDER_LOG, "", { mode: 0o600 });

const next = ["--import", "./tests/support/beta-acceptance-egress.mjs", "node_modules/next/dist/bin/next"];
function run(args, runEnv = env) {
  const result = spawnSync(process.execPath, args, { env: runEnv, stdio: "inherit", timeout: 300_000 });
  assert.equal(result.status, 0, `Acceptance command failed: ${args.join(" ")}`);
}
run([...next, "build"]);
const before = sql(`SELECT row_to_json(p) FROM public.application_spending_policy p;`);
sql(`UPDATE public.application_beta_release SET open_free_beta=true;
UPDATE public.application_spending_policy SET enabled=true,total_requests=5000,
  openrouter_requests=1000,serpapi_requests=4000,x_requests=0,search_requests=4000,
  user_ai_requests=6,user_search_requests=160,max_concurrent=32;
CREATE FUNCTION public.beta03_reject_discovery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.summary = 'Disposable Discovery write rejection' THEN
    RAISE EXCEPTION 'synthetic Discovery persistence failure';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER beta03_reject_discovery BEFORE INSERT ON public.opportunity_discoveries
FOR EACH ROW EXECUTE FUNCTION public.beta03_reject_discovery();`);

async function runBrowser(workflowEnabled, specs, grep = []) {
  const runEnv = { ...env, SCAN_SERVER_WORKFLOW_ENABLED: String(workflowEnabled) };
  const processHandle = spawn(process.execPath, [...next, "start", "--hostname", "127.0.0.1", "--port", "3100"], { env: runEnv, stdio: "inherit" });
  const exited = once(processHandle, "exit");
  try {
    let ready = false;
    for (let attempt = 0; attempt < 60 && processHandle.exitCode === null; attempt += 1) {
      ready = await fetch(appUrl, { signal: AbortSignal.timeout(1000) }).then((response) => response.ok, () => false);
      if (ready) break;
      await delay(500);
    }
    assert.ok(ready, "Disposable production build failed to start");
    run(["node_modules/@playwright/test/cli.js", "test", ...specs, ...grep,
      "--project=chromium", "--workers=1", "--retries=0", "--reporter=line"], runEnv);
  } finally {
    processHandle.kill();
    await exited;
  }
}

try {
  await runBrowser(false, ["e2e/beta-disposable-scan.spec.ts"], ["--grep", "Scan route retirement"]);
  await runBrowser(true, ["e2e/beta-disposable-discovery.spec.ts", "e2e/beta-disposable-scan.spec.ts"]);
} finally {
  const policy = JSON.parse(before);
  const policyValues = ["total_requests", "openrouter_requests", "serpapi_requests", "x_requests",
    "search_requests", "user_ai_requests", "user_search_requests", "max_concurrent"];
  assert.ok(policyValues.every((key) => Number.isSafeInteger(policy[key])));
  sql(`UPDATE public.application_beta_release SET open_free_beta=false;
UPDATE public.application_spending_policy SET enabled=false,${policyValues.map((key) => `${key}=${policy[key]}`).join(",")};
DROP TRIGGER beta03_reject_discovery ON public.opportunity_discoveries;
DROP FUNCTION public.beta03_reject_discovery();`);
  assert.equal(readFileSync(env.BETA_ACCEPTANCE_EGRESS_LOG, "utf8"), "", "Unexpected external server fetch");
}
