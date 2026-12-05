import assert from "node:assert/strict";
import test from "node:test";
import { discoveryModelMessages } from "../lib/intelligence/discovery-model-prompt.ts";
import { problemIntelligenceMessages, solutionIntelligenceMessages } from "../lib/scan/safe-prompt-builders.ts";
import { commercialCompletion, commercialModel, COMMERCIAL_OUTPUT_LIMITS, isCommercialCompletionEnvelope } from "../lib/spending/commercial-openrouter.ts";
import { countOpenRouterInputTokens, OPENROUTER_INPUT_TOKEN_LIMIT } from "../lib/spending/openrouter-input.ts";
import { weeklyEditorialMessages } from "../lib/weekly-editorial/model-prompt.ts";

const intent = { market: "Identity screening", audience: "", region: "" };
const input = { intent, evidence: [{ evidenceId: "external-snippet-001", sourceKind: "external_snippet" as const, content: "An agency reports operating an existing screening control." }] };
const requests = {
  discovery: discoveryModelMessages([], []),
  "scan-problem": problemIntelligenceMessages(input),
  "scan-solution": solutionIntelligenceMessages(input),
  weekly: weeklyEditorialMessages([]),
};

test("commercial workflows use the bounded reasoning model and provider route", () => {
  for (const workflow of Object.keys(requests) as (keyof typeof requests)[]) {
    const body = commercialCompletion(workflow, requests[workflow]);
    assert.equal(body.model, "openai/gpt-5.4");
    assert("max_completion_tokens" in body);
    assert.equal(body.max_completion_tokens, COMMERCIAL_OUTPUT_LIMITS[workflow]);
    assert.equal(body.response_format.type, workflow === "scan-problem" ? "json_schema" : "json_object");
    assert(isCommercialCompletionEnvelope(body));
    assert(countOpenRouterInputTokens(body.messages) < OPENROUTER_INPUT_TOKEN_LIMIT);
    assert.equal(isCommercialCompletionEnvelope({ ...body, stream: true }), false);
    assert.equal(isCommercialCompletionEnvelope({ ...body, temperature: 1 }), false);
    assert.equal(isCommercialCompletionEnvelope({ ...body, provider: { ...body.provider, allow_fallbacks: true } }), false);
  }
});

test("Scan problem dispatch requires the exact strict response schema and counts its input", () => {
  const body = commercialCompletion("scan-problem", requests["scan-problem"]);
  assert("max_completion_tokens" in body);
  assert.equal(body.max_completion_tokens, 4_200);
  assert.equal(body.reasoning.effort, "low");
  assert.equal(body.response_format.type, "json_schema");
  const evidenceId = body.response_format.json_schema.schema.$defs.reference.anyOf[0].properties.evidenceId as { pattern: string };
  const evidenceIdPattern = new RegExp(evidenceId.pattern);
  assert(evidenceIdPattern.test("pasted-evidence-001"));
  assert(!evidenceIdPattern.test("pasted-evidence-001','relevance':'primary"));
  assert(isCommercialCompletionEnvelope(JSON.parse(JSON.stringify(body))));
  assert(countOpenRouterInputTokens(body.messages, body.response_format) > countOpenRouterInputTokens(body.messages));
  assert(!isCommercialCompletionEnvelope({ ...body, response_format: { type: "json_object" } }));
  const altered = { ...body.response_format.json_schema, strict: false };
  assert(!isCommercialCompletionEnvelope({ ...body, response_format: { type: "json_schema", json_schema: altered } }));
});

test("a rollback requires an explicit model setting and never adds a fallback", () => {
  const rolledBack = commercialCompletion("discovery", requests.discovery, commercialModel("openai/gpt-4.1-mini"));
  assert.equal(rolledBack.model, "openai/gpt-4.1-mini");
  assert("max_tokens" in rolledBack);
  assert.equal(rolledBack.max_tokens, 3200);
  assert.equal(rolledBack.provider.allow_fallbacks, false);
  assert.throws(() => commercialModel("openai/model-unknown"), /Unsupported commercial/);
});

test("commercial prompts distinguish controls, inferences, and corroboration", () => {
  assert.match(requests.discovery[1].content, /existing control[\s\S]*does not show failure/);
  assert.match(requests.discovery[1].content, /problems: \[\]/);
  assert.match(requests["scan-problem"][1].content, /reason in every inference entry/);
  assert.match(requests["scan-solution"][1].content, /choose validate_first and not_ready/);
  assert.match(requests.weekly[0].content, /only when distinct origins materially support an unresolved issue/);
});
