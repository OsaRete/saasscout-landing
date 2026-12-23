import "server-only";

import { createHash } from "node:crypto";
import { normalizePublicExcerpt, publicExcerptsShareCoverage } from "../intelligence/discovery-response-normalization.ts";
import { publicSourceRole } from "../evidence/sources/public-source-relevance.ts";
import { createSupabaseAdminClient } from "../supabase/server-admin.ts";
import { WeeklyDeadline, WeeklyDeadlineError } from "./deadline.ts";
import { retrieveEditorialDocument } from "./document-fetch.ts";
import { isEmptySerpApiSearch } from "../evidence/sources/serpapi-search-response.ts";
import { commercialCompletion, commercialModel, DEFAULT_COMMERCIAL_MODEL } from "../spending/commercial-openrouter.ts";
import { weeklyEditorialMessages, WEEKLY_EDITORIAL_PROMPT_VERSION } from "./model-prompt.ts";
import { countOpenRouterInputTokens } from "../spending/openrouter-input.ts";
import { fetchClaimedProvider, fetchClaimedSerpApiSearch, ProviderBudgetError, validateProviderEnvelope } from "../spending/provider-budget.ts";
import { canonicalizeWeeklyExternalUrl, createWeeklySerpApiProvider, type WeeklyExternalProviderResult } from "../weekly-external-evidence.ts";
import { weeklyPublisher, EDITORIAL_LIMITS, WEEKLY_BEATS, type EditorialSource, type PublishedEdition, type WeeklyBeat } from "./contract.ts";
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
      if (!entry || Object.keys(entry).some((key) => !["beat", "hosts"].includes(key)) || typeof entry.beat !== "string" || !Object.hasOwn(WEEKLY_BEATS, entry.beat) ||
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

function withinWindow(date: string, claim: Claim, collectedAt: string) {
  const day = Date.parse(date);
  const latest = day + 36 * 3_600_000 - 1;
  return day - 14 * 3_600_000 >= Date.parse(claim.research_start) &&
    latest < Date.parse(claim.research_end) && latest <= Date.parse(collectedAt);
}

export function normalizeEditorialSource(result: WeeklyExternalProviderResult, beat: WeeklyBeat, hosts: readonly string[], claim: Claim, collectedAt: string): EditorialSource | null {
  if (typeof result.url !== "string" || result.url.length > 2048 || /[\s\\\x00-\x1f\x7f]/.test(result.url) || !result.url.startsWith("https://")) return null;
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
  if (!publishedAt || !withinWindow(publishedAt, claim, collectedAt)) return null;
  return {
    id: `src_${hash(url.href).slice(0, 30)}`, beat, origin: url.hostname, url: url.href, title, excerpt, collectedAt,
    publishedAt, fingerprint: hash(normalizePublicExcerpt(excerpt)), kind: "indexed_excerpt",
  };
}

class WeeklyStorageError extends Error {}

async function rpc(db: Db, deadline: WeeklyDeadline, name: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(name, args).abortSignal(deadline.signal());
  if (error) throw new WeeklyStorageError();
  return data;
}

function attemptArgs(claim: Claim) {
  return { p_edition: claim.id, p_attempt: claim.attempt };
}

type Run = { db: Db; deadline: WeeklyDeadline; claim: Claim };
async function recordStep(run: Run, provider: Provider | "document", slot: number, reasons: string[], sufficient = false) {
  if (await rpc(run.db, run.deadline, "weekly_record_step", {
    ...attemptArgs(run.claim), p_provider: provider, p_slot: slot, p_reasons: reasons, p_sufficient: sufficient,
  }) !== true) throw new WeeklyStorageError();
}

function claimedDispatch(run: Run, provider: Provider) {
  const { db, claim, deadline } = run;
  let slot = 0;
  return async (input: string, init: RequestInit, transport: typeof fetch) => {
    const url = new URL(input);
    const search = provider === "serpapi";
    const endpoint = search ? "https://serpapi.com/search.json" : "https://openrouter.ai/api/v1/chat/completions";
    if (url.origin + url.pathname !== endpoint) throw new ProviderBudgetError();
    validateProviderEnvelope(provider, url, init);
    const until = search ? 50_000 : 150_000;
    const timeout = search ? 7_000 : 42_000;
    deadline.require(timeout + 6_000, until);
    const args = { p_edition: claim.id, p_provider: provider, p_slot: ++slot };
    if (await rpc(db, deadline, "weekly_editorial_dispatch", { ...args, p_attempt: claim.attempt }) !== true) throw new ProviderBudgetError();
    deadline.require(timeout + 3_000, until);
    const finish = async () => {
      if (await rpc(db, deadline, "weekly_editorial_finish", args) !== true) throw new WeeklyStorageError();
    };
    const receipt = async (id: string) => {
      if (await rpc(db, deadline, "weekly_receipt", { ...args, p_attempt: claim.attempt, p_receipt: id }) !== true) {
        throw new WeeklyStorageError();
      }
    };
    const options = { ...init, redirect: "error" as const, signal: deadline.signal(until, timeout) };
    if (search) {
      url.searchParams.set("async", "true");
      const response = await fetchClaimedSerpApiSearch(url, options, transport, finish, receipt, timeout);
      const body = await response.clone().json();
      if (!Array.isArray(body.organic_results) && !isEmptySerpApiSearch(body)) throw new Error("Unconfirmed search");
      return response;
    }
    // The shared transport buffers the entire response. Settle only after the
    // provider reference is durable. Unknown upstream work remains charged/open.
    const response = await fetchClaimedProvider(input, options, transport, async () => {}, timeout);
    if (!response.ok) throw new Error("Weekly model unavailable");
    const completion = await response.clone().json();
    if (typeof completion.id !== "string" || !/^gen-[A-Za-z0-9_-]{1,120}$/.test(completion.id)) throw new Error("Missing model receipt");
    await receipt(completion.id);
    await finish();
    if (completion.error || !Array.isArray(completion.choices)) throw new Error("Weekly model unavailable");
    await recordStep(run, provider, slot, []);
    return response;
  };
}

export function sufficientEvidence(sources: EditorialSource[]) {
  if (sources.length > EDITORIAL_LIMITS.sources) return false;
  return Object.keys(WEEKLY_BEATS).some((beat) => new Set(sources
    .filter((source) => source.beat === beat && source.evidenceRole === "problem")
    .map((source) => weeklyPublisher(source.origin))).size >= 2);
}

function overlaps(a: EditorialSource, b: EditorialSource) {
  const sameDocument = a.document && b.document && a.document.id === b.document.id;
  // Preserve a distinct limiting excerpt from the very same original.
  if (sameDocument && a.url === b.url && a.beat === b.beat && a.id !== b.id) return false;
  return sameDocument || a.url === b.url || a.document?.url === b.url || b.document?.url === a.url ||
    normalizePublicExcerpt(a.title) === normalizePublicExcerpt(b.title) ||
    publicExcerptsShareCoverage(normalizePublicExcerpt(a.excerpt), normalizePublicExcerpt(b.excerpt));
}

async function collectSources(run: Run, plan: ResearchQuery[], documents: ReturnType<typeof approvedEditorialDocuments>,
  history: EditorialSource[], now: () => Date, transport: typeof fetch) {
  const { claim, deadline } = run;
  const provider = createWeeklySerpApiProvider(transport, claimedDispatch(run, "serpapi"));
  const sources: EditorialSource[] = [];
  function select(source: EditorialSource) {
    if (history.some((old) => (old.document && old.document.id === source.document?.id) || old.url === source.url || old.fingerprint === source.fingerprint || overlaps(old, source))) return "historical";
    if (sources.some((prior) => overlaps(prior, source))) return "duplicate";
    sources.push(source);
    return source.evidenceRole!;
  }
  for (const [index, doc] of documents.entries()) {
    deadline.require(doc.pdfUrl ? 26_000 : 10_000, 50_000);
    let excluded = "no_finding";
    const found = await collectEditorialDocuments([doc], claim, isEditorialSourceRelevant, async (url, type) => {
      if (await rpc(run.db, deadline, "weekly_document_allowed", {
        ...attemptArgs(claim), p_slot: index + 1, p_url: url.href,
      }) !== true) throw new WeeklyStorageError();
      deadline.require(type === "application/pdf" ? 16_000 : 8_000, 50_000);
      return retrieveEditorialDocument(url, type, deadline.signal(50_000, 8_000));
    }, (reason) => { excluded = reason; });
    await recordStep(run, "document", index + 1, found.length ? found.map(select) : [excluded]);
  }
  let searches = 0;
  for (const [index, { beat, hosts }] of plan.entries()) {
    const results = await provider.search({
      query: "(" + WEEKLY_BEATS[beat].query + ") (site:" + hosts[0] + ") after:" + claim.research_start.slice(0, 10) +
        " before:" + claim.research_end.slice(0, 10),
      signal: deadline.signal(50_000, 7_000), limit: EDITORIAL_LIMITS.resultsPerQuery,
    });
    const collectedAt = now().toISOString();
    const reasons = results.slice(0, EDITORIAL_LIMITS.resultsPerQuery).map((result) => {
      const date = indexedPublicationDate(result.publishedAt);
      if (!date) return "unverified_date";
      if (!withinWindow(date, claim, collectedAt)) return "outside_window";
      const source = normalizeEditorialSource(result, beat, hosts, claim, collectedAt);
      if (!source) return "unsafe";
      if (!isEditorialSourceRelevant(source)) return "irrelevant";
      const role = publicSourceRole(source.title, source.excerpt);
      return role === "noise" ? "noise" : select({ ...source, evidenceRole: role });
    });
    const sufficient = index >= 1 && sufficientEvidence(sources);
    await recordStep(run, "serpapi", index + 1, reasons, sufficient);
    searches++;
    if (sufficient) break;
  }
  return { sources, searches };
}

async function writeReport(run: Run, sources: EditorialSource[], transport: typeof fetch, capped: boolean) {
  const dispatch = claimedDispatch(run, "openrouter");
  for (let attempt = 0; attempt < EDITORIAL_LIMITS.modelRequests; attempt++) {
    const messages = weeklyEditorialMessages(sources, attempt > 0, capped);
    if (countOpenRouterInputTokens(messages) > EDITORIAL_LIMITS.modelInputTokens) throw new WeeklyQualityError();
    const response = await dispatch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", cache: "no-store",
      headers: { Authorization: "Bearer " + process.env.OPENROUTER_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(commercialCompletion("weekly", messages)),
    }, transport);
    const completion = await response.json();
    try {
      const choice = completion.choices[0];
      if (choice?.finish_reason !== "stop" || typeof choice.message?.content !== "string") throw new WeeklyQualityError();
      const report = validateEditorialOutput(choice.message.content, sources);
      if (capped && report.opportunities.length) throw new WeeklyQualityError();
      return report;
    } catch (error) {
      if (!(error instanceof WeeklyQualityError) || attempt + 1 === EDITORIAL_LIMITS.modelRequests) throw error;
    }
  }
  throw new WeeklyQualityError();
}

export function configuredWeeklyPlan() {
  const hosts = approvedHosts(process.env.WEEKLY_PUBLIC_SOURCE_HOSTS);
  const configured = process.env.WEEKLY_PUBLIC_DOCUMENTS?.trim();
  const documents = configured ? approvedEditorialDocuments(configured, hosts) : [];
  const plan = weeklyResearchPlan(hosts, process.env.WEEKLY_PUBLIC_SOURCE_PLAN);
  const acquisitionMs = plan.length * 7_000 + documents.reduce((sum, doc) => sum + (doc.pdfUrl ? 23_000 : 8_000), 0);
  if (acquisitionMs > 44_000 || !process.env.WEEKLY_PUBLIC_SOURCE_PLAN?.trim() || plan.length < 2 || plan.some((entry) => entry.hosts.length !== 1) ||
      (configured && !documents.length)) return null;
  return { plan, documents, authorization: {
    p_plan: plan.map(({ beat, hosts }) => ({ beat, host: hosts[0], query: WEEKLY_BEATS[beat].query })),
    p_documents: documents.map(({ beat, pageUrl, pdfUrl }) => ({
      beat, host: pageUrl.hostname, url: pageUrl.href, ...(pdfUrl ? { pdfUrl: pdfUrl.href } : {}),
    })),
  } };
}

export async function prepareWeeklyEdition(db: Db, now: () => Date, transport: typeof fetch = fetch, deadline = new WeeklyDeadline()) {
  const calendar = weeklyCalendar(now());
  if (!calendar.canPrepare) return "outside_window";
  const config = configuredWeeklyPlan();
  const deployment = process.env.VERCEL_DEPLOYMENT_ID;
  if (!deployment || !config || !process.env.OPENROUTER_API_KEY || !process.env.SERPAPI_API_KEY ||
      commercialModel() !== DEFAULT_COMMERCIAL_MODEL) return "configuration_missing";
  const [claim] = await rpc(db, deadline, "weekly_begin", {
    p_period: calendar.period, p_deployment: deployment, ...config.authorization,
  }) as Claim[];
  if (!claim) return "claim_unavailable";
  const run = { db, deadline, claim };
  let failure: Failure = "storage";
  try {
    // Page through system editions only, including earlier unpublished assessments.
    const history: EditorialSource[] = [];
    let previous: PublishedEdition | null = null;
    let cursor = calendar.period;
    for (;;) {
      const { data, error } = await db.from("weekly_editorial_editions")
        .select("id,period,research_start,research_end,created_at,published_at,content")
        .lt("period", cursor).not("content", "is", null).order("period", { ascending: false }).limit(52)
        .abortSignal(deadline.signal(50_000));
      if (error || !data) throw new WeeklyStorageError();
      for (const row of data as PublishedEdition[]) {
        if (row.content.synthetic) continue;
        if (row.period === calendar.previous && row.published_at) previous = row;
        history.push(...(row.content.sources ?? []));
      }
      if (data.length < 52) break;
      cursor = data.at(-1)!.period;
    }
    failure = "research";
    const { sources: all, searches } = await collectSources(run, config.plan, config.documents, history, now, transport);
    // When capped, retain a mixture of origins and qualifying context.
    // No commercial opportunity is allowed from a truncated cohort.
    const distinct = new Set<string>();
    const preferred = all.filter((source) => {
      const key = [source.beat, weeklyPublisher(source.origin), source.evidenceRole].join("/");
      if (distinct.has(key)) return false;
      distinct.add(key);
      return true;
    });
    const sources = all.length <= EDITORIAL_LIMITS.sources ? all :
      [...preferred, ...all.filter((source) => !preferred.includes(source))].slice(0, EDITORIAL_LIMITS.sources);
    failure = "model";
    const content = sources.length ? {
      ...buildEditorialContent({ sources, previous,
        report: await writeReport(run, sources, transport, sources.length < all.length),
        researchKey: "adaptive@1:" + hash(JSON.stringify({ ...config.authorization, p_plan: config.authorization.p_plan.slice(0, searches) })),
      }),
      generation: { requestedModel: commercialModel(), promptVersion: WEEKLY_EDITORIAL_PROMPT_VERSION },
    } : null;
    failure = "storage";
    return await rpc(db, deadline, "weekly_finalize", { ...attemptArgs(claim), p_content: content, p_failure: null, p_code: null });
  } catch (error) {
    if (error instanceof ProviderBudgetError) failure = "budget";
    if (error instanceof WeeklyQualityError) failure = "quality";
    if (error instanceof WeeklyStorageError) failure = "storage";
    const timeout = error instanceof WeeklyDeadlineError || (error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name));
    return await rpc(db, deadline, "weekly_finalize", {
      ...attemptArgs(claim), p_content: null, p_failure: failure, p_code: timeout ? "deadline" : failure,
    });
  }
}

export async function publishWeeklyEdition(db: Db, reconcile: boolean, deadline: WeeklyDeadline) {
  if (!process.env.VERCEL_DEPLOYMENT_ID) return "configuration_missing";
  return await rpc(db, deadline, "weekly_release", { p_deployment: process.env.VERCEL_DEPLOYMENT_ID, p_reconcile: reconcile });
}

export async function weeklyPhase(db: Db, deadline: WeeklyDeadline, invocation: string, phase: string,
  started: boolean, preparation = "pending", publication = "pending") {
  if (await rpc(db, deadline, "weekly_phase_event", {
    p_invocation: invocation, p_phase: phase, p_started: started, p_preparation: preparation, p_publication: publication,
  }) !== true) throw new WeeklyStorageError();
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
