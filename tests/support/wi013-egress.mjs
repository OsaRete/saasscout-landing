// Preload only in the isolated Next process. Never forward a provider URL.
import assert from "node:assert/strict";
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { randomBytes } from "node:crypto";
import { reportFor } from "./beta05-weekly-fixture.mjs";
const directory = process.env.WI013_TMP;
assert.match(directory, /^\/private\/tmp\/wi013\.[a-zA-Z0-9]+$/);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:58121");
assert.equal(process.env.WEEKLY_PUBLIC_DOCUMENTS, undefined);
const fixture = () => JSON.parse(readFileSync(directory + "/fixture.json", "utf8"));
globalThis.Date = class extends Date {
  constructor(...args) { super(...(args.length ? args : [fixture().now])); }
};
const local = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (["http://127.0.0.1:58121", "http://127.0.0.1:3189"].includes(url.origin)) {
    const response = await local(input, { ...init, redirect: "error" });
    // Let a second local session act after commit, before the handler sees the finalize acknowledgement.
    if (url.pathname.endsWith("/rpc/weekly_finalize") && response.ok && existsSync(directory + "/pause")) {
      appendFileSync(directory + "/committed", "ready");
      for (let i = 0; i < 200 && existsSync(directory + "/pause"); i++) await delay(10);
      assert.ok(!existsSync(directory + "/pause"), "Local post-commit gate timed out");
    }
    return response;
  }
  const { mode, date, period } = fixture();
  const log = (step) => appendFileSync(directory + "/dispatch.log", period + " " + step + "\n");
  const id = randomBytes(12).toString("hex");
  if (url.origin === "https://serpapi.com" && url.pathname === "/search.json") {
    assert.equal(url.searchParams.get("api_key"), "fixture");
    const host = /site:([a-z.-]+)/.exec(url.searchParams.get("q"))[1];
    const i = host.charCodeAt(0) - 97;
    log(host);
    if (mode === "partial" && i === 1) throw new DOMException("Synthetic", "TimeoutError");
    const data = {
      recovered: ["Our finance staff reported mismatched invoice credits during quarterly reconciliation.", "We found manual review delays in matching invoice exceptions for local vendors."],
      approved: ["The handbook documents invoice matching for authorized credit adjustments."],
      primary: ["Our staff manually review invoice matching errors in the regional ledger.", "We found mismatched credits during reconciliation of overseas vendor refunds."],
      fallback: [null, null, "Teams reported invoice exceptions after reconciliation of batch uploads.", "The audit found manual review delays in matching invoices with shipment identifiers."],
      monitoring: ["The guide documents how the invoice matching workflow handles approvals."],
      correction: ["The manual documents how credit reconciliation supports automatic imports."],
      empty: ["We observed manual review for invoice matching errors."],
    }[mode]?.[i];
    return Response.json({ search_metadata: { status: "Success", id }, organic_results: !data ? [] : [
      { link: "https://" + host + "/" + period, title: mode + " audit " + host, snippet: data, date: mode === "empty" ? "yesterday" : date },
    ] });
  }
  if (url.origin === "https://openrouter.ai" && url.pathname === "/api/v1/chat/completions") {
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer fixture");
    const { messages, model } = JSON.parse(init.body);
    assert.equal(model, "openai/gpt-5.4");
    assert.doesNotMatch(init.body, /WI013_PRIVATE/);
    log("model");
    const report = reportFor(JSON.parse(messages[1].content));
    const content = mode === "correction" && !messages[0].content.includes("last response failed") ? "{}" : JSON.stringify(report);
    return Response.json({ id: "gen-" + id, choices: [{ finish_reason: "stop", message: { content } }] });
  }
  throw new Error("External network disabled");
};
