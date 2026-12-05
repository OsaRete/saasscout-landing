import "server-only";

import type { IdeaValidationDataMoatContext } from "../idea-validation/engine.ts";
import { normalizePublicExcerpt, publicExcerptsShareCoverage } from "../intelligence/discovery-response-normalization.ts";
import type { ScanResearch } from "../scan/research-provenance.ts";
import { canonicalizeWeeklyExternalUrl } from "../weekly-external-evidence.ts";

type ScanLineage = Readonly<{ id: string; user_id: string; created_at: string; status: string }>;
type ScanEvidence = { discoveryId?: string; weeklyOpportunity?: string; urls: Set<string>; excerpts: string[]; mixed: boolean };
const originalKinds = new Set(["pasted_evidence", "uploaded_txt", "uploaded_pdf", "uploaded_docx", "external_snippet"]);

export function readPriorScanEvidence(value: unknown): ScanEvidence | undefined {
  const research = value as ScanResearch | null;
  if (research?.version !== "scan-research@1" || !Array.isArray(research.evidence)) return;
  const urls = new Set<string>();
  const excerpts: string[] = [];
  const stances = new Set<string>();
  for (const item of research.evidence) {
    if (!item || !originalKinds.has(item.sourceKind) || typeof item.excerpt !== "string") continue;
    const citations = [
      ...(Array.isArray(item.discoveryCitations) ? item.discoveryCitations : []),
      ...(Array.isArray(item.weeklySources) ? item.weeklySources : []),
    ].filter((citation) => citation && typeof citation.url === "string");
    for (const citation of citations) {
      const stance = "relationship" in citation ? citation.relationship : citation.stance;
      if (stance === "supports" || stance === "contradicts") stances.add(stance);
    }
    const texts = [item.excerpt, ...citations.map(({ excerpt }) => excerpt)];
    for (const raw of [...citations.map(({ url }) => url), ...(item.excerpt.match(/https?:\/\/[^\s<>"\])]+/gi) ?? [])]) {
      if (!raw) continue;
      const url = canonicalizeWeeklyExternalUrl(raw.replace(/[.,;]+$/, ""));
      if (url) urls.add(url);
    }
    for (const raw of texts) {
      const normalized = typeof raw === "string" ? normalizePublicExcerpt(raw) : "";
      if (normalized.length >= 20) excerpts.push(normalized);
    }
  }
  if (!excerpts.length) return;
  return { discoveryId: research.discovery?.discoveryId, weeklyOpportunity: research.weeklyOpportunity, urls, excerpts,
    mixed: stances.has("supports") && stances.has("contradicts") };
}

function reusesEvidence(a: ScanEvidence, b: ScanEvidence) {
  return (a.discoveryId && a.discoveryId === b.discoveryId) ||
    (a.weeklyOpportunity && a.weeklyOpportunity === b.weeklyOpportunity) ||
    [...b.urls].some((url) => a.urls.has(url)) ||
    b.excerpts.some((excerpt) => a.excerpts.some((prior) => publicExcerptsShareCoverage(prior, excerpt)));
}

export function priorScanEvidenceContext(
  context: IdeaValidationDataMoatContext,
  origin: ScanLineage,
  evidenceByScan: ReadonlyMap<string, ScanEvidence | undefined>,
): IdeaValidationDataMoatContext {
  const current = origin.user_id === context.userId && origin.status === "completed" && evidenceByScan.get(origin.id);
  const compared: ScanEvidence[] = current ? [current] : [];
  const items = current ? context.items.flatMap((item) => {
    if (item.source !== "completed_scans" || item.ownerId !== context.userId || item.id === origin.id ||
        !(Date.parse(item.occurredAt) < Date.parse(origin.created_at))) return [];
    const evidence = evidenceByScan.get(item.id);
    if (!evidence || compared.some((prior) => reusesEvidence(prior, evidence))) return [];
    compared.push(evidence);
    return [{ ...item, summary: item.summary === "completed" ? evidence.excerpts.join(" ").slice(0, 1000) : item.summary,
      metadata: { ...item.metadata, mixedPriorEvidence: evidence.mixed } }];
  }) : [];
  const evidenceCounts = Object.fromEntries(Object.keys(context.evidenceCounts).map((source) => [
    source, source === "completed_scans" ? items.length : 0,
  ])) as IdeaValidationDataMoatContext["evidenceCounts"];
  return { ...context, items, evidenceCounts };
}
