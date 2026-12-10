import "server-only";

import { createHash } from "node:crypto";
import { normalizePublicExcerpt, publicExcerptsShareCoverage } from "../intelligence/discovery-response-normalization.ts";
import { publicSourceRole } from "../evidence/sources/public-source-relevance.ts";
import { createSupabaseAdminClient } from "../supabase/server-admin.ts";
import { recordOperationalEvent } from "../operational-events.ts";
import { commercialCompletion, commercialModel } from "../spending/commercial-openrouter.ts";
import { weeklyEditorialMessages, WEEKLY_EDITORIAL_PROMPT_VERSION } from "./model-prompt.ts";
import { countOpenRouterInputTokens } from "../spending/openrouter-input.ts";
import { fetchClaimedProvider, fetchClaimedSerpApiSearch, ProviderBudgetError, validateProviderEnvelope } from "../spending/provider-budget.ts";
import { canonicalizeWeeklyExternalUrl, createWeeklySerpApiProvider, type WeeklyExternalProviderResult } from "../weekly-external-evidence.ts";
import { EDITORIAL_LIMITS, WEEKLY_BEATS, type EditorialSource, type PublishedEdition, type WeeklyBeat } from "./contract.ts";
import { weeklyCalendar } from "./period.ts";
import { approvedEditorialDocuments, collectEditorialDocuments } from "./documents.ts";
import { buildEditorialContent, validateEditorialOutput, WeeklyQualityError } from "./quality.ts";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

type Claim = { id: string; period: string; attempt: number; research_start: string; research_end: string };
type Provider = "serpapi" | "openrouter";
type Failure = "budget" | "research" | "model" | "quality" | "storage";
type Db = ReturnType<typeof createSupabaseAdminClient>;

function approvedHosts(value: string | undefined) {
  const hosts = [...new Set((value || "").toLowerCase().split(",").map((host) => host.trim()).filter(Boolean))].sort();
  if (!hosts.length || hosts.length > 8 || hosts.some((host) => !/^(?:[a-z0-9][a-z0-9-]{0,61}\.)+[a-z]{2,24}$/.test(host) ||
    /(^|\.)(reddit\.com|redd\.it|x\.com|twitter\.com|facebook\.com|instagram\.com|linkedin\.com|tiktok\.com|test|example|invalid|local|localhost|internal|onion)$/.test(host))) return [];
  return hosts;
}

type ResearchQuery = { beat: WeeklyBeat; hosts: readonly string[] };

export function weeklyResearchPlan(hosts: readonly string[], configured: string | undefined): ResearchQuery[] {
  if (!hosts.length) return [];
  if (!configured?.trim()) return [
    { beat: "invoice-reconciliation", hosts },
    { beat: "access-review-evidence", hosts },
  ];
  try {
    const plan: unknown = JSON.parse(configured);
    if (!Array.isArray(plan) || !plan.length || plan.length > EDITORIAL_LIMITS.searchRequests) return [];
    const entries: ResearchQuery[] = [];
    for (const entry of plan) {
      if (!entry || typeof entry.beat !== "string" || !Object.hasOwn(WEEKLY_BEATS, entry.beat) ||
          !Array.isArray(entry.hosts) || !entry.hosts.length || entry.hosts.length > hosts.length ||
          entry.hosts.some((host: unknown) => typeof host !== "string" || !hosts.includes(host))) return [];
      const scopedHosts = [...new Set<string>(entry.hosts)].sort();
      if (entries.some((old) => old.beat === entry.beat && old.hosts.some((host) => scopedHosts.includes(host)))) return [];
      entries.push({ beat: entry.beat, hosts: scopedHosts });
    }
    return entries;
  } catch { return []; }
}

function compact(input: unknown, max: number) {
  return typeof input === "string" ? input.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, max) : "";
}

const INDEXED_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function indexedPublicationDate(value: unknown) {
  if (typeof value !== "string") return null;
  const written = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(value);
  const month = written ? INDEXED_MONTHS.indexOf(written[1]) : -1;
  const iso = written && month >= 0
    ? `${written[3]}-${String(month + 1).padStart(2, "0")}-${written[2].padStart(2, "0")}` : value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

export function isEditorialSourceRelevant({ beat, title, excerpt }: Pick<EditorialSource, "beat" | "title" | "excerpt">) {
  const text = `${title} ${excerpt}`;
  if (beat === "invoice-reconciliation") {
    return /\b(?:invoices?|accounts payable|credits?)\b/i.test(text) &&
      /\b(?:reconcil\w*|match\w*|mismatch\w*|exceptions?|manual review)\b/i.test(text);
  }
  if (beat === "disbursement-controls") {
    return /\b(?:disburse\w*|payments?|expenditures?|grant costs?|program costs?|unsupported costs?)\b/i.test(text) &&
      /\b(?:reconcil\w*|supporting documentation|approvals?|claims? audit\w*|recordkeep\w*|insufficient records)\b/i.test(text);
  }
  return /\b(?:access|account|entitlement|permissions?|privileges?)[ -]+(?:reviews?|(?:re)?certifications?|attestations?)\b/i.test(text) ||
    /\breview(?:s|ing)? (?:of )?(?:(?:user|privileged) )?(?:access|entitlements|permissions)\b/i.test(text);
}

export function normalizeEditorialSource(result: WeeklyExternalProviderResult, beat: WeeklyBeat, hosts: readonly string[], claim: Claim, collectedAt: string): EditorialSource | null {
  if (typeof result.url !== "string" || result.url.length > 2048) return null;
  const canonical = canonicalizeWeeklyExternalUrl(result.url);
  if (!canonical) return null;
  const url = new URL(canonical);
  if (url.protocol !== "https:" || url.username || url.password || url.port || !hosts.includes(url.hostname)) return null;
  // Tracking parameters have already been stripped. Reject any result whose
  // remaining query could contain a credential or be needed to locate it.
  if (url.search || result.provider !== "serpapi" || result.sourceType !== "google_search") return null;
  const excerpt = compact(result.snippet, EDITORIAL_LIMITS.excerptCharacters);
  const title = compact(result.title, 140);
  if (excerpt.length < 20 || !title) return null;
  const publishedAt = indexedPublicationDate(result.publishedAt);
  if (publishedAt && (publishedAt < claim.research_start.slice(0, 10) || publishedAt > claim.research_end.slice(0, 10) ||
      publishedAt > collectedAt.slice(0, 10))) return null;
  return {
    id: `src_${hash(url.href).slice(0, 30)}`, beat, origin: url.hostname, url: url.href, title, excerpt, collectedAt,
    publishedAt, fingerprint: hash(normalizePublicExcerpt(excerpt)), kind: "indexed_excerpt",
  };
}

class WeeklyStorageError extends Error {
  constructor() { super("Weekly storage operation failed."); }
}

async function rpc(db: Db, name: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new WeeklyStorageError();
  return data;
}

function claimedDispatch(db: Db, claim: Claim, provider: Provider) {
  let slot = 0;
  return async (input: string, init: RequestInit, transport: typeof fetch) => {
    const url = new URL(input);
    const endpoint = provider === "serpapi" ? "https://serpapi.com/search.json" : "https://openrouter.ai/api/v1/chat/completions";
    if (url.origin + url.pathname !== endpoint) throw new ProviderBudgetError();
    validateProviderEnvelope(provider, url, init);
    const args = { p_edition: claim.id, p_provider: provider, p_slot: ++slot };
    if (await rpc(db, "weekly_editorial_dispatch", { ...args, p_attempt: claim.attempt }) !== true) throw new ProviderBudgetError();
    const finish = async () => {
      if (await rpc(db, "weekly_editorial_finish", args) !== true) throw new Error("Weekly settlement unavailable.");
    };
    if (provider === "serpapi") {
      url.searchParams.set("async", "true");
      return fetchClaimedSerpApiSearch(url, init, transport, finish, async (searchId) => {
        await recordOperationalEvent({ workflow: "weekly_intelligence", eventType: "provider_search_received",
          status: "processing", requestId: claim.id, safeMetadata: { searchId, slot } });
      });
    }
    return fetchClaimedProvider(input, init, transport, finish, undefined, { workflow: "weekly_intelligence", requestId: claim.id, slot });
  };
}

async function collectSources(db: Db, claim: Claim, plan: ResearchQuery[], now: () => Date, transport: typeof fetch) {
  const provider = createWeeklySerpApiProvider(transport, claimedDispatch(db, claim, "serpapi"));
  const sources: EditorialSource[] = [];
  const seenUrls = new Set<string>();
  const seenExcerpts: string[] = [];
  for (const { beat, hosts } of plan) {
    const { query } = WEEKLY_BEATS[beat];
    const sites = hosts.map((host) => `site:${host}`).join(" OR ");
    const results = await provider.search({
      query: `(${query}) (${sites}) after:${claim.research_start.slice(0, 10)} before:${claim.research_end.slice(0, 10)}`,
      signal: AbortSignal.timeout(15_000), limit: EDITORIAL_LIMITS.resultsPerQuery,
    });
    const collectedAt = now().toISOString();
    let selected = 0;
    const candidates = results.slice(0, EDITORIAL_LIMITS.resultsPerQuery).flatMap((result) => {
      const source = normalizeEditorialSource(result, beat, hosts, claim, collectedAt);
      if (!source || !isEditorialSourceRelevant(source)) return [];
      const role = publicSourceRole(source.title, source.excerpt);
      return role === "noise" ? [] : [{ source, role }];
    });
    for (const { source, role } of candidates.sort((a, b) => Number(b.role === "problem") - Number(a.role === "problem"))) {
      if (selected >= Math.floor(EDITORIAL_LIMITS.sources / plan.length)) break;
      if (seenUrls.has(source.url)) continue;
      const excerpt = normalizePublicExcerpt(source.excerpt);
      if (seenExcerpts.some((previous) => publicExcerptsShareCoverage(previous, excerpt))) continue;
      sources.push({ ...source, evidenceRole: role });
      seenUrls.add(source.url);
      seenExcerpts.push(excerpt);
      selected += 1;
    }
  }
  return sources;
}

async function writeReport(db: Db, claim: Claim, sources: EditorialSource[], transport: typeof fetch) {
  if (!sources.length) return { brief: [], opportunities: [] };
  const dispatch = claimedDispatch(db, claim, "openrouter");
  for (let attempt = 0; attempt < EDITORIAL_LIMITS.modelRequests; attempt += 1) {
    const messages = weeklyEditorialMessages(sources, attempt > 0);
    if (countOpenRouterInputTokens(messages) > EDITORIAL_LIMITS.modelInputTokens) throw new WeeklyQualityError();
    const response = await dispatch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(55_000),
      headers: { "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(commercialCompletion("weekly", messages)),
    }, transport);
    if (!response.ok) throw new Error("Weekly model request failed.");
    const completion = await response.json();
    if (completion.error || !Array.isArray(completion.choices)) throw new Error("Weekly model unavailable.");
    try {
      const choice = completion.choices[0];
      if (choice?.finish_reason !== "stop" || typeof choice.message?.content !== "string") throw new WeeklyQualityError();
      return validateEditorialOutput(choice.message.content, sources);
    } catch (error) {
      if (!(error instanceof WeeklyQualityError) || attempt + 1 === EDITORIAL_LIMITS.modelRequests) throw error;
    }
  }
  throw new WeeklyQualityError();
}

export async function prepareWeeklyEdition(db: Db, now: () => Date, transport: typeof fetch = fetch) {
  const instant = now();
  const calendar = weeklyCalendar(instant);
  if (!calendar.canPrepare) return "outside_window";
  const hosts = approvedHosts(process.env.WEEKLY_PUBLIC_SOURCE_HOSTS);
  const configuredDocuments = process.env.WEEKLY_PUBLIC_DOCUMENTS?.trim();
  const documents = configuredDocuments ? approvedEditorialDocuments(configuredDocuments, hosts) : [];
  const plan = configuredDocuments ? [] : weeklyResearchPlan(hosts, process.env.WEEKLY_PUBLIC_SOURCE_PLAN);
  if (!process.env.OPENROUTER_API_KEY || (!documents.length && (!plan.length || !process.env.SERPAPI_API_KEY))) {
    return "configuration_missing";
  }
  const [claim] = await rpc(db, "weekly_editorial_claim", { p_now: instant.toISOString() }) as Claim[];
  if (!claim) return "claim_unavailable";

  let failure: Failure = "storage";
  try {
    const { data, error } = await db.from("weekly_editorial_editions")
      .select("id,period,research_start,research_end,created_at,published_at,content")
      .eq("period", calendar.previous).eq("state", "published").maybeSingle();
    if (error) throw error;
    failure = "research";
    const sources = documents.length
      ? await collectEditorialDocuments(documents, claim, isEditorialSourceRelevant)
      : await collectSources(db, claim, plan, now, transport);
    failure = "model";
    const report = await writeReport(db, claim, sources, transport);
    const editorial = buildEditorialContent({ sources, report, previous: data as PublishedEdition | null,
      researchKey: documents.length ? `official-documents@1:${hash(JSON.stringify(documents))}`
        : `indexed-excerpts@5:${hash(JSON.stringify(plan))}` });
    const content = sources.length
      ? { ...editorial, generation: { requestedModel: commercialModel(), promptVersion: WEEKLY_EDITORIAL_PROMPT_VERSION } }
      : editorial;
    failure = "storage";
    const saved = await rpc(db, "weekly_editorial_complete", { p_edition: claim.id, p_attempt: claim.attempt, p_content: content, p_failure: null });
    return saved === true ? "ready" : "claim_expired";
  } catch (error) {
    if (error instanceof ProviderBudgetError) failure = "budget";
    if (error instanceof WeeklyQualityError) failure = "quality";
    if (error instanceof WeeklyStorageError) failure = "storage";
    await rpc(db, "weekly_editorial_complete", { p_edition: claim.id, p_attempt: claim.attempt, p_content: null, p_failure: failure });
    return failure;
  }
}

export async function publishWeeklyEdition(db: Db, now: Date) {
  const calendar = weeklyCalendar(now);
  if (!calendar.publicationDue) return "no_ready_edition";

  const { data: edition, error: editionError } = await db.from("weekly_editorial_editions")
    .select("id,attempt,content").eq("period", calendar.period).eq("state", "ready").maybeSingle();
  if (editionError) throw new WeeklyStorageError();
  if (!edition) return "no_ready_edition";
  const content = edition.content;
  if (content?.synthetic === true || !Array.isArray(content?.opportunities) || !content.opportunities.length) {
    return "edition_ineligible";
  }

  // A ready edition's ID and fenced attempt identify immutable content.
  const { data: approval, error: approvalError } = await db.from("operational_events")
    .select("id").eq("workflow", "weekly_intelligence").eq("event_type", "editorial_approved")
    .eq("status", "completed").eq("request_id", edition.id).not("user_id", "is", null)
    .contains("safe_metadata", { attempt: edition.attempt })
    .limit(1).maybeSingle();
  if (approvalError) throw new WeeklyStorageError();
  if (!approval) return "editorial_review_required";

  return await rpc(db, "weekly_editorial_publish", { p_now: now.toISOString() }) ? "published" : "no_ready_edition";
}

export async function weeklyOperationalStatus(db: Db, now: Date) {
  const calendar = weeklyCalendar(now);
  const [current, latest, reservations, limits] = await Promise.all([
    db.from("weekly_editorial_editions").select("id,state,attempt,lease_until,failure").eq("period", calendar.period).maybeSingle(),
    db.from("weekly_editorial_editions").select("period,published_at").eq("state", "published").order("period", { ascending: false }).limit(1).maybeSingle(),
    db.from("application_provider_reservations").select("provider", { count: "exact", head: true }).eq("workflow", "weekly").not("dispatched_at", "is", null).is("finished_at", null),
    db.from("application_spending_policy").select("enabled,weekly_max_executions,weekly_openrouter_requests,weekly_serpapi_requests,max_concurrent").eq("singleton", true).single(),
  ]);
  if ([current, latest, reservations, limits].some(({ error }) => error)) throw new Error("Weekly operations unavailable.");
  return { period: calendar.period, nextExpected: `${calendar.publicationDue ? calendar.next : calendar.period} 06:00 America/Bahia`,
    current: current.data, latest: latest.data, activeReservations: reservations.count, limits: limits.data };
}
