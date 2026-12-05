import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { parseDiscoveryAnalysis } from "../lib/intelligence/discovery-response-normalization.ts";
import { discoveryModelMessages } from "../lib/intelligence/discovery-model-prompt.ts";
import { validateAnalyzeEvidenceOutput } from "../lib/scan/output-validation.ts";
import { validateSolutionIntelligenceOutput } from "../lib/scan/solution-intelligence.ts";
import * as candidate from "../lib/scan/safe-prompt-builders.ts";
import { countOpenRouterInputTokens, OPENROUTER_INPUT_TOKEN_LIMIT } from "../lib/spending/openrouter-input.ts";

const fixture = JSON.parse(readFileSync(new URL("../tests/support/beta07b-ai-quality-benchmark.json", import.meta.url), "utf8"));
const [mode, directory, responsesFile] = process.argv.slice(2);
assert.ok((mode === "prepare" || mode === "blind") && directory, "Usage: beta07-ai-benchmark.mjs prepare <private-dir> | blind <private-dir> <responses.json>");
const output = resolve(directory);
const save = (name, value) => writeFileSync(join(output, name), JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });

function source(variant, path) {
  return variant === "baseline"
    ? execFileSync("git", ["show", `${fixture.baselineCommit}:${path}`], { encoding: "utf8" })
    : readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

function discoveryMessages(file, evidence) {
  const ast = ts.createSourceFile("discovery.ts", file, ts.ScriptTarget.Latest, true);
  let prompt;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === "prompt" &&
        node.initializer && ts.isTemplateExpression(node.initializer)) prompt = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(prompt);
  const inputs = {
    "replacementCount || 8": "8",
    "JSON.stringify(evidence)": JSON.stringify(evidence),
    "JSON.stringify(moatSources.map(({ title, snippet }) => ({ title: title.slice(0, 200), snippet: snippet?.slice(0, 800) ?? null })))": "[]",
  };
  let content = prompt.head.text;
  for (const span of prompt.templateSpans) {
    const expression = span.expression.getText(ast);
    assert.ok(Object.hasOwn(inputs, expression), "Unexpected Discovery template input");
    content += inputs[expression] + span.literal.text;
  }
  const system = file.match(/content: "(Treat source text and prior analysis[^"]+)"/)?.[1];
  assert.ok(system);
  return [{ role: "system", content: system }, { role: "user", content }];
}

function caseEvidence(member) {
  const external = member.evidence.map((id, index) => {
    const row = fixture.sources[id];
    return { evidenceId: `discovery-evidence-${index + 1}`, sourceGroup: row.sourceGroup, title: row.publisher,
      url: row.url, snippet: row.excerpt, sourceType: "google_search", publishedAt: null, collectedAt: fixture.asOf };
  });
  const groups = new Map();
  for (const { sourceGroup, snippet } of external) {
    groups.set(sourceGroup, [...(groups.get(sourceGroup) ?? []), snippet]);
  }
  const evidence = Array.from(groups.values(), (excerpts, index) => ({
    evidenceId: `external-snippet-${String(index + 1).padStart(3, "0")}`,
    sourceKind: "external_snippet",
    content: excerpts.join("\n\n"),
  }));
  return { external, evidence };
}

if (mode === "prepare") {
  mkdirSync(output, { mode: 0o700 });
  const scratch = mkdtempSync(join(tmpdir(), "saasscout-prompt-baseline-"));
  try {
    for (const name of ["safe-prompt-builders.ts", "evidence-envelope.ts"]) {
      writeFileSync(join(scratch, name), source("baseline", `lib/scan/${name}`), { mode: 0o600 });
    }
    const baseline = await import(pathToFileURL(join(scratch, "safe-prompt-builders.ts")).href);
    const requests = [];
    const key = {};
    for (const member of fixture.cases) {
      const { external, evidence } = caseEvidence(member);
      const scan = { intent: { market: member.intent, audience: "", region: "" }, evidence };
      for (const [variant, builder] of Object.entries({ baseline, candidate })) {
        const problemSource = source(variant, "lib/scan/problem-intelligence-service.ts");
        const problemSystem = variant === "baseline"
          ? problemSource.match(/"(You analyze evidence and return structured[^"]+)"/)?.[1]
          : builder.problemIntelligenceMessages(scan)[0].content;
        assert.ok(problemSystem);
        const stages = [
          { stage: "discovery", temperature: .25, max_tokens: 3200,
            messages: variant === "baseline"
              ? discoveryMessages(source(variant, "lib/intelligence/discover-opportunities-workflow.ts"), external)
              : discoveryModelMessages(external, [], 8) },
          { stage: "scan-problem", temperature: .1, max_tokens: 2400, response_format: { type: "json_object" },
            messages: [{ role: "system", content: problemSystem }, { role: "user", content: builder.buildAnalyzeEvidencePrompt(scan) }] },
          { stage: "scan-solution", temperature: .25, max_tokens: 3200, response_format: { type: "json_object" },
            messages: [{ role: "system", content: "You produce evidence-grounded Solution Intelligence as strict JSON only." },
              { role: "user", content: builder.buildSolutionIntelligencePrompt(scan) }] },
        ];
        for (const { stage, ...request } of stages) {
          const blindId = randomUUID();
          const inputTokensWithReserve = countOpenRouterInputTokens(request.messages);
          assert.ok(inputTokensWithReserve <= OPENROUTER_INPUT_TOKEN_LIMIT);
          key[blindId] = { variant, caseId: member.id, stage };
          requests.push({ blindId, inputTokensWithReserve, body: {
            model: fixture.model, ...request,
            provider: { only: ["openai"], allow_fallbacks: false, require_parameters: true },
          } });
        }
      }
    }
    const requestHash = createHash("sha256").update(JSON.stringify(requests.map(({ body }) => body))).digest("hex");
    requests.sort((a, b) => a.blindId.localeCompare(b.blindId));
    save("requests.json", requests);
    save("operator-key.json", key);
    const boundedInput = requests.reduce((total, row) => total + row.inputTokensWithReserve, 0);
    const boundedOutput = requests.reduce((total, row) => total + row.body.max_tokens, 0);
    console.log(JSON.stringify({ requests: requests.length, boundedInput, boundedOutput, requestHash, dispatches: 0 }));
  } finally {
    rmSync(scratch, { recursive: true });
  }
} else {
  assert.ok(responsesFile, "Supply the approved run responses as a JSON object keyed by blind ID");
  const key = JSON.parse(readFileSync(join(output, "operator-key.json"), "utf8"));
  const responses = JSON.parse(readFileSync(responsesFile, "utf8"));
  assert.ok(responses && Object.keys(responses).length === Object.keys(key).length);
  const cases = new Map(fixture.cases.map((member) => [member.id, member]));
  const review = Object.entries(key).map(([blindId, { caseId, stage }]) => {
    const response = responses[blindId];
    assert.ok(typeof response === "string" && response.length > 0 && response.length <= 50_000, "Missing or oversized response");
    const member = cases.get(caseId);
    const { external, evidence } = caseEvidence(member);
    let contractPassed = false;
    try {
      if (stage === "discovery") {
        const parsed = parseDiscoveryAnalysis(response, external);
        const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(response);
        contractPassed = parsed.problems.length === JSON.parse(fenced?.[1] ?? response).problems.length;
      } else {
        const validate = stage === "scan-problem" ? validateAnalyzeEvidenceOutput : validateSolutionIntelligenceOutput;
        validate(JSON.parse(response), { evidenceIds: evidence.map(({ evidenceId }) => evidenceId) });
        contractPassed = true;
      }
    } catch { /* Keep rejected outputs in the blinded packet for audit. */ }
    return { blindId, caseId, stage, intent: member.intent,
      sources: member.evidence.map((id) => fixture.sources[id]), judgingNotes: member.review, contractPassed, response };
  }).sort((a, b) => a.blindId.localeCompare(b.blindId));
  save("reviewer-packet.json", { rubric: fixture.evaluation, review });
  console.log(`Prepared ${review.length} blinded responses for human review.`);
}
