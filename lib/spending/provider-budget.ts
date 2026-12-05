import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { recordOperationalEvent, type OperationalWorkflow } from "../operational-events.ts";
import { createSupabaseAdminClient } from "../supabase/server-admin.ts";
import { countOpenRouterInputTokens, OPENROUTER_INPUT_TOKEN_LIMIT } from "./openrouter-input.ts";
import { commercialModel, COMMERCIAL_SOLUTION_TIMEOUT_MS, DEFAULT_COMMERCIAL_MODEL, isCommercialCompletionEnvelope } from "./commercial-openrouter.ts";

type Workflow = "scan" | "discovery" | "weekly" | "collect-sources" | "x-search";
type Provider = "openrouter" | "serpapi" | "x";
type RpcClient = { rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }> };
type Scope = { userId: string; workflow: Workflow; requestId: string; counters: Partial<Record<Provider, number>>; client?: RpcClient };
type ProviderReceiptContext = { workflow: OperationalWorkflow; requestId: string; slot: number; userId?: string };
const scopes = new AsyncLocalStorage<Scope>();

export class ProviderBudgetError extends Error {
  readonly status = 503;
  constructor() { super("Provider spending admission is unavailable or exhausted."); this.name = "ProviderBudgetError"; }
}

export function spendingRequestId(request: Request): string {
  const key = request.headers.get("idempotency-key");
  if (!key || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    throw new ProviderBudgetError();
  }
  return key.toLowerCase();
}

// Identity comes only from authenticated entry points / successful database workflow claims.
export function withProviderBudget<T>(identity: { userId: string; workflow: Workflow; requestId: string }, operation: () => T, client?: RpcClient): T {
  return scopes.run({ ...identity, counters: {}, client }, operation);
}

export function bindWeeklySpendingAttempt(run: Record<string, unknown>): void {
  const scope = scopes.getStore();
  if (!scope || scope.workflow !== "weekly" || run.user_id !== scope.userId || typeof run.id !== "string" ||
      !Number.isSafeInteger(run.spending_execution_attempts) || Number(run.spending_execution_attempts) < 1) throw new ProviderBudgetError();
  scope.requestId = `${run.id}:${run.spending_execution_attempts}`;
}

function providerFor(url: URL): Provider {
  if (url.origin === "https://openrouter.ai" && url.pathname === "/api/v1/chat/completions") return "openrouter";
  if (url.origin === "https://serpapi.com" && url.pathname === "/search.json") return "serpapi";
  if (url.origin === "https://api.x.com" && url.pathname === "/2/tweets/search/recent") return "x";
  throw new ProviderBudgetError();
}

export function validateProviderEnvelope(provider: Provider, url: URL, init?: RequestInit): void {
  if (provider === "openrouter") {
    if (typeof init?.body !== "string" || Buffer.byteLength(init.body) > 131_072) throw new ProviderBudgetError();
    let body;
    try { body = JSON.parse(init.body); } catch { throw new ProviderBudgetError(); }
    if (body?.model === DEFAULT_COMMERCIAL_MODEL) {
      if (!isCommercialCompletionEnvelope(body) ||
          countOpenRouterInputTokens(body.messages, body.response_format) > OPENROUTER_INPUT_TOKEN_LIMIT) throw new ProviderBudgetError();
      return;
    }
    const keys = new Set(["model", "messages", "max_tokens", "temperature", "response_format", "provider", "stream"]);
    if (!body || Object.keys(body).some((key) => !keys.has(key)) ||
        body.model !== "openai/gpt-4.1-mini" || !Number.isInteger(body.max_tokens) || body.max_tokens < 1 || body.max_tokens > 3200 || body.stream ||
        (body.response_format !== undefined && (body.response_format?.type !== "json_object" || Object.keys(body.response_format).length !== 1)) ||
        countOpenRouterInputTokens(body.messages) > OPENROUTER_INPUT_TOKEN_LIMIT) throw new ProviderBudgetError();
  } else {
    const count = Number(url.searchParams.get(provider === "x" ? "max_results" : "num"));
    if (!Number.isInteger(count) || count < 1 || count > (provider === "x" ? 20 : 10) || url.href.length > 8192) throw new ProviderBudgetError();
  }
}

// This is the actual transport boundary: SDK retries and application corrections must
// each acquire a fresh durable slot. No scope means no dispatch, including direct callers.
export async function budgetedProviderFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  return dispatchProviderFetch(input, init, fetch);
}

export async function dispatchProviderFetch(input: string | URL | Request, init: RequestInit | undefined, transport: typeof fetch): Promise<Response> {
  const scope = scopes.getStore();
  if (!scope || !scope.userId || !scope.requestId || (scope.workflow === "weekly" && scope.requestId === "unclaimed") || input instanceof Request) throw new ProviderBudgetError();
  const url = new URL(String(input));
  const provider = providerFor(url);
  validateProviderEnvelope(provider, url, init);
  const ordinal = (scope.counters[provider] ?? 0) + 1;
  scope.counters[provider] = ordinal;
  const preReserved = scope.workflow === "scan";
  if (preReserved && (provider !== "openrouter" || ordinal > 2)) throw new ProviderBudgetError();
  const timeoutMs = preReserved && ordinal === 2 && commercialModel() === DEFAULT_COMMERCIAL_MODEL
    ? COMMERCIAL_SOLUTION_TIMEOUT_MS : undefined;
  const args = { p_user_id: scope.userId, p_workflow: scope.workflow,
    p_request_id: preReserved ? scope.requestId : `${scope.requestId}:${ordinal}`, p_provider: provider };
  const client = scope.client ?? createSupabaseAdminClient();
  const rpc = async (name: string, extra: Record<string, unknown>) => {
    const { data, error } = await client.rpc(name, { ...args, ...extra });
    if (error || data !== true) throw new ProviderBudgetError();
  };
  if (!preReserved) await rpc("application_reserve_provider", { p_slots: 1 });
  await rpc("application_dispatch_provider", { p_slot: preReserved ? ordinal : 1 });
  const slot = preReserved ? ordinal : 1;
  const workflow = scope.workflow === "discovery" ? "discover" : scope.workflow === "weekly" ? "weekly_intelligence" : scope.workflow;
  const receipt: ProviderReceiptContext | undefined = provider === "openrouter" && (workflow === "discover" || workflow === "scan" || workflow === "weekly_intelligence")
    ? { workflow, requestId: args.p_request_id, slot, userId: scope.userId } : undefined;
  const finish = () => rpc("application_finish_provider", { p_slot: slot });
  if (provider === "serpapi" && scope.workflow === "discovery" && url.searchParams.get("async") === "true") {
    return fetchClaimedSerpApiSearch(url, init, transport, finish, async (searchId) => {
      await recordOperationalEvent({
        workflow: "discover", eventType: "provider_search_received", status: "processing",
        userId: scope.userId, requestId: args.p_request_id, safeMetadata: { searchId, slot },
      });
    });
  }
  return fetchClaimedProvider(input, init, transport, finish, timeoutMs, receipt);
}

function providerRequest(init: RequestInit | undefined, timeoutMs: number): RequestInit & { signal: AbortSignal } {
  const timeout = AbortSignal.timeout(timeoutMs);
  return { ...init, redirect: "error", signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout };
}

async function readProviderBody(response: Response) {
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2_097_152) { await reader.cancel(); throw new ProviderBudgetError(); }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function fetchClaimedSerpApiSearch(
  url: URL,
  init: RequestInit | undefined,
  transport: typeof fetch,
  finish: () => Promise<void>,
  recordSearch: (searchId: string) => Promise<void>,
  timeoutMs = 60_000,
): Promise<Response> {
  const options = providerRequest(init, timeoutMs);
  let requestUrl = url;
  let searchId: string | undefined;
  while (true) {
    options.signal.throwIfAborted();
    const response = await transport(requestUrl.href, options);
    const bytes = await readProviderBody(response);
    if (!response.ok) throw new Error("SerpApi search status unavailable.");
    const metadata = JSON.parse(bytes.toString("utf8"))?.search_metadata;
    const receivedId: unknown = metadata?.id;
    if (typeof receivedId !== "string" || !/^[a-f0-9]{24}$/i.test(receivedId) ||
        (searchId !== undefined && receivedId !== searchId)) throw new Error("Invalid SerpApi search receipt.");
    if (searchId === undefined) {
      searchId = receivedId;
      await recordSearch(searchId);
      requestUrl = new URL(`https://serpapi.com/searches/${searchId}.json`);
      requestUrl.searchParams.set("api_key", url.searchParams.get("api_key") ?? "");
    }
    if (metadata.status === "Success" || metadata.status === "Error") {
      await finish();
      return new Response(bytes, { status: response.status, headers: response.headers });
    }
    if (metadata.status !== "Queued" && metadata.status !== "Processing") throw new Error("Unknown SerpApi search status.");
    await delay(750, undefined, { signal: options.signal });
  }
}

export async function fetchClaimedProvider(
  input: string | URL,
  init: RequestInit | undefined,
  transport: typeof fetch,
  finish: () => Promise<void>,
  timeoutMs = 60_000,
  receipt?: ProviderReceiptContext,
): Promise<Response> {
  // Claim is already committed. Transport/body failures intentionally retain both
  // usage and the active slot, since remote processing may still be running.
  const response = await transport(input, providerRequest(init, timeoutMs));
  const bytes = await readProviderBody(response);
  if (response.ok && receipt) {
    let generationId: unknown;
    try { generationId = JSON.parse(bytes.toString("utf8"))?.id; } catch { /* The caller handles malformed responses. */ }
    if (typeof generationId === "string" && /^gen-[A-Za-z0-9_-]{1,120}$/.test(generationId)) {
      await recordOperationalEvent({
        workflow: receipt.workflow, eventType: "provider_generation_received", status: "processing",
        userId: receipt.userId, requestId: receipt.requestId, safeMetadata: { generationId, slot: receipt.slot },
      });
    }
  }
  // HTTP errors can leave upstream execution uncertain. Retain their active slot
  // as well as their charge. Only a complete successful response settles concurrency.
  if (response.ok) await finish();
  return new Response(bytes, { status: response.status, statusText: response.statusText, headers: response.headers });
}
