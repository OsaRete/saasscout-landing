import "server-only";

import { createHash } from "node:crypto";
import { normalizePublicExcerpt, publicExcerptsShareCoverage } from "../intelligence/discovery-response-normalization.ts";
import { publicSourceRole } from "../evidence/sources/public-source-relevance.ts";
import { EDITORIAL_LIMITS, WEEKLY_BEATS, type EditorialSource, type WeeklyBeat } from "./contract.ts";
import { editorialDocumentUrl, retrieveEditorialDocument } from "./document-fetch.ts";
import { editorialPdfConfirmsDate, readEditorialLandingPage, readEditorialPdf, type DocumentBlock } from "./document-text.ts";

type ApprovedDocument = { beat: WeeklyBeat; pageUrl: URL; pdfUrl?: URL };
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

export function approvedEditorialDocuments(raw: string, hosts: readonly string[]): ApprovedDocument[] {
  try {
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 2) return [];
    const plan: ApprovedDocument[] = [];
    for (const row of rows) {
      if (!row || !Object.hasOwn(WEEKLY_BEATS, row.beat) || typeof row.url !== "string" ||
          Object.keys(row).some((key) => !["beat", "url", "pdfUrl"].includes(key))) return [];
      const pageUrl = editorialDocumentUrl(row.url, hosts);
      const pdfUrl = pageUrl && typeof row.pdfUrl === "string" ? editorialDocumentUrl(row.pdfUrl, [pageUrl.hostname]) : undefined;
      if (!pageUrl || (row.pdfUrl !== undefined && (!pdfUrl || !pdfUrl.pathname.endsWith(".pdf"))) ||
          plan.some((prior) => prior.pageUrl.href === pageUrl.href || (pdfUrl && prior.pdfUrl?.href === pdfUrl.href))) return [];
      plan.push({ beat: row.beat, pageUrl, ...(pdfUrl ? { pdfUrl } : {}) });
    }
    return plan;
  } catch { return []; }
}

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
const finding = /\b(?:missing required approvals?|insufficient (?:supporting )?(?:records|documentation)|unsupported costs?|could not reconcil\w*|deficienc\w* in|controls? did not ensure)\b/i;
// Financial close audits describe control failures through reconciliation findings.
const financialReconciliation = /\b(?:month.end|ledger|bank|cash|financial statements?|financial reporting|accounting records|asset registers?)\b/i;
const reconciliationFinding = /\b(?:difficult(?:y|ies) reconcil\w*|not sufficiently reconcil\w*|(?:reported|identified|found) inaccuracies?[^.!?]{0,180}reconciliation|reconciliations?[^.!?]{0,80}could not be completed)\b/i;
const limiting = /\b(?:did not identify significant concerns|found no significant|existing (?:control|process)|limitations?)\b/i;

function evidenceWindows(block: DocumentBlock) {
  const text = block.text.replace(/\s+/g, " ").trim();
  const sentences = [...segmenter.segment(text)].map(({ segment }) => segment.trim());
  return sentences.flatMap((sentence, index) => {
    if (sentence.length < 20 || sentence.length > EDITORIAL_LIMITS.excerptCharacters) return [];
    const next = sentences[index + 1];
    const combined = next && sentence.length + next.length < EDITORIAL_LIMITS.excerptCharacters
      ? sentence + " " + next : sentence;
    return [...new Set([sentence, combined])].map((excerpt) => ({ excerpt, location: block.location }));
  });
}

export async function collectEditorialDocuments(
  plan: readonly ApprovedDocument[],
  window: { research_start: string; research_end: string },
  relevant: (source: Pick<EditorialSource, "beat" | "title" | "excerpt">) => boolean,
  retrieve = retrieveEditorialDocument,
  onExclude?: (reason: "outside_window") => void,
): Promise<EditorialSource[]> {
  const settled = await Promise.allSettled(plan.map(async ({ beat, pageUrl, pdfUrl }) => {
    const landing = await retrieve(pageUrl, "text/html");
    const report = readEditorialLandingPage(landing.body, landing.url, !!pdfUrl);
    const collectedAt = new Date().toISOString();
    const published = Date.parse(report.publishedAt);
    const dateOnly = report.publishedAt.length === 10;
    // A date without a publisher timezone may span UTC−12 through UTC+14.
    // Require the entire possible day to be eligible without inventing an instant.
    const hour = 3_600_000;
    const earliest = published - (dateOnly ? 14 * hour : 0);
    const latest = published + (dateOnly ? 36 * hour - 1 : 0);
    if (!(earliest >= Date.parse(window.research_start) && latest < Date.parse(window.research_end) &&
        latest <= Date.parse(collectedAt))) {
      onExclude?.("outside_window");
      return [];
    }
    if (pdfUrl && !report.links.some((link) => {
      try { return new URL(link, landing.url).href === pdfUrl.href; } catch { return false; }
    })) throw new Error("The official report page does not link to the approved PDF.");
    const pdf = pdfUrl ? await retrieve(pdfUrl, "application/pdf") : undefined;
    const blocks = pdf ? await readEditorialPdf(pdf.body) : report.blocks;
    if (dateOnly && !editorialPdfConfirmsDate(blocks[0]?.text ?? "", report.publishedAt)) {
      throw new Error("The approved PDF cover does not confirm the labeled publication date.");
    }
    const documentUrl = pdf?.url.href ?? landing.url.href;
    const ranked = blocks.flatMap(evidenceWindows).flatMap((candidate) => {
      const { excerpt } = candidate;
      const observedReconciliation = beat === "disbursement-controls" &&
        financialReconciliation.test(excerpt) && reconciliationFinding.test(excerpt);
      const hasLimit = limiting.test(excerpt);
      if (!observedReconciliation && !relevant({ beat, title: report.title, excerpt })) return [];
      const observed = observedReconciliation || finding.test(excerpt) || publicSourceRole(report.title, excerpt) === "problem";
      return [{ ...candidate, evidenceRole: observed ? "problem" as const : "context" as const,
        rank: (observed ? 2 : 0) + (hasLimit ? 1 : 0), hasLimit }];
    }).sort((a, b) => b.rank - a.rank || b.excerpt.length - a.excerpt.length);
    const primary = ranked.find(({ evidenceRole }) => evidenceRole === "problem");
    const main = primary ?? ranked[0];
    const secondary = ranked.filter(({ excerpt, hasLimit }) => main &&
      (hasLimit && !main.hasLimit || /\bquestioned\b.{0,100}\bunsupported costs?\b/i.test(excerpt)) &&
      !publicExcerptsShareCoverage(normalizePublicExcerpt(excerpt), normalizePublicExcerpt(main.excerpt)))
      .sort((a, b) => Number(b.hasLimit) - Number(a.hasLimit) || a.excerpt.length - b.excerpt.length)[0];
    const documentId = hash(pdf?.body ?? landing.body);
    return [main, secondary].flatMap((candidate): EditorialSource[] => {
      if (!candidate) return [];
      const { excerpt, location, evidenceRole } = candidate;
      return [{
        id: `src_${hash(documentId + "\n" + excerpt).slice(0, 30)}`, beat, origin: landing.url.hostname,
        url: landing.url.href, title: report.title, excerpt, collectedAt, publishedAt: report.publishedAt.slice(0, 10),
        fingerprint: hash(normalizePublicExcerpt(excerpt)), kind: "document_excerpt", evidenceRole,
        document: { id: documentId, url: documentUrl, location, publishedAt: report.publishedAt },
      }];
    });
  }));
  if (settled.every(({ status }) => status === "rejected")) throw new Error("No approved editorial document was available.");
  const seen: EditorialSource[] = [];
  for (const result of settled) {
    if (result.status !== "fulfilled") continue;
    for (const source of result.value) {
      if (seen.some((prior) => prior.beat === source.beat && (
          (prior.origin !== source.origin && prior.document?.id === source.document?.id) ||
          publicExcerptsShareCoverage(normalizePublicExcerpt(prior.excerpt), normalizePublicExcerpt(source.excerpt))))) continue;
      seen.push(source);
    }
  }
  return seen;
}
