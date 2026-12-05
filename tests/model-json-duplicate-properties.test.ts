import assert from "node:assert/strict";
import test from "node:test";
import { parseDiscoveryAnalysis } from "../lib/intelligence/discovery-response-normalization.ts";
import { DuplicateJsonPropertyError, parseUniqueJson } from "../lib/parse-unique-json.ts";
import { parseStrictModelJson } from "../lib/scan/model-json.ts";
import { validateEditorialOutput, WeeklyQualityError } from "../lib/weekly-editorial/quality.ts";
import { parseWeeklyModelResponse, WeeklyModelResponseError } from "../lib/weekly-model-output.ts";

test("rejects decoded duplicate keys within a nested object", () => {
  assert.throws(
    () => parseUniqueJson(String.raw`{"items":[{"source\u0049d":"one","sourceId":"two"}]}`),
    DuplicateJsonPropertyError,
  );
});

test("preserves strings and repeated keys in separate objects", () => {
  const json = String.raw`{"items":[{"sourceId":"{ \"key\": 1 }"},{"sourceId":"two"}]}`;
  assert.deepEqual(parseUniqueJson(json), JSON.parse(json));
});

test("Discovery rejects an overwritten problems field in a valid fence", () => {
  const failedShape = '{"summary":"Insufficient public evidence","problems":[{}],"problems":[]}';
  assert.throws(() => parseDiscoveryAnalysis("```json\n" + failedShape + "\n```", []), DuplicateJsonPropertyError);
  assert.deepEqual(parseDiscoveryAnalysis('{"summary":"Insufficient public evidence","problems":[]}', []).problems, []);
});

test("Scan rejects ambiguity and retains its existing error code", () => {
  assert.throws(() => parseStrictModelJson('{"finding":{"summary":"one","summary":"two"}}'), {
    code: "model_invalid_json",
  });
});

test("both Weekly parsers reject duplicate properties and preserve valid inputs", () => {
  const clean = '{"brief":[],"opportunities":[]}';
  const invalid = '{"brief":[{}],"brief":[],"opportunities":[]}';
  assert.throws(() => validateEditorialOutput(invalid, []), WeeklyQualityError);
  assert.throws(() => parseWeeklyModelResponse(invalid), WeeklyModelResponseError);
  assert.deepEqual(validateEditorialOutput(clean, []), { brief: [], opportunities: [] });
  assert.equal(parseWeeklyModelResponse("```json\n" + clean + "\n```").parserStrategy, "json_fence");
});
