import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseParticipantReceipt } from "../lib/validation/participant-receipt.ts";

const [action, target, extra] = process.argv.slice(2);
const targets = {
  "active-local": { project: "saasscout-landing", port: "54322" },
  "disposable": { project: "beta04-fresh", port: "56322" },
};
const allowed = new Map([
  ["survey", ["survey", "idempotency_key"]],
  ["interactive_prototype", ["prototype", "request_id"]],
  ["external_mvp", ["external_mvp", "request_id"]],
  ["commercial_intent", ["commercial_intent", "request_id"]],
]);

function docker(args, input) {
  const result = spawnSync("docker", args, { input, encoding: "utf8", timeout: 15000 });
  if (result.status !== 0) throw new Error("Local support command failed.");
  return result.stdout.trim();
}

try {
  if (extra || !["locate", "erase"].includes(action) || !Object.hasOwn(targets, target) || process.stdin.isTTY)
    throw new Error("Specify locate or erase and an approved local target. Supply the private receipt through standard input.");
  const binding = await parseParticipantReceipt(readFileSync(0, "utf8").trim());
  if (!binding) throw new Error("Receipt could not be verified.");

  const { project, port } = targets[target];
  const name = `supabase_db_${project}`;
  const identity = docker(["inspect", name, "--format",
    '{{.State.Running}}|{{index .Config.Labels "com.supabase.cli.project"}}|{{(index (index .NetworkSettings.Ports "5432/tcp") 0).HostPort}}']);
  if (identity !== `true|${project}|${port}`) throw new Error("Unexpected local database target.");
  const sql = (input) => docker(["exec", "-i", name, "psql", "-XqAt",
    "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"], input);
  if (sql("select count(*), max(version) from supabase_migrations.schema_migrations;") !== "60|20261128103020")
    throw new Error("Unexpected migration ledger.");

  const [table, keyColumn] = allowed.get(binding.method);
  const match = `select s.owner_id, s.id
    from public.validation_${table}_submissions s
    join public.validation_${table}_publications p on p.id = s.publication_id and p.owner_id = s.owner_id
    where s.${keyColumn} = '${binding.requestId}' and p.token_hash = '${binding.publicationHash}'`;
  const result = action === "erase"
    ? sql(`select public.validation_erase_public_response('${binding.method}', owner_id, id) from (${match}) matched;`)
    : sql(match + ";");
  if (!result || result === "f") {
    process.exitCode = 2;
    console.error("No matching submission. Nothing changed.");
  } else if (action === "erase") {
    if (result !== "t") throw new Error("Unexpected local support result.");
    console.log("Matching response erased.");
  } else {
    console.log(`Verified method, owner ID and submission ID: ${binding.method}|${result}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Local support command failed.");
  process.exitCode = 1;
}
