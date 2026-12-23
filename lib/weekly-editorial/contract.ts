export const EDITORIAL_LIMITS = {
  searchRequests: 6,
  resultsPerQuery: 8,
  sources: 8,
  excerptCharacters: 420,
  modelInputTokens: 12_000,
  modelRequests: 2,
} as const;

export const WEEKLY_BEATS = {
  "invoice-reconciliation": { label: "Invoice reconciliation", query: '"invoice matching" OR ("invoice reconciliation" ("exceptions" OR "manual review" OR "mismatch"))' },
  "access-review-evidence": { label: "Access review evidence", query: '("user access review" OR "access certification" OR "entitlement review") ("spreadsheet" OR "manual" OR "audit evidence" OR "limitations")' },
  "disbursement-controls": { label: "Disbursement controls", query: "disbursement audit payment supporting documentation" },
} as const;

export type WeeklyBeat = keyof typeof WEEKLY_BEATS;
// Conservative grouping for the approved government hosts. The plan owner
// must also exclude cross-domain mirrors and common upstream publishers.
export function weeklyPublisher(host: string) {
  const parts = host.toLowerCase().replace(/^www\./, "").split(".");
  return parts.slice(parts.at(-1)?.length === 2 ? -3 : -2).join(".");
}
export type EditorialSource = {
  id: string;
  beat: WeeklyBeat;
  origin: string;
  url: string;
  title: string;
  excerpt: string;
  collectedAt: string;
  publishedAt: string | null;
  fingerprint: string;
  kind: "indexed_excerpt" | "document_excerpt";
  document?: { id: string; url: string; location: string; publishedAt: string };
  evidenceRole?: "problem" | "context";
};
export type Citation = { sourceId: string; excerpt: string };
export type EditorialObservation = Citation & { stance: "supporting" | "contradicting" | "context" };
export type EditorialOpportunity = {
  key: WeeklyBeat;
  segment: string;
  problem: string;
  observations: EditorialObservation[];
  hypotheses: string[];
  differentiation: string | null;
  commercialAssumptions: string[];
  next: { method: "interview" | "survey" | "prototype" | "desk_research"; action: string; falsifier: string };
};
export type EditorialContent = {
  version: 1;
  kind?: "opportunity" | "monitoring";
  factsDigest?: string;
  researchKey: string;
  generation?: { requestedModel: string; promptVersion: string };
  synthetic?: true;
  sources: EditorialSource[];
  brief: Array<Citation & { interpretation: string }>;
  opportunities: EditorialOpportunity[];
  evolution: Array<{ key: WeeklyBeat; signal: "new" | "persistent" | "contradictory" | "insufficient"; detail: string }>;
  limitations: string[];
};
export type PublishedEdition = {
  id: string;
  period: string;
  research_start: string;
  research_end: string;
  created_at: string;
  published_at: string;
  content: EditorialContent;
};
export type WeeklyStatus = {
  outcome: "published" | "coverage" | "coverage_held" | "review" | "approved" | "insufficient" | "incomplete" | "processing" | "unknown";
  notice: null | {
    id: string; period: string; start: string; end: string; publishedAt: string;
    scope: { beat: WeeklyBeat; host: string }[]; originals: { beat: WeeklyBeat; host: string }[];
    searches: number; eligible: number; excluded: Record<string, number>; pending: boolean; previous: string | null;
  };
};
export type WeeklyReaderResponse = {
  research?: WeeklyStatus;
  editions: PublishedEdition[];
  period: string;
  nextPeriod: string;
  status: "published" | "upcoming" | "delayed" | "empty";
};

export type WeeklyArchiveEntry = Pick<PublishedEdition, "id" | "period" | "research_start" | "research_end" | "published_at"> & { supplement_at?: string | null };
export type WeeklyArchivePage = { entries: WeeklyArchiveEntry[]; nextBefore: string | null };
export const WEEKLY_ARCHIVE_PAGE_SIZE = 12;

export function isWeeklyPeriod(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const day = new Date(value);
  return day.getUTCDay() === 1 && day.toISOString().slice(0, 10) === value;
}

export const isEditionId = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function parseWeeklyOpportunityRef(value: string) {
  const [editionId, key, extra] = value.split(":");
  if (extra !== undefined || !editionId || !isEditionId(editionId) || !key || !Object.hasOwn(WEEKLY_BEATS, key)) return null;
  return { editionId, key: key as WeeklyBeat };
}
