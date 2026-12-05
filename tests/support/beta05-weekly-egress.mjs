import assert from "node:assert/strict";
import { appendFileSync, readFileSync } from "node:fs";
import { reportFor, sources } from "./beta05-weekly-fixture.mjs";
import { mockAcceptanceProvider } from "./beta-acceptance-provider.mjs";

const FixtureDate = Date;
globalThis.Date = class extends Date {
  constructor(...args) {
    super(...(args.length ? args : [readFileSync(process.env.BETA05_CLOCK, "utf8").trim()]));
  }
};
const localFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (["http://127.0.0.1:57521", "http://127.0.0.1:3150"].includes(url.origin))
    return localFetch(input, { ...init, redirect: "error" });
  const mode = readFileSync(process.env.BETA05_MODE, "utf8").trim();
  const log = (message) => appendFileSync(process.env.BETA_ACCEPTANCE_PROVIDER_LOG, message + "\n");
  if (url.href.startsWith("https://serpapi.com/search.json?") && url.searchParams.get("api_key") === "beta05-disposable-search") {
    assert.doesNotMatch(url.href, /SYNTHETIC_PRIVATE_/);
    log("weekly-search");
    if (mode === "search-timeout") throw new DOMException("Fixture timeout", "TimeoutError");
    if (mode === "search-failure") return Response.json({ error: "Fixture provider unavailable" }, { status: 502 });
    const search = url.searchParams.get("q");
    const data = search.includes('"invoice reconciliation"') ? sources.slice(0, mode === "insufficient" ? 1 : mode === "contradictory" ? 3 : 2) : [];
    return Response.json({ search_metadata: {
      id: search.includes("user access review") ? "000000000000000000000002" : "000000000000000000000001",
      status: "Success",
    }, organic_results: [
      ...data,
      ...data.slice(0, 1).map((source) => ({ ...source, link: "https://example.net/syndicated", title: "Synthetic syndicated copy",
        snippet: source.snippet + " More context outside the copied report." })),
      { title: "Excluded host", link: "https://www.reddit.com/r/example/", snippet: "This text must stay outside the editorial provider prompt." },
    ] });
  }
  if (url.href === "https://openrouter.ai/api/v1/chat/completions" && typeof init?.body === "string") {
    const body = JSON.parse(init.body);
    const system = body.messages?.[0]?.content;
    if (system?.startsWith("You edit a weekly market intelligence brief.") ||
        system?.startsWith("Edit a concise SaaSScout Weekly intelligence brief.")) {
      const prompt = body.messages[1].content;
      assert.doesNotMatch(prompt, /SYNTHETIC_PRIVATE_|Excluded host|Synthetic syndicated copy/);
      assert(["openai/gpt-4.1-mini", "openai/gpt-5.4"].includes(body.model));
      assert.equal(body.max_completion_tokens ?? body.max_tokens, body.model === "openai/gpt-5.4" ? 4000 : 3000);
      log("weekly-model");
      if (mode === "model-timeout") throw new DOMException("Fixture timeout", "TimeoutError");
      if (mode === "model-failure") return Response.json({ error: "Fixture provider unavailable" }, { status: 502 });
      const output = reportFor(JSON.parse(prompt), mode);
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(output) } }] });
    }
    if (/external-snippet-\d+/.test(body.messages?.[1]?.content ?? "")) {
      assert.doesNotMatch(init.body, /SYNTHETIC_PRIVATE_|Investigate when mismatched credit identifiers|Credit exceptions may deserve closer review/);
    }
    const mocked = await mockAcceptanceProvider(url, init);
    if (mocked) return mocked;
  }
  appendFileSync(process.env.BETA05_EGRESS, url.origin + "\n");
  throw new Error("BETA-05 fixture rejected non-loopback egress at " + FixtureDate.now());
};
