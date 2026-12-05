import type { DiscoverySource } from "../knowledge/discovery-data-moat-sources.ts";
import { parseUniqueJson } from "../parse-unique-json.ts";
import { DEFAULT_COMMERCIAL_MODEL } from "../spending/commercial-model-id.ts";

export type DiscoveredProblem = {
  problem_title: string;
  problem_summary: string;
  affected_niches: string;
  suggested_solutions: string;
  pain_score: number;
  revenue_score: number;
  urgency_score: number;
  trend_score: number;
  buying_signal_score: number;
  frequency_score: number;
  source_quality_score: number;
  opportunity_score: number;
  problem_cluster: string;
  build_difficulty: string;
  source_evidence: string;
};

export const LEGACY_DISCOVERY_EVIDENCE_PLACEHOLDER =
  "External and internal signals suggest repeated workflow friction.";
export const INSUFFICIENT_DISCOVERY_EVIDENCE = "insufficient_evidence";
export const DISCOVERY_MODEL = DEFAULT_COMMERCIAL_MODEL;
export const DISCOVERY_PROMPT_VERSION = "discovery@2";

export type DiscoveryEvidenceSource = {
  evidenceId: string;
  sourceGroup: string;
  sourceType: "google_search" | "x";
  title: string;
  url: string;
  snippet: string;
  collectedAt: string | null;
  publishedAt: string | null;
  evidenceRole?: "problem" | "context";
};

export type DiscoveryCitation = Omit<DiscoveryEvidenceSource, "snippet"> & {
  excerpt: string;
  relationship: "supports" | "contradicts";
};

export type DiscoveryResearch = {
  version: typeof DISCOVERY_PROMPT_VERSION;
  model: string;
  citations: DiscoveryCitation[];
  alternatives: string;
  unknowns: string;
  businessHypothesis: string;
  nextStep: string;
};

type GroundedDiscoveryProblem = DiscoveredProblem & { research_provenance: DiscoveryResearch };

function canonicalUrl(value: string | null) {
  try {
    const url = new URL(value ?? "");
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    url.hash = "";
    for (const key of Array.from(url.searchParams.keys())) {
      if (/^(utm_.*|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url;
  } catch {
    return null;
  }
}

export function normalizePublicExcerpt(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function publicExcerptsShareCoverage(previous: string, current: string) {
  return previous === current || (Math.min(previous.length, current.length) >= 60 &&
    (previous.includes(current) || current.includes(previous)));
}

export function prepareDiscoveryEvidence(sources: readonly DiscoverySource[]): DiscoveryEvidenceSource[] {
  const prepared: DiscoveryEvidenceSource[] = [];
  const groupsByUrl = new Map<string, string>();
  const excerpts: { text: string; group: string }[] = [];
  for (const source of sources) {
    if (source.source_type === "data_moat") continue;
    const url = canonicalUrl(source.url);
    const snippet = typeof source.snippet === "string" ? source.snippet.trim().slice(0, 4000) : "";
    const text = normalizePublicExcerpt(snippet);
    if (!url || text.length < 20) continue;

    const key = `${url.hostname.replace(/^www\./, "")}${url.pathname.replace(/\/$/, "")}${url.search}`;
    const copies = excerpts.filter((previous) => publicExcerptsShareCoverage(previous.text, text));
    const urlGroup = groupsByUrl.get(key);
    const group = urlGroup ?? copies[0]?.group ?? `source-${prepared.length + 1}`;
    const mergedGroups = new Set(copies.map((copy) => copy.group));
    mergedGroups.delete(group);
    // A repeated excerpt can connect previously distinct URL groups.
    for (const item of prepared) if (mergedGroups.has(item.sourceGroup)) item.sourceGroup = group;
    for (const item of excerpts) if (mergedGroups.has(item.group)) item.group = group;
    for (const [urlKey, existingGroup] of groupsByUrl) {
      if (mergedGroups.has(existingGroup)) groupsByUrl.set(urlKey, group);
    }
    groupsByUrl.set(key, group);
    if (copies.some((copy) => copy.text === text)) continue;
    excerpts.push({ text, group });
    prepared.push({
      evidenceId: `discovery-evidence-${prepared.length + 1}`,
      sourceGroup: group,
      sourceType: source.source_type,
      title: String(source.title).slice(0, 300),
      url: url.href,
      snippet,
      collectedAt: source.collected_at ?? null,
      publishedAt: source.published_at ?? null,
      ...(source.evidence_role ? { evidenceRole: source.evidence_role } : {}),
    });
  }
  return prepared;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Discovery model object.");
  return value as Record<string, unknown>;
}

function requiredText(value: unknown, max: number) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new Error("Invalid Discovery model text.");
  }
  return value.trim();
}

function requiredScore(value: unknown, max = 10) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1 || value > max) {
    throw new Error("Invalid Discovery model score.");
  }
  return value;
}

function resolveCitations(value: unknown, sources: readonly DiscoveryEvidenceSource[]): DiscoveryCitation[] | null {
  if (!Array.isArray(value) || value.length > 4) throw new Error("Invalid Discovery model citations.");
  const citations: DiscoveryCitation[] = [];
  for (const item of value) {
    const reference = record(item);
    const evidenceId = requiredText(reference.evidenceId, 100);
    const excerpt = requiredText(reference.excerpt, 500);
    const relationship = reference.relationship;
    if (relationship !== "supports" && relationship !== "contradicts") throw new Error("Invalid Discovery citation relationship.");
    const source = sources.find((candidate) => candidate.evidenceId === evidenceId);
    if (!source || excerpt.length < 20 || excerpt === LEGACY_DISCOVERY_EVIDENCE_PLACEHOLDER ||
        !source.snippet.includes(excerpt) || (source.evidenceRole === "context" && relationship === "supports") ||
        citations.some((reference) => reference.evidenceId === evidenceId)) return null;
    const { evidenceId: id, sourceGroup, sourceType, title, url, collectedAt, publishedAt } = source;
    citations.push({ evidenceId: id, sourceGroup, sourceType, title, url, collectedAt, publishedAt, relationship, excerpt });
  }
  return citations;
}

export function parseDiscoveryAnalysis(content: string, sources: readonly DiscoveryEvidenceSource[], model = String(DISCOVERY_MODEL)) {
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(content);
  const analysis = record(parseUniqueJson(fenced?.[1] ?? content));
  const summary = requiredText(analysis.summary, 800);
  if (!Array.isArray(analysis.problems) || analysis.problems.length > 8) throw new Error("Invalid Discovery model problems.");

  const problems: GroundedDiscoveryProblem[] = [];
  for (const entry of analysis.problems) {
    const item = record(entry);
    const problem = {
      problem_title: requiredText(item.problem_title, 200),
      problem_summary: requiredText(item.problem_summary, 900),
      affected_niches: requiredText(item.affected_niches, 300),
      suggested_solutions: requiredText(item.suggested_solutions, 900),
      pain_score: requiredScore(item.pain_score),
      revenue_score: requiredScore(item.revenue_score),
      urgency_score: requiredScore(item.urgency_score),
      trend_score: requiredScore(item.trend_score),
      buying_signal_score: requiredScore(item.buying_signal_score),
      frequency_score: requiredScore(item.frequency_score),
      source_quality_score: requiredScore(item.source_quality_score),
      opportunity_score: requiredScore(item.opportunity_score, 100),
      problem_cluster: requiredText(item.problem_cluster, 100),
      build_difficulty: requiredText(item.build_difficulty, 10),
    };
    if (!["Easy", "Medium", "Hard"].includes(problem.build_difficulty)) throw new Error("Invalid Discovery build difficulty.");
    const research = {
      alternatives: requiredText(item.alternatives, 500),
      unknowns: requiredText(item.unknowns, 500),
      businessHypothesis: requiredText(item.businessHypothesis, 500),
      nextStep: requiredText(item.nextStep, 500),
    };
    const citations = resolveCitations(item.citations, sources);
    if (!citations?.some((citation) => citation.relationship === "supports")) continue;
    problems.push({
      ...problem,
      source_evidence: citations.map(({ title, url, excerpt }) => `${title} (${url})\n“${excerpt}”`).join("\n\n"),
      research_provenance: { version: DISCOVERY_PROMPT_VERSION, model, citations, ...research },
    });
  }

  return { summary, problems };
}
