// Run only with the disposable wi013fresh stack, the closed-egress preload and local keys.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { writeFileSync, readFileSync, existsSync, unlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { configuredWeeklyPlan } from "../../lib/weekly-editorial/generation.ts";
const dir = process.env.WI013_TMP, app = "http://127.0.0.1:3189", api = "http://127.0.0.1:58121";
assert.match(dir, /^\/private\/tmp\/wi013\.[a-zA-Z0-9]+$/);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
assert.match(readFileSync(dir + "/fresh/supabase/config.toml", "utf8"), /project_id = "wi013fresh"/);
assert.match(execFileSync("docker", ["port", "supabase_db_wi013fresh", "5432/tcp"], { encoding: "utf8" }), /:58122/);
const sql = (query) => execFileSync("psql", ["-XAtq", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-p", "58122", "-U", "postgres", "-d", "postgres"],
  { encoding: "utf8", input: query, env: { PATH: process.env.PATH, PGPASSWORD: "postgres" } }).trim();
assert.equal(sql("select count(*) from supabase_migrations.schema_migrations"), "69");
const make = (key) => createClient(api, key, { auth: { persistSession: false, autoRefreshToken: false } });
const service = make(process.env.SUPABASE_SERVICE_ROLE_KEY);
const pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
async function account(owner, role = "beta_member") {
  const credentials = { email: randomUUID() + "@example.test", password: randomUUID() };
  const result = await service.auth.admin.createUser({ ...credentials, email_confirm: true });
  assert.ifError(result.error);
  const id = result.data.user.id;
  sql("insert into application_user_access(user_id,access_role,owner_administrator) values ('" + id + "','" + role + "'," + owner + ");" +
    "insert into user_profiles(user_id) values ('" + id + "') on conflict(user_id) do nothing;");
  const client = make(pub);
  const { data, error } = await client.auth.signInWithPassword(credentials);
  assert.ifError(error);
  return { client, session: data.session, headers: { Authorization: "Bearer " + data.session.access_token }, id };
}
sql("update application_beta_release set open_free_beta=true; update application_spending_policy set enabled=true,weekly_max_executions=2,weekly_serpapi_requests=10,weekly_openrouter_requests=10,serpapi_requests=614,search_requests=614,openrouter_requests=613,total_requests=1227,max_concurrent=4");
const owner = await account(true), reader = await account(false), other = await account(false,"internal_tester");
const admin = app + "/api/admin/weekly";
const review = async () => {
  const response = await fetch(admin, { headers: owner.headers });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  return (await response.json()).review;
};
const approve = (actor, body, origin = app) => fetch(admin, { method:"POST", headers: {
  ...actor.headers, Origin: origin, "Content-Type":"application/json" }, body: JSON.stringify(body) });
const plan = JSON.stringify(configuredWeeklyPlan().authorization.p_plan).replaceAll("'", "''");
const date = (ms) => new Date(ms).toISOString().slice(0, 10);
const day = 86_400_000;
const base = Date.parse(process.env.WI013_BASE || "2032-03-01");
assert.equal(new Date(base).getUTCDay(), 1);
let period, mode;
function time(hour) {
  const now = period + "T" + String(hour).padStart(2,"0") + ":20:00Z";
  writeFileSync(dir + "/fixture.json", JSON.stringify({ now, mode, period, date: date(Date.parse(period) - 4*day) }));
  sql("CREATE OR REPLACE FUNCTION weekly_private.instant() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '" + now + "'::timestamptz $$;");
}
function start(index, scenario, authorize = true) {
  period = date(base + index * 42*day);
  mode = scenario;
  time(7);
  if (authorize) sql("INSERT INTO weekly_private.cycles(period,deployment,plan,model_limit,expires_at,allow_publication) values ('" +
    period + "','dpl_fixture','" + plan + "',2,'" + period + " 19:00Z',true)");
}
const policy = (version) => sql("UPDATE weekly_private.cycles SET coverage_policy='" + version + "' WHERE period='" + period + "'");
async function phase(name, expected = 200) {
  const response = await fetch(app + "/api/cron?phase=" + name, { headers: { authorization:"Bearer fixture-only" } });
  const result = await response.json();
  console.log(mode, name, response.status, result.preparation, result.publication);
  assert.equal(response.status,expected);
  return result;
}
const publish = async (expected, reconcile=false) => {
  time(reconcile ? 10 : 9);
  assert.equal((await phase(reconcile ? "reconcile" : "publish")).publication, expected);
};
const read = async (search="") => (await fetch(app + "/api/weekly-intelligence" + search, { headers: reader.headers })).json();
const tuple = (r) => ({ kind:r.kind, edition:r.edition.id, attempt:r.edition.attempt, digest:r.digest, confirm:true });
start(0,"no-grant",false);
assert.equal((await phase("prepare")).preparation,"claim_unavailable");
assert.equal((await review()).edition,null);
assert.equal((await fetch(admin)).status,401);
for (const actor of [reader,other]) {
  assert.equal((await fetch(admin,{headers:actor.headers})).status,403);
  assert.ok((await actor.client.rpc("weekly_owner_review",{p_actor:owner.id,p_period:period})).error);
}
start(1,"primary");
const claims = await Promise.all([phase("prepare"),phase("prepare")]);
assert.deepEqual(claims.map((c)=>c.preparation).sort(),["claim_unavailable","opportunity"]);
const first = await review();
assert.equal(first.facts.searches,2);
assert.equal(first.facts.stop,"sufficient");
assert.equal(first.providers.length,3);
assert.ok(first.providers.every((p)=>p.receipt && p.finished));
assert.equal(first.phases.length,4);
await publish("review_pending");
assert.equal((await read()).editions.length,0);
const expected = tuple(first);
for (const actor of [reader,other]) assert.equal((await approve(actor,expected)).status,403);
assert.equal((await approve(owner,expected,"https://invalid.example")).status,403);
assert.equal((await approve(owner,{...expected,actor:owner.id})).status,400);
for (const changes of [{attempt:2},{kind:"monitoring"},{digest:"0".repeat(64)},{edition:randomUUID()}]) {
  assert.equal((await approve(owner,{...expected,...changes})).status,409);
}
const ticket = await service.rpc("weekly_review_ticket",{p_actor:owner.id,p_edition:expected.edition,p_attempt:1,p_kind:expected.kind,p_digest:expected.digest});
assert.ifError(ticket.error);
for (const actor of [reader, other]) assert.equal((await actor.client.rpc("weekly_confirm_review",{p_ticket:ticket.data})).data,"denied");
for (const client of [make(pub), service]) assert.ok((await client.rpc("weekly_confirm_review",{p_ticket:ticket.data})).error);
assert.ok((await owner.client.rpc("weekly_review_ticket",{p_actor:owner.id,p_edition:expected.edition,p_attempt:1,p_kind:expected.kind,p_digest:expected.digest})).error);
assert.equal((await owner.client.rpc("weekly_confirm_review",{p_ticket:randomUUID()})).data,"denied");
policy("empty-and-pending-v1");
await publish("coverage_published",true);
await publish("coverage_exists",true);
const before = (await read()).research.notice;
assert.equal(before.pending,true);
assert.equal((await review()).approvals.length,0);
assert.equal((await read()).editions.length,0);
const browser = await chromium.launch({channel:"chrome",headless:true});
async function pageFor(actor) {
  const context = await browser.newContext();
  await context.route("**/*", route => [app,api].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  await context.addInitScript((session) => {
    if (!localStorage.getItem("wi013-initialized")) {
      localStorage.setItem("sb-127-auth-token",JSON.stringify(session));
      localStorage.setItem("wi013-initialized","true");
    }
  },actor.session);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  return page;
}
try {
  const page = await pageFor(owner);
  await page.goto(app + "/dashboard");
  await page.getByRole("link",{name:/Editorial review required/}).click();
  await page.getByText(expected.digest,{exact:true}).waitFor();
  page.once("dialog",dialog=>dialog.accept());
  await page.getByRole("button",{name:"Approve exact draft"}).click();
  await page.getByText("Approved",{exact:true}).waitFor();
  assert.equal((await approve(owner,expected)).status,200);
  assert.equal((await review()).approvals.length,1);
  const member = await pageFor(reader);
  await member.goto(app+"/admin/weekly");
  await member.getByText("Owner review unavailable.").waitFor();
  assert.doesNotMatch(await member.locator("body").innerText(),new RegExp(expected.digest));
  await member.goto(app+"/weekly");
  await member.getByText(/Editorial review was pending/).waitFor();
  assert.equal(await member.getByText("Open in Scan").count(),0);
  await publish("published",true);
  await publish("already_published",true);
  assert.deepEqual((await read()).research.notice,before);
  assert.equal((await review()).digest,expected.digest);
  await member.reload();
  const scan = await member.getByText("Open in Scan").getAttribute("href");
  const validation = await member.getByText("Plan a private validation study").getAttribute("href");
  for (const link of [scan,validation]) assert.ok(decodeURIComponent(link).includes(expected.edition+":invoice-reconciliation"));
  const archive = (await read("?view=archive")).entries.filter(x=>x.id===expected.edition);
  assert.equal(archive.length,1);
  assert.ok(archive[0].supplement_at);
  const reference = encodeURIComponent(expected.edition+":invoice-reconciliation");
  for (const path of ["/api/scan/workflow?weeklyOpportunity=", "/api/validation/sources?type=weekly&id="]) {
    const context = await fetch(app+path+reference, { headers:reader.headers });
    assert.equal(context.status,200,path);
    assert.match(await context.text(),/credit|invoice/i);
  }
  const secondOwner = await pageFor(await account(true));
  await secondOwner.goto(app + "/admin/weekly");
  await secondOwner.getByText(expected.digest,{exact:true}).waitFor();
  const logout = await secondOwner.context().newPage();
  await logout.goto(app + "/dashboard");
  await logout.getByRole("button",{name:"Logout"}).click();
  await logout.waitForURL("**/login**");
  await secondOwner.bringToFront();
  await secondOwner.getByText(expected.digest,{exact:true}).waitFor({ state:"detached" });
  assert.equal(await secondOwner.getByText("Editorial content").count(),0);
  console.log("Browser, approval isolation, supplement, archive and handoff links verified");
} finally { await browser.close(); }
start(2,"fallback");
assert.equal((await phase("prepare")).preparation,"opportunity");
const fallback = await review();
assert.equal(fallback.facts.searches,4);
assert.equal(fallback.providers.length,5);
await publish("review_pending",true);
assert.equal((await read()).editions[0].id,expected.edition);
start(3,"monitoring");
assert.equal((await phase("prepare")).preparation,"monitoring");
const monitoring = await review();
assert.equal(monitoring.facts.searches,6);
assert.equal(monitoring.edition.content.opportunities.length,0);
await publish("review_pending");
assert.equal((await approve(owner,tuple(monitoring))).status,200);
await publish("published",true);
assert.equal((await service.rpc("weekly_editorial_resolve",{p_edition:monitoring.edition.id,p_reader:reader.id})).data,null);
assert.equal((await read()).editions[0].id,monitoring.edition.id);
start(4,"empty");
assert.equal((await phase("prepare")).preparation,"coverage");
const empty = await review();
assert.equal(empty.edition.state,"coverage_complete");
assert.equal(empty.edition.content,null);
assert.deepEqual(empty.facts.excluded,{unverified_date:1});
assert.equal(empty.facts.searches,6);
assert.equal(empty.providers.length,6);
await publish("policy_disabled");
assert.equal((await read()).research.outcome,"coverage_held");
policy("empty-v1");
await publish("coverage_published");
await publish("coverage_exists");
assert.equal((await read()).research.notice.eligible,0);
assert.equal((await read()).research.notice.previous,monitoring.edition.id);
assert.equal((await read()).editions[0].id,monitoring.edition.id);
assert.equal((await review()).approvals.length,0);
sql("update user_profiles set weekly_intelligence_enabled=false where user_id='"+reader.id+"'");
assert.equal((await read()).research,undefined);
assert.equal((await read("?view=archive")).entries.length,0);
sql("update user_profiles set weekly_intelligence_enabled=true where user_id='"+reader.id+"'");
start(5,"partial");
assert.equal((await phase("prepare",503)).preparation,"deadline");
const partial=await review();
assert.equal(partial.facts.searches,1);
assert.equal(partial.providers.length,2);
assert.equal(partial.providers[1].finished,null);
assert.equal(partial.edition.state,"withheld");
policy("empty-and-pending-v1");
await publish("incomplete",true);
assert.equal((await review()).providers.length,2);
assert.equal((await read()).research.outcome,"incomplete");
start(6,"correction");
assert.equal((await phase("prepare")).preparation,"monitoring");
assert.equal((await review()).facts.models,2);
assert.equal((await review()).providers.length,8);
start(7,"budget");
sql("update application_spending_policy set weekly_serpapi_requests=1");
assert.equal((await phase("prepare",503)).preparation,"budget");
assert.equal((await review()).providers.length,1);
assert.equal((await review()).edition.state,"withheld");
assert.equal((await read("?editionId="+expected.edition)).editions[0].id,expected.edition);
// Reconcile is the last scheduled delivery. Assert durable results, not just HTTP acknowledgement.
const terminal = async (preparation, publication) => {
  const r = await review();
  assert.ok(r.phases.some(p => !p.started && p.phase === "reconcile" &&
    p.preparation === preparation && p.publication === publication), JSON.stringify(r.phases));
  return r;
};
async function afterCommit(action) {
  const pause = dir + "/pause", committed = dir + "/committed";
  writeFileSync(pause, "");
  const pending = phase("reconcile");
  try {
    for (let i = 0; i < 500 && !existsSync(committed); i++) await delay(10);
    assert.ok(existsSync(committed));
    await action();
  } finally {
    unlinkSync(pause);
    if (existsSync(committed)) unlinkSync(committed);
    await pending;
  }
  return pending;
}
start(8,"empty");
sql("update application_spending_policy set weekly_serpapi_requests=0");
assert.equal((await phase("prepare",503)).preparation,"budget");
const retryable = await review();
assert.equal(retryable.edition.state,"retryable");
assert.equal(retryable.providers.length,0);
sql("update application_spending_policy set weekly_serpapi_requests=10");
policy("empty-v1");
time(10);
assert.equal((await phase("reconcile")).publication,"coverage_published");
const retry = await terminal("coverage","coverage_published");
assert.equal(retry.edition.attempt,2);
assert.equal(retry.edition.id,retryable.edition.id);
assert.equal(retry.providers.length,6);
assert.equal((await read()).research.notice.previous,monitoring.edition.id);

start(9,"recovered");
time(10);
policy("empty-and-pending-v1");
const deliveries = await Promise.all([phase("reconcile"),phase("reconcile")]);
assert.equal(deliveries.filter(r => r.preparation === "opportunity").length,1);
assert.equal(deliveries.filter(r => r.publication === "coverage_published").length,1);
const winningClaim = deliveries.find(r => r.preparation === "opportunity");
assert.ok(["coverage_published","coverage_exists"].includes(winningClaim.publication));
const pending = await terminal("opportunity",winningClaim.publication);
assert.equal(pending.approvals.length,0);
assert.equal(pending.edition.state,"ready");
assert.ok(pending.edition.content.opportunities.length);
assert.equal(pending.providers.length,3);
const original = (await read()).research.notice;
assert.equal(original.pending,true);
assert.equal((await approve(owner,{...tuple(pending),digest:"0".repeat(64)})).status,409);
await publish("coverage_exists",true);
assert.equal((await approve(owner,tuple(pending))).status,200);
await publish("published",true);
await publish("already_published",true);
assert.deepEqual((await read()).research.notice,original);
assert.equal((await review()).digest,pending.digest);
assert.equal((await review()).providers.length,3);

start(10,"approved");
time(10);
const approved = await afterCommit(async () => {
  const draft = await review();
  assert.equal(draft.kind,"monitoring");
  assert.equal((await approve(owner,tuple(draft))).status,200);
});
assert.equal(approved.publication,"published");
assert.equal((await terminal("monitoring","published")).approvals.length,1);

start(11,"empty");
time(10);
await phase("reconcile");
assert.equal((await terminal("coverage","policy_disabled")).coverageAt,null);

start(12,"empty");
policy("empty-v1");
time(10);
await afterCommit(() => time(20));
assert.equal((await terminal("coverage","publication_unauthorized")).coverageAt,null);

start(13,"partial");
policy("empty-and-pending-v1");
time(10);
await phase("reconcile",503);
await publish("incomplete",true);
const failed = await terminal("claim_unavailable","incomplete");
assert.equal(failed.providers.length,2);
assert.equal(failed.providers[1].finished,null);
assert.equal(failed.coverageAt,null);

start(14,"empty");
time(10);
policy("empty-v1");
// Fail only the synthetic notice transaction. Finalize and its receipts must survive.
sql("create function weekly_private.reject_fixture() returns trigger language plpgsql as $$ begin raise exception 'fixture'; end $$;" +
  "create trigger reject_fixture before insert on weekly_private.notices for each row execute function weekly_private.reject_fixture()");
try {
  await phase("reconcile",503);
  const held = await terminal("coverage","unconfirmed");
  assert.equal(held.edition.state,"coverage_complete");
  assert.equal(held.coverageAt,null);
  assert.ok(held.providers.every(p => p.receipt && p.finished));
} finally {
  sql("drop trigger reject_fixture on weekly_private.notices; drop function weekly_private.reject_fixture()");
}
await publish("coverage_published",true);
assert.equal((await review()).providers.length,6);
assert.equal(readFileSync(dir + "/dispatch.log","utf8").split("\n").filter(line => line.startsWith(period + " ")).length,6);
assert.equal((await read("?editionId="+expected.edition)).editions[0].id,expected.edition);
console.log("All local phase, reservation, policy, owner and reader assertions passed.");
