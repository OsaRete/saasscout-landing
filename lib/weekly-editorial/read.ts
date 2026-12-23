import "server-only";

import { authenticatedDataClient } from "../../app/api/_utils/auth.ts";
import { createSupabaseAdminClient } from "../supabase/server-admin.ts";
import { parseWeeklyOpportunityRef, WEEKLY_ARCHIVE_PAGE_SIZE, type WeeklyStatus, type WeeklyArchiveEntry, type WeeklyArchivePage, type EditorialContent, type PublishedEdition } from "./contract.ts";

function readerClient(request: Request) {
  return authenticatedDataClient(request.headers.get("authorization")!.slice("Bearer ".length).trim());
}

export async function readWeeklyEditions(request: Request, editionId: string | null): Promise<PublishedEdition[]> {
  const { data, error } = await readerClient(request).rpc("weekly_editorial_read", { p_edition: editionId });
  if (error) throw error;
  return data ?? [];
}

export async function readWeeklyStatus(request: Request, editionId: string | null): Promise<WeeklyStatus | null> {
  const { data, error } = await readerClient(request).rpc("weekly_reader_status", { p_edition: editionId });
  if (error) throw error;
  return data;
}

export async function readWeeklyArchive(request: Request, before: string | null): Promise<WeeklyArchivePage> {
  const { data, error } = await readerClient(request).rpc("weekly_editorial_archive", { p_before: before });
  if (error) throw error;
  const records: WeeklyArchiveEntry[] = data ?? [];
  const entries = records.slice(0, WEEKLY_ARCHIVE_PAGE_SIZE);
  return { entries, nextBefore: records.length > entries.length ? entries.at(-1)!.period : null };
}

export class WeeklyOpportunityUnavailable extends Error {
  constructor() { super("This Weekly opportunity is unavailable."); }
}

export async function resolveWeeklyOpportunity(readerId: string, reference: string, db = createSupabaseAdminClient()) {
  const ref = parseWeeklyOpportunityRef(reference);
  if (!ref) throw new WeeklyOpportunityUnavailable();
  const { data, error } = await db.rpc("weekly_editorial_resolve", { p_reader: readerId, p_edition: ref.editionId });
  if (error) throw error;
  const content = data as EditorialContent | null;
  const opportunity = content?.version === 1 && content.opportunities.find(({ key }) => key === ref.key);
  if (!content || !opportunity) throw new WeeklyOpportunityUnavailable();
  const sources = opportunity.observations.flatMap(({ sourceId, excerpt }) => {
    const source = content.sources.find((item) => item.id === sourceId &&
      (item.kind === "indexed_excerpt" || (item.kind === "document_excerpt" && item.document)) && item.excerpt.includes(excerpt));
    if (!source) return [];
    return [{ ...source, excerpt }];
  });
  if (!sources.length || sources.length !== opportunity.observations.length) throw new WeeklyOpportunityUnavailable();
  return { ...ref, opportunity, sources, synthetic: content.synthetic === true };
}
