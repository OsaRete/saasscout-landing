import assert from "node:assert/strict";
import test from "node:test";
import { WeeklyDeadline, WeeklyDeadlineError } from "../lib/weekly-editorial/deadline.ts";
import { configuredWeeklyPlan, prepareWeeklyEdition, sufficientEvidence } from "../lib/weekly-editorial/generation.ts";
import { weeklyPublisher, type EditorialSource } from "../lib/weekly-editorial/contract.ts";

test("group publisher aliases and require independent problems in one beat", () => {
  assert.equal(weeklyPublisher("reports.gao.gov"), weeklyPublisher("www.gao.gov"));
  assert.notEqual(weeklyPublisher("www.auditor.ca.gov"), weeklyPublisher("audit.wa.gov.au"));
  const a = { origin: "audit.wa.gov.au", evidenceRole: "problem", beat: "invoice-reconciliation" } as EditorialSource;
  const b = { ...a, origin: "www.auditor.ca.gov" };
  assert.equal(sufficientEvidence([a, b]), true);
  assert.equal(sufficientEvidence([a, { ...b, beat: "disbursement-controls" }]), false);
  assert.equal(sufficientEvidence([a, { ...b, evidenceRole: "context" }]), false);
  assert.equal(sufficientEvidence([a, { ...b, origin: "www.audit.wa.gov.au" }]), false);
  assert.equal(sufficientEvidence([a,b,...Array(7).fill(a)]),false);
});

test("deadline caps acquisition, conditional replacement and the persistence reserve", async (t) => {
  const hosts = [..."abcdef"].map((prefix) => prefix + "-example.org");
  const plan = hosts.map((host) => ({ beat: "invoice-reconciliation", hosts: [host] }));
  const env = { WEEKLY_PUBLIC_SOURCE_HOSTS: hosts.join(","), WEEKLY_PUBLIC_SOURCE_PLAN: JSON.stringify(plan),
    WEEKLY_PUBLIC_DOCUMENTS: "", VERCEL_DEPLOYMENT_ID: "dpl_fixture", OPENROUTER_API_KEY: "fixture",
    SERPAPI_API_KEY: "fixture", SAASSCOUT_COMMERCIAL_MODEL: "openai/gpt-5.4" };
  for (const [key, value] of Object.entries(env)) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  assert.equal(configuredWeeklyPlan()?.plan.length,6);
  process.env.WEEKLY_PUBLIC_DOCUMENTS = JSON.stringify([{ beat: plan[0].beat, url: "https://a-example.org/report" }]);
  assert.equal(configuredWeeklyPlan(),null,"reject plans that cannot fit before any spend");
  process.env.WEEKLY_PUBLIC_DOCUMENTS = "";
  const claim = { id: "00000000-0000-4000-8000-000000000011", attempt: 1, period: "2026-11-30",
    research_start: "2026-11-23T07:00:00Z", research_end: "2026-11-30T07:00:00Z" };
  async function run(mode: string) {
    let ms=0, searches=0, models=0, debits=0;
    const deadline = new WeeklyDeadline(() => ms);
    const db = {
      rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: async () => {
        if (name === "weekly_editorial_dispatch") debits++;
        if (mode === "receipt" && name === "weekly_receipt") return { error: true };
        if (name === "weekly_finalize") return { data: args.p_code || "monitoring" };
        return { data: name === "weekly_begin" ? [claim] : true };
      }}),
      from: () => ({ select() { return this; }, lt() { return this; }, not() { return this; },
        order() { return this; }, limit() { return this; }, abortSignal: async () => ({ data: [] }) }),
    } as unknown as Parameters<typeof prepareWeeklyEdition>[0];
    const outcome = await prepareWeeklyEdition(db, () => new Date("2026-11-30T07:20Z"), async (input, init) => {
      assert.equal(init?.redirect,"error");
      assert.ok(init.signal);
      if (String(input).startsWith("https://serpapi.com")) {
        searches++;
        ms += mode === "late" ? 38_000 : 7_000;
        return Response.json({ search_metadata: { status: "Success", id: String(searches).padStart(24,"0") },
          organic_results: searches === 1 ? [{link:"https://a-example.org/report", title:"Audit",
            snippet:"The guide documents invoice reconciliation procedures for credit matching.", date:"2026-11-26"}] : [] });
      }
      const [source] = JSON.parse(JSON.parse(String(init.body)).messages[1].content);
      models++;
      ms += mode === "slow" ? 61_000 : 42_000;
      const content = models === 1 ? "{}" : JSON.stringify({ brief: [{sourceId:source.id, excerpt:source.excerpt,
        interpretation:"The guide describes a documented control."}], opportunities:[] });
      return Response.json({id:"gen-" + models, choices:[{ finish_reason:"stop", message:{content} }]});
    }, deadline);
    assert.equal(debits, searches + models);
    return { outcome, searches, models, ms };
  }
  assert.deepEqual(await run("full"),{outcome:"monitoring",searches:6,models:2,ms:126_000});
  assert.deepEqual(await run("late"),{outcome:"deadline",searches:1,models:0,ms:38_000});
  assert.deepEqual(await run("slow"),{outcome:"deadline",searches:6,models:1,ms:103_000});
  assert.deepEqual(await run("receipt"),{outcome:"storage",searches:1,models:0,ms:7_000});
  let ms=0;
  const clock=new WeeklyDeadline(()=>ms);
  ms=150_000;
  assert.throws(()=>clock.require(1),WeeklyDeadlineError);
  assert.ok(clock.signal());
  ms=165_000;
  assert.throws(()=>clock.signal(),WeeklyDeadlineError);
});
