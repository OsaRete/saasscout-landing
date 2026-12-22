import type { EditorialContent } from "./contract.ts";

export type WeeklyReview = {
  period: string;
  edition: null | {
    id: string; attempt: number; research_start: string; research_end: string; state: string;
    published_at: string | null; lease_until: string | null; failure: string | null; content: EditorialContent | null;
  };
  kind: "legacy" | "opportunity" | "monitoring" | "coverage" | "failure" | null;
  facts: { candidates: number; eligible: number; searches: number; documents: number; models: number;
    excluded: Record<string, number>; truncated?: number; stop?: string; error?: string };
  digest: string | null; eligible: boolean; approved: boolean; coverageAt: string | null;
  approvals: { at: string; review: { attempt: number; contentSha256: string } }[];
  steps: { provider: string; slot: number; attempt: number; recorded_at: string; reasons: string[];
    scope: { host: string; beat: string } | null }[];
  providers: { provider: string; slot: number; host: string | null; dispatched: string; finished: string | null; receipt: string | null }[];
  phases: { invocation: string; phase: string; started: boolean; occurred_at: string; preparation: string; publication: string }[];
};

export function weeklyIndicator(r: WeeklyReview, now: Date) {
  const e = r.edition;
  const age = now.getTime() - Date.parse(r.period + "T07:00:00Z");
  const overdue = ["prepare", "publish", "reconcile"].filter((phase, i) =>
    age >= [65, 185, 245][i] * 60_000 && !r.phases.some((p) => p.phase === phase && !p.started));
  const alert = overdue.length ? " · Unconfirmed " + overdue.join(", ") : "";
  if (!e) return "No attempt recorded" + alert;
  if (e.published_at) return "Published" + alert;
  if (e.failure || (e.lease_until && Date.parse(e.lease_until) <= now.getTime())) return "Incomplete research · inspect incident" + alert;
  if (r.approved) return "Approved · awaiting publication" + alert;
  if (r.eligible) return "Editorial review required" + alert;
  if (r.coverageAt) return "Factual coverage published" + alert;
  if (r.kind === "coverage") return "No eligible evidence · coverage held" + alert;
  if (r.kind === "legacy") return e.content?.opportunities.length ? "Legacy operator review" : "Insufficient evidence · legacy attempt";
  return "Preparation in progress" + alert;
}
