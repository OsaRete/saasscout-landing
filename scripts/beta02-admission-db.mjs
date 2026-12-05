// Run with a separate Supabase CLI fixture at the documented BETA-02 ports.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFileSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const [phase, workdir] = process.argv.slice(2);
assert.ok(workdir && ["fresh", "upgrade"].includes(phase), "Use <fresh|upgrade> <disposable workdir>");
const fixture = realpathSync(workdir);
const root = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
assert.notEqual(fixture, root);
const project = `beta02-${phase}`;
const port = phase === "fresh" ? 56700 : 56600;
const api = `http://127.0.0.1:${port + 21}`;
const container = `supabase_db_${project}`;
const run = (command, args, options = {}) => execFileSync(command, args, {
  encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], timeout: 60_000, ...options,
}).trim();
const docker = (args, options) => run("docker", args, options);
for (const name of [container, `supabase_kong_${project}`, `supabase_auth_${project}`]) {
  const labels = JSON.parse(docker(["inspect", "--format", "{{json .Config.Labels}}", name]));
  assert.equal(labels["com.supabase.cli.project"], project);
  assert.equal(realpathSync(labels["com.supabase.cli.workdir"]), fixture);
}
const cliEnv = { ...process.env };
delete cliEnv.SUPABASE_STACK;
const cli = (...args) => run("supabase", ["--workdir", fixture, ...args], { env: cliEnv });
const status = JSON.parse(cli("status", "--output-format", "json"));
assert.equal(status.linked_project, null);
assert.equal(status.API_URL, api);
assert.equal(new URL(status.DB_URL).host, `127.0.0.1:${port + 22}`);
const sql = (input) => docker(["exec", "-i", container, "psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"], { input });
const migration = readdirSync(join(root, "supabase/migrations")).find((name) => name.endsWith("_beta02_release_gate_owner_only.sql"));
assert.ok(migration);
const version = () => sql("select max(version) from supabase_migrations.schema_migrations;");
assert.equal(version(), phase === "fresh" ? migration.split("_")[0] : "20261127111139");
const gate = () => sql("select open_free_beta from public.application_beta_release where singleton;");
const reservations = () => sql("select count(*) from public.application_provider_reservations;");
assert.equal(sql("select enabled::text || ':' || weekly_max_executions from public.application_spending_policy;"), "false:0");
assert.equal(gate(), "f");
assert.equal(reservations(), "0");

const client = (key) => createClient(api, key, { auth: { autoRefreshToken: false, persistSession: false } });
const service = client(status.SERVICE_ROLE_KEY);
const anonymous = client(status.PUBLISHABLE_KEY);
async function founder(metadata = {}) {
  const email = `beta02-${randomUUID()}@example.test`;
  const password = randomUUID();
  const { data: created, error } = await service.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: metadata,
  });
  assert.ok(!error && created.user, "Synthetic account creation failed");
  const browser = client(status.PUBLISHABLE_KEY);
  const { data, error: signInError } = await browser.auth.signInWithPassword({ email, password });
  assert.ok(!signInError && data.session, "Synthetic password sign-in failed");
  return { id: created.user.id, browser, token: data.session.access_token };
}
const [ordinary, named, expired, suspended, banned, held, unverified] = await Promise.all([
  founder({ owner_administrator: true, access_role: "internal_tester", unlimited_scans: true, plan: "paid" }),
  founder(), founder(), founder(), founder(), founder(), founder(),
]);
const scan = randomUUID();

sql(`begin;
insert into public.application_beta_invitations (user_id, expires_at)
values ('${named.id}', now() + interval '1 hour'), ('${expired.id}', now() - interval '1 hour');
insert into public.application_user_access (user_id, access_role, account_suspended, deletion_requested_at)
values ('${suspended.id}', 'beta_member', true, null), ('${held.id}', 'beta_member', false, now());
update auth.users set email_confirmed_at = null where id = '${unverified.id}';
insert into public.scan (id, user_id, evidence, status) values ('${scan}', '${named.id}', 'Synthetic owner-only evidence', 'completed');
commit;`);
assert.ok(!(await service.auth.admin.updateUserById(banned.id, { ban_duration: "1h" })).error);

const snapshot = () => sql(`select jsonb_build_object(
  'release', (select to_jsonb(r) from public.application_beta_release r where singleton),
  'invitations', (select jsonb_agg(to_jsonb(i) order by i.user_id) from public.application_beta_invitations i),
  'profile', (select to_jsonb(p) from public.user_profiles p where user_id = '${ordinary.id}'),
  'restrictions', (select jsonb_agg(to_jsonb(a) order by a.user_id) from public.application_user_access a),
  'scan', (select to_jsonb(s) from public.scan s where id = '${scan}')
);`);
const privileges = () => sql(`select string_agg(privilege_type, ',' order by privilege_type)
from information_schema.table_privileges
where grantee='service_role' and table_schema='public' and table_name='application_beta_release';`);
if (phase === "upgrade") {
  assert.match(privileges(), /UPDATE/);
  const before = snapshot();
  copyFileSync(join(root, "supabase/migrations", migration), join(fixture, "supabase/migrations", migration));
  cli("migration", "up");
  assert.equal(version(), migration.split("_")[0]);
  assert.equal(snapshot(), before, "Populated migration must preserve data exactly");
}
assert.equal(privileges(), "SELECT");
assert.equal(sql("select has_table_privilege('service_role', 'public.application_beta_release', 'MAINTAIN');"), "f");

async function admission(founder, allowed) {
  const result = await founder.browser.rpc("application_beta_access");
  assert.equal(result.error, null);
  assert.equal(result.data, allowed);
}

try {
  await admission(named, true);
  for (const denied of [ordinary, expired, suspended, banned, held, unverified]) await admission(denied, false);
  assert.ok((await anonymous.rpc("application_beta_access")).error);
  const missing = sql(`begin;
    delete from public.application_beta_release where singleton;
    select public.application_beta_member('${named.id}');
    rollback;`);
  assert.equal(missing, "f", "Missing singleton fails closed even with a named grant");
  const runtimeRead = await service.from("application_beta_release").select("open_free_beta").single();
  assert.deepEqual(runtimeRead.data, { open_free_beta: false });

  for (const actor of [anonymous, ordinary.browser, service]) {
    const update = await actor.from("application_beta_release").update({ open_free_beta: true }).eq("singleton", true);
    assert.equal(update.error?.code, "42501");
  }
  for (const mutation of [
    service.from("application_beta_release").insert({ singleton: true }),
    service.from("application_beta_release").delete().eq("singleton", true),
  ]) assert.equal((await mutation).error?.code, "42501");
  assert.equal(gate(), "f");

  assert.equal(sql("update public.application_beta_release set open_free_beta=true where singleton and not open_free_beta returning open_free_beta;"), "t");
  await admission(ordinary, true);
  await admission(expired, true);
  for (const denied of [suspended, banned, held, unverified]) await admission(denied, false);
  const profile = await ordinary.browser.from("user_profiles").select("plan,scan_limit").eq("user_id", ordinary.id).single();
  assert.deepEqual(profile.data, { plan: "free", scan_limit: 3 });
  assert.ok((await ordinary.browser.from("user_profiles").update({ scan_limit: 999 }).eq("user_id", ordinary.id)).error);
  assert.ok((await ordinary.browser.from("application_user_access").insert({
    user_id: ordinary.id, access_role: "internal_tester", unlimited_scans: true,
  })).error);
  assert.deepEqual((await ordinary.browser.from("scan").select("id").eq("id", scan)).data, []);
  assert.deepEqual((await named.browser.from("scan").select("id").eq("id", scan)).data, [{ id: scan }]);
  for (const table of ["problem_intelligence", "opportunity_intelligence", "weekly_reports", "weekly_niches"]) {
    for (const actor of [anonymous, ordinary.browser, service]) {
      const denied = await actor.from(table).select("*", { head: true });
      assert.ok([401, 403, 404].includes(denied.status), "Shared intelligence must remain quarantined");
    }
  }

  if (phase === "fresh" && process.env.BETA02_APP_ACCEPTANCE === "1") {
    const capabilities = (token) => fetch("http://127.0.0.1:56800/api/user/capabilities", {
      redirect: "error",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    assert.equal((await capabilities()).status, 401);
    assert.equal((await capabilities(ordinary.token)).status, 200);
    assert.equal((await capabilities(unverified.token)).status, 403);
    for (const restricted of [suspended, banned, held]) {
      assert.ok([401, 403].includes((await capabilities(restricted.token)).status));
    }
    sql("revoke execute on function public.application_beta_access() from authenticated;");
    try {
      assert.equal((await capabilities(ordinary.token)).status, 503, "Unavailable admission RPC fails closed");
    } finally {
      sql("grant execute on function public.application_beta_access() to authenticated;");
    }
    assert.equal(sql("update public.application_beta_release set open_free_beta=false where singleton and open_free_beta returning open_free_beta;"), "f");
    const landing = await fetch("http://127.0.0.1:56800/", { redirect: "error" });
    assert.equal(landing.status, 200);
    assert.match(await landing.text(), /Public Beta is currently closed/);
    const closed = await capabilities(ordinary.token);
    assert.equal(closed.status, 403);
    assert.equal((await closed.json()).publicBeta, "closed");
    assert.equal((await capabilities(named.token)).status, 200);
    assert.equal((await capabilities(expired.token)).status, 403);
  }
} finally {
  sql("update public.application_beta_release set open_free_beta=false where singleton and open_free_beta;");
}
assert.equal(gate(), "f");
assert.equal(reservations(), "0");
assert.equal(sql("select enabled::text || ':' || weekly_max_executions from public.application_spending_policy;"), "false:0");
console.log(`${phase}: owner-only release writes, ordinary Free admission, named/expired grants, restrictions, fail-closed membership, owner isolation, quarantine and zero reservations verified.`);
