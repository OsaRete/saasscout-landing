import { isDeepStrictEqual } from "node:util";
import { analyzeEvidenceResponseSchema } from "../scan/output-validation.ts";
import { DEFAULT_COMMERCIAL_MODEL } from "./commercial-model-id.ts";

export { COMMERCIAL_CANONICAL_MODEL, DEFAULT_COMMERCIAL_MODEL } from "./commercial-model-id.ts";
const PREVIOUS_COMMERCIAL_MODEL = "openai/gpt-4.1-mini";

export const COMMERCIAL_PRICE_PER_MILLION = { prompt: 2.5, completion: 15, request: 0 } as const;
export const COMMERCIAL_SOLUTION_TIMEOUT_MS = 120_000;
export const COMMERCIAL_OUTPUT_LIMITS = {
  discovery: 4_000,
  "scan-problem": 4_200,
  "scan-solution": 4_800,
  weekly: 4_000,
} as const;

type CommercialWorkflow = keyof typeof COMMERCIAL_OUTPUT_LIMITS;
type PromptMessage = { role: "system" | "user"; content: string };
const previousLimits = { discovery: 3200, "scan-problem": 2400, "scan-solution": 3200, weekly: 3000 };
const route = { only: ["openai"], allow_fallbacks: false, require_parameters: true };
const scanProblemFormat = {
  type: "json_schema",
  json_schema: { name: "scan_problem_v1", strict: true, schema: analyzeEvidenceResponseSchema() },
} as const;

export function commercialModel(configured = process.env.SAASSCOUT_COMMERCIAL_MODEL): string {
  if (!configured || configured === DEFAULT_COMMERCIAL_MODEL) return DEFAULT_COMMERCIAL_MODEL;
  if (configured === PREVIOUS_COMMERCIAL_MODEL) return PREVIOUS_COMMERCIAL_MODEL;
  throw new Error("Unsupported commercial OpenRouter model configuration.");
}

export function commercialCompletion(
  workflow: CommercialWorkflow,
  messages: PromptMessage[],
  model = commercialModel(),
) {
  const common = { model, messages, stream: false as const, response_format: { type: "json_object" as const } };
  if (model === DEFAULT_COMMERCIAL_MODEL) {
    return {
      ...common,
      response_format: workflow === "scan-problem" ? structuredClone(scanProblemFormat) : common.response_format,
      max_completion_tokens: COMMERCIAL_OUTPUT_LIMITS[workflow],
      reasoning: { effort: workflow === "scan-solution" || workflow === "scan-problem" ? "low" : "medium", exclude: true },
      service_tier: "default" as const,
      provider: { ...route, max_price: COMMERCIAL_PRICE_PER_MILLION },
    };
  }
  return { ...common, max_tokens: previousLimits[workflow], provider: route };
}

export function isCommercialCompletionEnvelope(body: Record<string, unknown>): boolean {
  const fields = ["model", "messages", "stream", "response_format", "max_completion_tokens", "reasoning", "service_tier", "provider"];
  const reasoning = body.reasoning as Record<string, unknown> | undefined;
  const provider = body.provider as Record<string, unknown> | undefined;
  const price = provider?.max_price as Record<string, unknown> | undefined;
  const format = body.response_format as Record<string, unknown> | undefined;
  const scanProblem = body.max_completion_tokens === COMMERCIAL_OUTPUT_LIMITS["scan-problem"];
  const scan = scanProblem || body.max_completion_tokens === COMMERCIAL_OUTPUT_LIMITS["scan-solution"];
  const formatAllowed = scanProblem
    ? isDeepStrictEqual(format, scanProblemFormat)
    : !!format && format.type === "json_object" && Object.keys(format).length === 1;
  return Object.keys(body).length === fields.length && fields.every((field) => Object.hasOwn(body, field)) &&
    commercialModel() === DEFAULT_COMMERCIAL_MODEL && body.model === DEFAULT_COMMERCIAL_MODEL &&
    body.stream === false && body.service_tier === "default" &&
    Object.values(COMMERCIAL_OUTPUT_LIMITS).some((limit) => limit === body.max_completion_tokens) &&
    formatAllowed &&
    !!reasoning && reasoning.effort === (scan ? "low" : "medium") &&
    reasoning.exclude === true && Object.keys(reasoning).length === 2 &&
    !!provider && Object.keys(provider).length === 4 && Array.isArray(provider.only) &&
    provider.only.length === 1 && provider.only[0] === "openai" &&
    provider.allow_fallbacks === false && provider.require_parameters === true &&
    !!price && Object.keys(price).length === 3 &&
    Object.entries(COMMERCIAL_PRICE_PER_MILLION).every(([field, value]) => price[field] === value);
}
