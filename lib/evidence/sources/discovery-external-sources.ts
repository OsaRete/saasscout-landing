import { budgetedProviderFetch, ProviderBudgetError } from "../../spending/provider-budget.ts";
import type { DiscoverySource } from "../../knowledge/discovery-data-moat-sources";
import { normalizePublicExcerpt, publicExcerptsShareCoverage } from "../../intelligence/discovery-response-normalization.ts";
import { publicSourceRole, type PublicSourceRole } from "./public-source-relevance.ts";
import { isEmptySerpApiSearch } from "./serpapi-search-response.ts";

type Source = DiscoverySource;

type XTweet = {
  id: string;
  text?: string;
  lang?: string;
  author_id?: string;
  created_at?: string;
  public_metrics?: {
    like_count?: number;
    reply_count?: number;
    quote_count?: number;
    bookmark_count?: number;
    impression_count?: number;
  };
};

type SerpApiOrganicResult = {
  title?: string;
  link?: string;
  snippet?: string;
  position?: number;
};

// Concrete workflow terms constrain results without relying on search operators.
const DISCOVERY_QUERIES = [
  "accounts payable invoice matching duplicate invoices manual reconciliation workaround forum",
  "field service work orders scheduling technician dispatch manual workaround forum",
  "appointment rescheduling missed appointments manual follow-up practice discussion",
  "inventory stock count discrepancy manual adjustment workaround operator discussion",
];

function isResearchSolicitation({ title = "", snippet = "" }: SerpApiOrganicResult) {
  return /\bniches worth researching\b/i.test(title) ||
    /\b(?:i|we)(?:['’](?:m|re)| (?:am|are)) researching (?:saas\s*\/\s*)?(?:saas|product|startup) ideas\b/i.test(snippet) ||
    (/^(?:small business owners|what(?:['’]s| is) a problem)\b/i.test(title) &&
      /\b(?:trying to understand|researching|looking for ideas)\b/i.test(snippet));
}

const roleOrder: Record<PublicSourceRole, number> = { problem: 0, context: 1, noise: 2 };

function canonicalSearchUrl(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    return url;
  } catch { return null; }
}

function getSignalScore(tweet: XTweet) {
  const metrics = tweet.public_metrics;

  return Number(
    (
      Number(metrics?.like_count || 0) * 1 +
      Number(metrics?.reply_count || 0) * 2 +
      Number(metrics?.bookmark_count || 0) * 2 +
      Number(metrics?.quote_count || 0) * 2 +
      Number(metrics?.impression_count || 0) * 0.01
    ).toFixed(2)
  );
}

function isUsefulTweet(tweet: XTweet) {
  const text = String(tweet.text || "").trim();
  const lower = text.toLowerCase();

  if (!text) return false;
  if (tweet.lang !== "en") return false;
  if (text.startsWith("RT @")) return false;
  if (text.length < 35) return false;

  const blocked = [
    "trump",
    "maga",
    "football",
    "anime",
    "drunk",
    "betting",
    "sportybet",
    "movie",
    "episode",
    "resort",
    "january 6",
  ];

  if (blocked.some((word) => lower.includes(word))) return false;

  const signals = [
    "business",
    "workflow",
    "manual work",
    "manual workflow",
    "spreadsheet",
    "google sheets",
    "clients",
    "operations",
    "agency",
    "freelance",
    "founder",
    "startup",
    "customer",
    "team",
    "process",
    "automation",
    "wasting time",
  ];

  return signals.some((word) => lower.includes(word));
}

function classifySourceCategory(text: string | null) {
  const value = String(text || "").toLowerCase();

  if (value.includes("client") || value.includes("lead") || value.includes("sales")) {
    return "Sales";
  }

  if (value.includes("content") || value.includes("marketing") || value.includes("caption")) {
    return "Marketing";
  }

  if (
    value.includes("spreadsheet") ||
    value.includes("google sheets") ||
    value.includes("workflow") ||
    value.includes("manual work") ||
    value.includes("operations")
  ) {
    return "Operations";
  }

  if (value.includes("agency") || value.includes("freelance")) {
    return "Agency/Freelancer";
  }

  if (value.includes("support") || value.includes("ticket") || value.includes("customer")) {
    return "Customer Support";
  }

  if (value.includes("ai") || value.includes("automation") || value.includes("agent")) {
    return "AI/Automation";
  }

  return "General";
}

async function searchSerpApi(query: string) {
  const apiKey = process.env.SERPAPI_API_KEY;
  if (!apiKey) throw new Error("SERPAPI_API_KEY is missing.");

  const params = new URLSearchParams({
    engine: "google",
    q: query,
    api_key: apiKey,
    num: "10",
    async: "true",
  });

  const response = await budgetedProviderFetch(`https://serpapi.com/search.json?${params}`, {
    method: "GET",
    cache: "no-store",
  });

  const data = await response.json();

  if (!response.ok || data.search_metadata?.status !== "Success" || (data.error && !isEmptySerpApiSearch(data))) {
    throw new Error("SerpApi request failed.");
  }

  const results: unknown = data.organic_results ?? [];
  if (!Array.isArray(results)) throw new Error("Invalid SerpApi results.");
  return (results as SerpApiOrganicResult[]).slice(0, 10).flatMap((item) => {
    if (!item || isResearchSolicitation(item)) return [];
    const url = canonicalSearchUrl(item.link);
    const role = publicSourceRole(item.title, item.snippet);
    return url && role !== "noise" ? [{ ...item, link: url.href, role }] : [];
  }).sort((a, b) => roleOrder[a.role] - roleOrder[b.role]);
}

async function searchXSignals() {
  if (!process.env.X_BEARER_TOKEN) return [];

  const query =
    '("too much manual work" OR "manual workflow" OR "still using spreadsheets" OR "google sheets" OR "wasting time") ("business" OR "clients" OR "workflow" OR "operations" OR "agency" OR "freelance" OR "founder" OR "startup") -is:retweet lang:en';

  const params = new URLSearchParams({
    query,
    max_results: "20",
    "tweet.fields": "created_at,public_metrics,author_id,lang",
  });

  const response = await budgetedProviderFetch(
    `https://api.x.com/2/tweets/search/recent?${params}`,
    {
      headers: {
        Authorization: `Bearer ${process.env.X_BEARER_TOKEN}`,
      },
      cache: "no-store",
    }
  );

  if (!response.ok) throw new Error("X search returned an unsuccessful response.");
  const data = await response.json();

  return ((data?.data || []) as XTweet[])
    .filter(isUsefulTweet)
    .map((tweet) => ({
      tweet,
      signal_score: getSignalScore(tweet),
    }))
    .sort((a, b) => b.signal_score - a.signal_score)
    .slice(0, 8);
}

export async function collectExternalSources(sourcesLimit: number) {
  const resultsPerQuery = Math.min(10, Math.max(2, Math.ceil(sourcesLimit / DISCOVERY_QUERIES.length)));
  const sources: Array<{ source: Source; queryIndex: number }> = [];
  let completedSearches = 0;
  let searchFailed = false;
  let searchBudgetError: ProviderBudgetError | undefined;

  for (const [queryIndex, query] of DISCOVERY_QUERIES.entries()) {
    let results: Awaited<ReturnType<typeof searchSerpApi>>;
    try {
      // Wait for the guarded fetch to finish before claiming another dispatch slot.
      results = await searchSerpApi(query);
    } catch (error) {
      searchFailed = true;
      if (error instanceof ProviderBudgetError) searchBudgetError = error;
      // A failed dispatch may still occupy a slot. Keep the evidence already collected.
      break;
    }

    completedSearches++;
    const collectedAt = new Date().toISOString();
    for (const item of results) {
      const text = `${item.title || ""} ${item.snippet || ""}`;

      sources.push({ queryIndex, source: {
        title: item.title || "Untitled Google result",
        url: item.link || null,
        snippet: item.snippet || null,
        source_type: "google_search",
        collected_at: collectedAt,
        published_at: null,
        source_rank: item.position || sources.length + 1,
        signal_score: 0,
        category: classifySourceCategory(text),
        evidence_role: item.role,
      } });
    }
  }

  // Preserve other evidence if the optional, metered X search fails.
  let xSearchFailed = false;
  const xResults = await searchXSignals().catch((error: unknown) => {
    xSearchFailed = true;
    if (error instanceof ProviderBudgetError) searchBudgetError ??= error;
    if (!(error instanceof ProviderBudgetError)) {
      console.error("Discovery X search failed.");
    }
    return [];
  });

  const xCollectedAt = new Date().toISOString();
  xResults.forEach((item, index) => {
    const text = item.tweet.text || "";

    sources.push({ queryIndex: DISCOVERY_QUERIES.length, source: {
      title: `X Signal: ${text.slice(0, 90) || "Untitled tweet"}`,
      url: item.tweet.id ? `https://x.com/i/web/status/${item.tweet.id}` : null,
      snippet: text || null,
      source_type: "x",
      collected_at: xCollectedAt,
      published_at: item.tweet.created_at && Number.isFinite(Date.parse(item.tweet.created_at))
        ? new Date(item.tweet.created_at).toISOString()
        : null,
      source_rank: index + 1,
      signal_score: item.signal_score,
      category: classifySourceCategory(text),
    } });
  });

  const selected: Source[] = [];
  const perQuery = new Map<number, number>();
  const seen = new Map<string, string[]>();
  const priorExcerpts: string[] = [];
  for (const { source, queryIndex } of sources.sort((a, b) =>
    roleOrder[a.source.evidence_role ?? "problem"] - roleOrder[b.source.evidence_role ?? "problem"])) {
    if (selected.length >= sourcesLimit) break;
    const count = perQuery.get(queryIndex) ?? 0;
    if (queryIndex < DISCOVERY_QUERIES.length && count >= resultsPerQuery) continue;
    const excerpt = normalizePublicExcerpt(source.snippet ?? "");
    const url = canonicalSearchUrl(source.url);
    if (!url) continue;
    const canonical = url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/$/, "") + url.search;
    const existing = seen.get(canonical) ?? [];
    const alreadyCovered = (text: string) => text.length >= excerpt.length && publicExcerptsShareCoverage(text, excerpt);
    if (existing.some(alreadyCovered) || (!existing.length && priorExcerpts.some(alreadyCovered))) continue;
    seen.set(canonical, [...existing, excerpt]);
    priorExcerpts.push(excerpt);
    perQuery.set(queryIndex, count + 1);
    selected.push(source);
  }

  return {
    sources: selected,
    allSearchesFailed: searchFailed && completedSearches === 0 && (!process.env.X_BEARER_TOKEN || xSearchFailed),
    searchBudgetError,
    limitedSearchCoverage: completedSearches < DISCOVERY_QUERIES.length || xSearchFailed,
  };
}

