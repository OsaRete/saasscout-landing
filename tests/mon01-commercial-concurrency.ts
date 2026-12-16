/** Run on the isolated local Supabase project used for MON-01.1 fresh verification. */
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

assert.equal(process.env.MON01_DISPOSABLE, "1", "Explicit disposable opt-in required");
const billing = process.env.MON012_DISPOSABLE === "1";
const project = billing ? "saasscout-mon012-fresh" : "saasscout-mon01-fresh";
const expectedPort = billing ? "58732" : "58432";
const container = `supabase_db_${project}`;
const [identity] = JSON.parse(execFileSync("docker", ["inspect", container], { encoding: "utf8" }));
assert.equal(identity.Config.Labels["com.supabase.cli.project"], project);
assert.equal(identity.State.Running, true);
assert.ok(identity.NetworkSettings.Ports["5432/tcp"].some((binding: { HostPort: string }) => binding.HostPort === expectedPort));

const psql = ["exec", container, "psql", "-U", "postgres", "-d", "postgres", "-XqAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"];
const run = promisify(execFile);
const sql = async (statement: string) => (await run("docker", [...psql, "-c", statement], { timeout: 15_000 })).stdout.trim();
assert.equal(await sql("SELECT max(version) FROM supabase_migrations.schema_migrations"), billing ? "20261215160335" : "20261214231316");

const founder = randomUUID();
const hash = () => createHash("sha256").update(randomUUID()).digest("hex");
const start = "(date_trunc('hour',now()) - interval '1 day')";
const end = `(${start} + interval '30 days')`;
const period = (version: number, state: "confirmed" | "revoked") =>
  `public.application_record_paid_period('${founder}',${start},${end},'starter','sub_${founder}',${version},'${state}',NULL)`;
const discovery = () => `public.application_admit_discovery('${founder}','${randomUUID()}')`;
const scan = () => `public.accept_scan_request_v2('${founder}','${hash()}','Market','Founder','Region','Research')`;

await sql(`INSERT INTO auth.users(id,email,aud,role,email_confirmed_at)
  VALUES('${founder}','${founder}@mon01.example.test','authenticated','authenticated',now());
  UPDATE public.application_beta_release SET open_free_beta=true;
  UPDATE public.application_spending_policy SET enabled=true,total_requests=2000,openrouter_requests=800,
    search_requests=1000,serpapi_requests=800,weekly_openrouter_requests=10,weekly_serpapi_requests=10,
    user_ai_requests=12,user_search_requests=12,max_concurrent=4;`);
assert.equal(await sql(`SET ROLE service_role; SELECT ${period(1, "confirmed")}`), "recorded");
assert.equal(await sql(`SET ROLE service_role; SELECT count(*) FROM (
  SELECT public.application_admit_discovery('${founder}',gen_random_uuid()) AS status FROM generate_series(1,14)
) admissions WHERE status='admitted';`), "14");
for (let attempt = 0; attempt < 14; attempt++) {
  assert.equal(await sql(`SET ROLE service_role; SELECT accepted FROM ${scan()}`), "t");
}

const subject = await sql(`SET ROLE service_role;
  SELECT public.validation_create_subject('${founder}','user_entered','Concurrent quota fixture','{}')->>'id'`);
const hypothesis = await sql(`SET ROLE service_role;
  SELECT public.validation_create_hypothesis('${founder}','${subject}','segment','problem','behavior',NULL,
    '["support"]','["contradict"]','["inconclusive"]','[]','[]') #>> '{version,id}'`);
const experiment = () => `public.validation_create_experiment_idempotent('${founder}','${subject}','${hypothesis}','survey',
  '["audience"]','method','{}','[]','anonymous_notes',NULL,'${randomUUID()}')`;
await sql(`SET ROLE service_role;${Array.from({ length: 9 }, () => `SELECT ${experiment()};`).join("\n")}`);

const testConcurrency = async (operation: () => Promise<string>, accepted: string, denied: string) => {
  const outcomes = await Promise.all(Array.from({ length: 8 }, () => operation()));
  assert.equal(outcomes.filter((result) => result === accepted).length, 1);
  assert.equal(outcomes.filter((result) => result === denied).length, 7);
};

await testConcurrency(() => sql(`SET ROLE service_role; SELECT ${discovery()}`), "admitted", "limit_exceeded");
await testConcurrency(() => sql(`SET ROLE service_role; SELECT coalesce(rejection_code,'accepted') FROM ${scan()}`),
  "accepted", "scan_limit_exceeded");
await testConcurrency(async () => {
  try {
    return await sql(`SET ROLE service_role;
      SELECT (${experiment()})->'experiment' IS NOT NULL`);
  } catch (error) {
    if (!String((error as { stderr?: string }).stderr).includes("PVA01")) throw error;
    return "quota";
  }
}, "t", "quota");
assert.equal(await sql(`SELECT count(*) FROM public.validation_experiment_versions WHERE owner_id='${founder}' AND family='survey'`), "10");
console.log("One of eight requests claimed the last slot in each of Discovery, Scan and Validation.");

const writer = spawn("docker", [psql[0], "-i", ...psql.slice(1)], { stdio: ["pipe", "pipe", "pipe"] });
const writerExit = once(writer, "exit");
try {
  const locked = once(writer.stdout, "data");
  writer.stdin.write(`BEGIN; SET LOCAL ROLE service_role; SELECT ${period(2, "revoked")};\n`);
  assert.match(String((await locked)[0]), /recorded/);

  const waiting = sql(`SET ROLE service_role; SELECT set_config('application_name','mon01-admission-waiter',false); SELECT ${discovery()}`);
  let isWaiting = false;
  for (let attempt = 0; attempt < 40 && !isWaiting; attempt++) {
    isWaiting = await sql("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name='mon01-admission-waiter' AND wait_event='advisory')") === "t";
    if (!isWaiting) await delay(25);
  }
  assert.ok(isWaiting, "Admission did not wait for commercial transaction");
  writer.stdin.end("COMMIT;\n");
  assert.equal((await waiting).split("\n").at(-1), "limit_exceeded");
  assert.equal((await writerExit)[0], 0);
} finally {
  writer.kill();
}
console.log("Admission waiting on entitlement revocation used the committed Free limit.");


if (billing) {
  const realm = "sandbox:acct_Concurrency";
  const founder = randomUUID();
  await sql(`INSERT INTO auth.users(id,email,aud,role,email_confirmed_at)
    VALUES('${founder}','${founder}@mon012.example.test','authenticated','authenticated',now())`);
  const leases = Array.from({ length: 8 }, () => randomUUID());
  const result = await Promise.all(leases.map((lease) => sql(`SET ROLE service_role;
    SELECT application_stripe_begin('${realm}','${founder}','${lease}',true) IS NOT NULL`)));
  assert.equal(result.filter((value) => value === "t").length, 1);
  const winner = leases[result.indexOf("t")];
  const event = `evt_${randomUUID().replaceAll("-", "")}`;
  await Promise.all(leases.map(() => sql(`SET ROLE service_role;
    SELECT application_stripe_event('${realm}','${event}','invoice.paid',false)`)));
  assert.equal(await sql(`SELECT count(*) FROM commercial.stripe_events WHERE realm='${realm}' AND event_ref='${event}'`), "1");
  await sql(`SET ROLE service_role;
    SELECT application_stripe_commit('${founder}','${winner}',NULL,'free',NULL,NULL,NULL,false,'[]','${event}')`);
  assert.equal(await sql(`SET ROLE service_role;
    SELECT application_stripe_event('${realm}','${event}','invoice.paid',false)`), "t");
  console.log("Eight concurrent billing workers produced one lease and one durable delivery record.");
}
