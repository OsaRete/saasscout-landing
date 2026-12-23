import { parseUniqueJson } from "../parse-unique-json.ts";
import { weeklyPublisher, EDITORIAL_LIMITS, WEEKLY_BEATS, type Citation, type EditorialContent, type EditorialOpportunity, type EditorialObservation, type EditorialSource, type PublishedEdition, type WeeklyBeat } from "./contract.ts";

export class WeeklyQualityError extends Error {
  constructor() { super("Weekly editorial response failed validation."); }
}

function fail(): never { throw new WeeklyQualityError(); }

function object(input: unknown, fields: string[]) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail();
  const value = input as Record<string, unknown>;
  if (Object.keys(value).length !== fields.length || !fields.every((key) => Object.hasOwn(value, key))) fail();
  return value;
}

function list<T>(input: unknown, limit: number, parse: (value: unknown) => T): T[] {
  if (!Array.isArray(input) || input.length > limit) fail();
  return input.map(parse);
}

function text(input: unknown, limit: number) {
  if (typeof input !== "string" || !input.trim() || input.length > limit) fail();
  return input.trim();
}

function interpretation(input: unknown, limit = 400) {
  const value = text(input, limit);
  // A structural brake on common false precision. Quoted source text is kept
  // intact and attributed. Assessment of semantic support still requires review.
  if (/(?:[%$€£]|\b(?:TAM|CAGR|ARR|MRR|market (?:size|growth|decline|is growing|is declining)|validated demand|guaranteed profit)\b|\d[\d,.]*\s*(?:million|billion|trillion|customers|users)\b)/i.test(value)) fail();
  return value;
}

export function validateEditorialOutput(raw: string, sources: EditorialSource[]) {
  let parsed: unknown;
  try { parsed = parseUniqueJson(raw); } catch { fail(); }
  const output = object(parsed, ["brief", "opportunities"]);
  const byId = new Map(sources.map((source) => [source.id, source]));

  function citation(data: Record<string, unknown>): Citation {
    const sourceId = text(data.sourceId, 100);
    const excerpt = text(data.excerpt, EDITORIAL_LIMITS.excerptCharacters);
    if (excerpt.length < 20 || !byId.get(sourceId)?.excerpt.includes(excerpt)) fail();
    return { sourceId, excerpt };
  }

  const brief = list(output.brief, 3, (entry) => {
    const data = object(entry, ["sourceId", "excerpt", "interpretation"]);
    return { ...citation(data), interpretation: interpretation(data.interpretation) };
  });
  const opportunities = list(output.opportunities, 2, (entry): EditorialOpportunity => {
    const data = object(entry, ["key", "segment", "problem", "observations", "hypotheses", "differentiation", "commercialAssumptions", "next"]);
    if (typeof data.key !== "string" || !Object.hasOwn(WEEKLY_BEATS, data.key)) fail();
    const key = data.key as WeeklyBeat;
    const cohort = sources.filter((source) => source.beat === key);
    const observations = list(data.observations, EDITORIAL_LIMITS.sources, (entry): EditorialObservation => {
      const observation = object(entry, ["sourceId", "excerpt", "stance"]);
      const stance = observation.stance;
      if (stance !== "supporting" && stance !== "contradicting" && stance !== "context") fail();
      const reference = citation(observation);
      if (stance === "supporting" && byId.get(reference.sourceId)?.evidenceRole === "context") fail();
      return { ...reference, stance };
    });
    if (new Set(observations.map(({ sourceId }) => sourceId)).size !== cohort.length ||
        observations.length !== cohort.length ||
        observations.some(({ sourceId }) => byId.get(sourceId)?.beat !== key)) fail();
    const supportingOrigins = new Set(observations.filter(({ stance }) => stance === "supporting")
      .map(({ sourceId }) => weeklyPublisher(byId.get(sourceId)!.origin)));
    if (supportingOrigins.size < 2) fail();
    const hypotheses = list(data.hypotheses, 3, (value) => interpretation(value));
    const commercialAssumptions = list(data.commercialAssumptions, 3, (value) => interpretation(value));
    if (!hypotheses.length || !commercialAssumptions.length) fail();
    const next = object(data.next, ["method", "action", "falsifier"]);
    const method = next.method;
    if (method !== "interview" && method !== "survey" && method !== "prototype" && method !== "desk_research") fail();
    return {
      key, segment: interpretation(data.segment, 120), problem: interpretation(data.problem),
      observations, hypotheses, commercialAssumptions,
      differentiation: data.differentiation === null ? null : interpretation(data.differentiation),
      next: { method, action: interpretation(next.action), falsifier: interpretation(next.falsifier) },
    };
  });
  if (new Set(opportunities.map(({ key }) => key)).size !== opportunities.length ||
      (sources.length > 0 && brief.length === 0)) fail();
  return { brief, opportunities };
}

export function buildEditorialContent(input: {
  sources: EditorialSource[];
  report: Pick<EditorialContent, "brief" | "opportunities">;
  researchKey: string;
  previous: PublishedEdition | null;
}): EditorialContent {
  const { sources, researchKey, previous, report } = input;
  const comparable = previous && !previous.content.synthetic && previous.content.researchKey === researchKey;
  const evolution = report.opportunities.map(({ key, observations }): EditorialContent["evolution"][number] => {
    const earlier = comparable && previous.content.opportunities.some((opportunity) => opportunity.key === key);
    if (observations.some(({ stance }) => stance === "contradicting")) {
      return { key, signal: "contradictory", detail: earlier
        ? "This workflow was previously covered. The current sources include evidence that limits the earlier interpretation."
        : "The current sources describe different experiences. See the counterevidence before deciding what to test." };
    }
    if (!comparable || !previous.content.sources.some((source) => source.beat === key)) {
      return { key, signal: "insufficient", detail: "No comparable source coverage from the previous edition." };
    }
    const priorEvidence = new Set(previous.content.sources.filter((source) => source.beat === key).map((source) => source.fingerprint));
    const fresh = sources.filter((source) => source.beat === key && !priorEvidence.has(source.fingerprint)).length;
    if (earlier) return { key, signal: "persistent", detail: fresh
      ? "The workflow recurs and this edition includes a different source excerpt. Direction remains unknown."
      : "The workflow recurs in the same indexed excerpts. This is repeated coverage." };
    if (fresh) return { key, signal: "new", detail: "New to the comparable editorial coverage. Its market history and direction remain unknown." };
    return { key, signal: "insufficient", detail: "The supporting excerpts appeared earlier. There is insufficient evidence to date the signal." };
  });
  return {
    version: 1, researchKey, sources, ...report, evolution,
    limitations: [
      sources.some(({ kind }) => kind === "document_excerpt")
        ? "Coverage includes bounded official document excerpts and may include indexed excerpts. Findings are limited to their reported audits. Multiple excerpts from one document represent one origin."
        : "These are bounded search excerpts from the listed origins. Distinct domains do not establish independent corroboration. Indexed dates are publisher or index labels, not verified publication instants.",
      "Editorial interpretations and commercial hypotheses require independent review. Indexed coverage cannot establish market growth, decline, or validated demand.",
      ...(report.opportunities.length ? [] : ["The collected evidence did not support an opportunity under this edition's editorial criteria."]),
      ...(evolution.length ? [] : ["There is insufficient comparable evidence to identify a market change."]),
    ],
  };
}
