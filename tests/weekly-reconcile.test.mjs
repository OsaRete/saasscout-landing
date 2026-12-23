import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { WeeklyDeadline } from "../lib/weekly-editorial/deadline.ts";
import { weeklyCalendar } from "../lib/weekly-editorial/period.ts";

// Exercise the actual handler with closed imports, a monotonic clock and no external transport.
const route = ts.transpileModule(readFileSync(new URL("../app/api/cron/route.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
async function reconcile({ first = "no_edition", recovered = "coverage", release = "coverage_published",
  elapsed = 0, enabled = true, failTerminal = false } = {}) {
  let ms = 0;
  const calls = [], events = [];
  const modules = {
    "node:crypto": crypto,
    "@/lib/supabase/server-admin": { createSupabaseAdminClient: () => ({}) },
    "@/lib/weekly-editorial/period": { weeklyCalendar },
    "@/lib/weekly-editorial/deadline": { WeeklyDeadline: class extends WeeklyDeadline {
      constructor() { super(() => ms); }
    } },
    "@/lib/weekly-editorial/generation": {
      async weeklyPhase(_db, clock, id, phase, started, preparation, publication) {
        assert.equal(phase, "reconcile");
        if (started) return;
        events.push({ preparation, publication });
        if (failTerminal && events.length === 1) throw Error("write failed");
        clock.require(3000, 165000);
      },
      async prepareWeeklyEdition() {
        calls.push("finalize");
        ms = elapsed;
        return recovered;
      },
      async publishWeeklyEdition(_db, isReconcile, clock) {
        assert.equal(isReconcile, true);
        calls.push("release");
        if (calls.length === 1) return first;
        clock.require(6000, 165000);
        ms += 3000;
        if (release instanceof Error) throw release;
        return release;
      },
    },
  };
  const exports = {};
  vm.runInNewContext(route, { exports, require: name => modules[name], crypto, Response, URL,
    console: { info() {}, warn() {} }, fetch() { throw Error("blocked"); },
    Date: class extends Date { constructor() { super("2032-03-01T10:30:00Z"); } },
    process: { env: { CRON_SECRET: "local", WEEKLY_SCHEDULED_GENERATION_ENABLED: "true",
      WEEKLY_PUBLICATION_ENABLED: String(enabled) } },
  });
  assert.equal(exports.maxDuration, 180);
  const response = await exports.GET(new Request("http://localhost/api/cron?phase=reconcile",
    { headers: { authorization: "Bearer local" } }));
  return { calls, events, status: response.status, body: await response.json() };
}

for (const [first, recovered, release] of [
  ["no_edition", "coverage", "coverage_published"],
  ["incomplete", "monitoring", "review_pending"],
  ["no_edition", "opportunity", "coverage_published"],
  ["incomplete", "opportunity", "published"],
  ["no_edition", "coverage", "policy_disabled"],
  ["no_edition", "coverage", "publication_unauthorized"],
  ["incomplete", "monitoring", "outside_window"],
]) test(`Reconcile ${first} → ${recovered} → ${release}`, async () => {
  const r = await reconcile({ first, recovered, release });
  assert.deepEqual(r.calls, ["release", "finalize", "release"]);
  assert.deepEqual(r.events, [{ preparation: recovered, publication: release }]);
  assert.deepEqual(r.body, r.events[0]);
  assert.equal(r.status, 200);
});

test("no release after unsuccessful recovery, no acquisition after a release, flags respected", async () => {
  for (const recovered of ["research", "deadline", "claim_expired", "claim_unavailable", "storage", "budget"]) {
    const r = await reconcile({ recovered });
    assert.deepEqual(r.calls, ["release", "finalize"]);
    assert.equal(r.status, recovered === "claim_unavailable" ? 200 : 503);
  }
  for (const first of ["published", "coverage_exists", "already_published", "review_pending"]) {
    assert.deepEqual((await reconcile({ first })).calls, ["release"]);
  }
  assert.deepEqual((await reconcile({ enabled: false })).calls, ["finalize"]);
});

test("late finalize reserves time for both release and terminal persistence", async () => {
  const late = await reconcile({ elapsed: 158000 });
  assert.equal(late.body.publication, "coverage_published");
  const held = await reconcile({ elapsed: 159001 });
  assert.deepEqual(held.calls, ["release", "finalize"]);
  assert.equal(held.status, 503);
  assert.deepEqual(held.events, [{ preparation: "coverage", publication: "publication_deadline" }]);
});

test("a release or terminal write failure never overwrites the known preparation result", async () => {
  for (const release of [Error("no acknowledgement"), "invalid_draft", "incomplete", "no_edition"]) {
    const r = await reconcile({ release });
    assert.equal(r.status, 503);
    assert.deepEqual(r.calls, ["release", "finalize", "release"]);
    assert.deepEqual(r.events, [{ preparation: "coverage", publication: release instanceof Error ? "unconfirmed" : release }]);
  }
  const r = await reconcile({ failTerminal: true });
  assert.equal(r.status, 503);
  assert.deepEqual(r.events, Array(2).fill({ preparation: "coverage", publication: "coverage_published" }));
});
