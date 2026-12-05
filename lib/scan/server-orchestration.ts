import { ProviderBudgetError, withProviderBudget } from "../spending/provider-budget.ts";
import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AuthError, requireUser } from "../../app/api/_utils/auth.ts";
import { ScanAcceptanceError, acceptScanRequest, claimScanExecution, scanAcceptanceHttpStatusForCode, type ScanAcceptanceContract } from "./acceptance.ts";
import { createScanArtifactPersistenceAuthorizationContext, type ScanArtifactPersistenceAuthorizationContext } from "./artifact-persistence.ts";
import { runScanArtifactPersistenceShadow } from "./artifact-persistence-shadow-runner.ts";
import { ingestScanEvidence, preflightScanEvidenceMultipartFiles, publicScanEvidenceErrorMessage, ScanEvidenceIngestionError, scanEvidenceHttpStatusForCode, type ScanDiscoverContextInput, type ScanEvidenceFileInput, type ScanExternalSnippetInput } from "./evidence-ingestion.ts";
import { recordOperationalEvent } from "../operational-events.ts";
import { categoryOpportunityTitle } from "./category-card.ts";
import { buildSafeScanWorkflowLog, defaultScanWorkflowDependencies, executeScanWorkflow, isScanWorkflowFailure, scanWorkflowHttpStatusForFailure, ScanWorkflowError, validateScanWorkflowIntent, type ScanWorkflowAuthorizationContext, type ScanWorkflowFailureResult, type ScanWorkflowInput, type ScanWorkflowResult } from "./workflow.ts";
import { DiscoveryContextUnavailable, loadScanDiscoveryContext } from "./discovery-context.ts";
import { resolveWeeklyOpportunity, WeeklyOpportunityUnavailable } from "../weekly-editorial/read.ts";
import { parseWeeklyOpportunityRef, WEEKLY_BEATS } from "../weekly-editorial/contract.ts";
import type { ScanResearch } from "./research-provenance.ts";
import { buildScanRequestFingerprint, SCAN_REQUEST_FINGERPRINT_VERSION } from "./request-fingerprint.ts";
import { groupWeeklyScanEvidence } from "./weekly-evidence.ts";

export const SCAN_SERVER_ORCHESTRATION_VERSION = "scan-server-orchestration@1" as const;

const ALLOWED_TOP_LEVEL = new Set(["intent", "pastedEvidence", "files", "externalSnippets", "discoverContext", "legacyContext", "discoveryProblemId", "weeklyOpportunity"]);
const ALLOWED_MULTIPART = new Set(["intent", "pastedEvidence", "files", "externalSnippets", "discoverContext", "legacyContext", "discoveryProblemId", "weeklyOpportunity"]);
const ALLOWED_INTENT = new Set(["market", "niche", "audience", "region", "description"]);
const ALLOWED_ITEM = new Set(["title", "content"]);
const ALLOWED_LEGACY_CONTEXT = new Set(["sourceProblemTitle", "sourceProblemId", "sourceDiscoveryId"]);
const FORBIDDEN_CLIENT_FIELDS = new Set(["userId", "ownerId", "plan", "quota", "capability", "executionId", "status", "requestFingerprint", "request_fingerprint", "fingerprint", "allowedEvidenceIds", "derivedAnalysis", "calibration", "diagnostics", "workflowVersion", "technicalContext", "authorization", "authorizationMode"]);

type AuthenticatedScanUser = Readonly<{ id?: string }>;
export type ScanServerOrchestrationConfig = Readonly<{ workflowEnabled: boolean; persistenceShadowEnabled: boolean; allowedUserIds: ReadonlySet<string> }>;
export type ScanServerOrchestrationSuccessResponse = Readonly<{ success: true; scanId?: string; workflow: Readonly<{ version: ScanWorkflowResult["version"]; executionId: string; status: "completed"; problemIntelligence: ScanWorkflowResult["problemIntelligence"]; problemCalibration: Pick<ScanWorkflowResult["problemCalibration"], "version" | "score10" | "score100" | "scoreBand" | "reliabilityClassification">; solutionIntelligence: ScanWorkflowResult["solutionIntelligence"]; evidenceSummary: ScanWorkflowResult["evidence"]; processingHistory: ScanWorkflowResult["processingHistory"]; technicalContext: ScanWorkflowResult["technicalContext"] }> }>;
export type ScanServerOrchestrationFailureResponse = Readonly<{ success: false; error: Readonly<{ code: ScanWorkflowFailureResult["error"]["code"]; stage: ScanWorkflowFailureResult["error"]["stage"]; message: string }>; execution: Readonly<{ version: ScanWorkflowFailureResult["version"]; executionId: string; status: "failed"; processingHistory: ScanWorkflowFailureResult["processingHistory"] }> }>;

function objectRecord(value: unknown) { return Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype); }
function failInvalid(): never { throw new ScanEvidenceIngestionError("scan_evidence_request_invalid"); }
function validateKeys(record: Record<string, unknown>, allowed: Set<string>) { for (const key of Object.keys(record)) if (!allowed.has(key) || FORBIDDEN_CLIENT_FIELDS.has(key)) failInvalid(); }
function stringField(value: unknown, max: number) { if (value === undefined || value === null) return undefined; if (typeof value !== "string") failInvalid(); const normalized = value.trim().slice(0, max); return normalized || undefined; }
function parseIntent(value: unknown) { if (!objectRecord(value)) failInvalid(); const record = value as Record<string, unknown>; validateKeys(record, ALLOWED_INTENT); const market = stringField(record.market, 120); const niche = stringField(record.niche, 120); const audience = stringField(record.audience, 120); const region = stringField(record.region, 80); const description = stringField(record.description, 600); return Object.freeze({ ...(market ? { market } : {}), ...(niche ? { niche } : {}), ...(audience ? { audience } : {}), ...(region ? { region } : {}), ...(description ? { description } : {}) }); }
function parseLegacyContext(value: unknown) { if (value === undefined) return undefined; if (!objectRecord(value)) failInvalid(); const record = value as Record<string, unknown>; validateKeys(record, ALLOWED_LEGACY_CONTEXT); return Object.freeze({ sourceProblemTitle: stringField(record.sourceProblemTitle, 200), sourceProblemId: stringField(record.sourceProblemId, 120), sourceDiscoveryId: stringField(record.sourceDiscoveryId, 120) }); }
function parseDiscoveryProblemId(value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length !== 36) throw new DiscoveryContextUnavailable();
  return value;
}
function parseWeeklyReference(value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !parseWeeklyOpportunityRef(value)) throw new WeeklyOpportunityUnavailable();
  return value;
}

async function loadWeeklyScanContext(userId: string, reference: string, client: ReturnType<typeof createScanOrchestrationPersistenceClient>) {
  const { editionId, key, opportunity, sources, synthetic } = await resolveWeeklyOpportunity(userId, reference, client);
  const stances = new Map(opportunity.observations.map(({ sourceId, stance }) => [sourceId, stance]));
  return {
    title: WEEKLY_BEATS[key].label,
    editionId,
    synthetic,
    weekly: {
      segment: opportunity.segment,
      problem: opportunity.problem,
      researchObjective: opportunity.next.action,
    },
    externalSnippets: groupWeeklyScanEvidence(sources).map((snippet) => ({
      ...snippet,
      sources: snippet.sources.map((source) => ({ ...source, stance: stances.get(source.id) })),
    })),
  };
}

function parseItems(value: unknown) { if (value === undefined) return undefined; if (!Array.isArray(value)) failInvalid(); return Object.freeze(value.map((item) => { if (!objectRecord(item)) failInvalid(); const record = item as Record<string, unknown>; validateKeys(record, ALLOWED_ITEM); const content = stringField(record.content, 4_000); if (!content) failInvalid(); const title = stringField(record.title, 120); return Object.freeze({ ...(title ? { title } : {}), content }); })) as readonly (ScanExternalSnippetInput | ScanDiscoverContextInput)[]; }
function parseBoundedJson(raw: FormDataEntryValue | null) { if (raw === null) return undefined; if (typeof raw !== "string" || raw.length > 80_000) failInvalid(); try { return JSON.parse(raw); } catch { failInvalid(); } }


export type ScanLegacyContext = Readonly<{ sourceProblemTitle?: string; sourceProblemId?: string; sourceDiscoveryId?: string }>;
type ScanOrchestrationInput = ScanWorkflowInput & { legacyContext?: ScanLegacyContext; discoveryProblemId?: string; weeklyOpportunity?: string };
type ScanDiscoveryContext = Awaited<ReturnType<typeof loadScanDiscoveryContext>>;
type WeeklyScanContext = Awaited<ReturnType<typeof loadWeeklyScanContext>>;
type ScanPersistenceClient = Pick<SupabaseClient, "from" | "rpc">;

function readSupabaseConfig(env: NodeJS.ProcessEnv = process.env) { const url = env.NEXT_PUBLIC_SUPABASE_URL; const key = env.SUPABASE_SERVICE_ROLE_KEY; if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL is missing."); if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing."); return { url, key }; }
export function createScanOrchestrationPersistenceClient(): SupabaseClient { const { url, key } = readSupabaseConfig(); return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }); }
async function finishLegacyScan(client: ScanPersistenceClient, scanId: string, userId: string, status: "completed" | "failed") { const { error } = await client.from("scan").update({ status }).eq("id", scanId).eq("user_id", userId).eq("status", "processing"); if (error) throw error; }
async function persistLegacyResults(
  client: ScanPersistenceClient,
  userId: string,
  scanId: string,
  workflow: ScanWorkflowResult,
  legacyContext?: ScanLegacyContext,
  discoveryContext?: ScanDiscoveryContext,
  weeklyContext?: WeeklyScanContext,
  weeklyOpportunity?: string,
) {
  const p = workflow.problemIntelligence;
  const research: ScanResearch = {
    version: "scan-research@1",
    executionId: workflow.executionId,
    technical: workflow.technicalContext,
    evidence: workflow.reviewEvidence.map((item) => {
      if (item.sourceKind !== "external_snippet") return item;
      const ordinal = Number(item.evidenceId.split("-").at(-1));
      if (weeklyContext) return { ...item, weeklySources: weeklyContext.externalSnippets[ordinal - 1]?.sources };
      if (discoveryContext) return { ...item, discoveryCitations: discoveryContext.externalSnippets[ordinal - 1]?.citations };
      return item;
    }),
    problemClaims: p.grounding,
    solution: workflow.solutionIntelligence,
    reliability: workflow.problemCalibration.reliabilityClassification,
    supportScore: workflow.problemCalibration.score10,
    ...(weeklyOpportunity ? { weeklyOpportunity } : {}),
    ...(discoveryContext ? { discovery: { problemId: discoveryContext.sourceProblemId, discoveryId: discoveryContext.sourceDiscoveryId } } : {}),
  };
  const { error: analysisError } = await client.from("evidence_analysis").insert({
    scan_id: scanId,
    inferred_market: p.inferred_market,
    audience_summary: p.audience_summary,
    evidence_summary: p.evidence_summary,
    pain_points: p.pain_points,
    repeated_patterns: p.repeated_patterns,
    workflow_problems: p.workflow_problems,
    willingness_to_pay_signals: p.willingness_to_pay_signals,
    opportunity_angles: p.opportunity_angles,
    confidence_score: workflow.problemCalibration.score10,
    research_provenance: research,
  });
  if (analysisError) throw analysisError;

  const { solutionIntelligence } = workflow;
  if (solutionIntelligence.validationReadiness.readiness === "not_ready" ||
      solutionIntelligence.recommendedCategory === "no_build_recommended" ||
      workflow.problemCalibration.reliabilityClassification === "insufficient_evidence") return;
  const candidates = solutionIntelligence.evaluatedCategories
    .filter(({ category }) => category !== "validate_first" && category !== "no_build_recommended")
    .slice(0, 3);
  const rows = candidates.map((solution) => ({
    user_id: userId,
    scan_id: scanId,
    source_problem_title: legacyContext?.sourceProblemTitle || workflow.intent.market || p.inferred_market || null,
    source_problem_id: legacyContext?.sourceProblemId || null,
    source_discovery_id: legacyContext?.sourceDiscoveryId || null,
    title: categoryOpportunityTitle(solution.category, p.inferred_market || workflow.intent.market || "this workflow"),
    score: Math.round(solution.suitability * 100) / 10,
    pain: p.pain_points || p.evidence_summary || null,
    customer: p.audience_summary || workflow.intent.audience || null,
    mvp: solution.rationale.text,
    pricing: p.willingness_to_pay_signals || null,
    problem_summary: p.evidence_summary || p.pain_points || null,
    target_customer: p.audience_summary || null,
    mvp_roadmap: solution.prerequisites.map(({ text }) => text).join("\n") || null,
    validation_questions: solution.category === solutionIntelligence.recommendedCategory
      ? solutionIntelligence.nextValidationAction.text : null,
  }));
  if (rows.length === 0) return;
  const { error: opportunityError } = await client.from("opportunities").insert(rows);
  if (opportunityError) throw opportunityError;
}
export async function executeAcceptedScanWorkflow(input: ScanOrchestrationInput, _request: Request, user: AuthenticatedScanUser, authorization: ScanWorkflowAuthorizationContext, client = createScanOrchestrationPersistenceClient(), discoveryContext?: ScanDiscoveryContext, weeklyContext?: WeeklyScanContext) {
  const userId = user.id || "";
  const evidence = await ingestScanEvidence(input);
  if (evidence.totals.independentSourceCount === 0) throw new ScanEvidenceIngestionError("scan_evidence_empty");
  const requestIdentity = buildScanRequestFingerprint(userId, input, discoveryContext?.sourceProblemId, input.weeklyOpportunity);
  const acceptance = await acceptScanRequest({ market: input.intent.market ?? input.intent.niche ?? discoveryContext?.sourceProblemTitle.slice(0, 120), audience: input.intent.audience, region: input.intent.region, evidence: input.pastedEvidence }, { id: userId }, client, requestIdentity.fingerprint);
  if (!acceptance.executionClaimRequired) return { acceptance, workflow: null, claim: null } as const;
  const claim = await claimScanExecution(userId, acceptance.scanId, requestIdentity.fingerprint, client);
  console.info("Scan acceptance", { scanId: acceptance.scanId, fingerprintVersion: SCAN_REQUEST_FINGERPRINT_VERSION, disposition: acceptance.disposition, existingStatus: acceptance.existingStatus, claimAttempted: true, claimResult: claim.claimed, unlimitedEntitlementUsed: acceptance.unlimitedEntitlementUsed, retryOfScanId: acceptance.retryOfScanId });
  if (!claim.claimed) return { acceptance, workflow: null, claim } as const;
  try {
    const workflow = await withProviderBudget({ userId, workflow: "scan", requestId: acceptance.scanId }, () => executeScanWorkflow(input, authorization, {
      ...defaultScanWorkflowDependencies,
      ingestEvidence: async () => evidence,
    }));
    await persistLegacyResults(client, userId, acceptance.scanId, workflow, input.legacyContext, discoveryContext, weeklyContext, input.weeklyOpportunity);
    await finishLegacyScan(client, acceptance.scanId, userId, "completed");
    return { acceptance, workflow, claim } as const;
  } catch (error) {
    await finishLegacyScan(client, acceptance.scanId, userId, "failed").catch(() => undefined);
    throw error;
  }
}

// This allowlist is a rollout/access gate only. It does not grant quota or exceptional entitlements.
export function readScanServerOrchestrationConfig(env: NodeJS.ProcessEnv = process.env): ScanServerOrchestrationConfig { return Object.freeze({ workflowEnabled: env.SCAN_SERVER_WORKFLOW_ENABLED === "true", persistenceShadowEnabled: env.SCAN_ARTIFACT_PERSISTENCE_SHADOW_ENABLED === "true", allowedUserIds: new Set((env.SCAN_SERVER_WORKFLOW_ALLOWED_USER_IDS || "").split(",").map((v) => v.trim()).filter(Boolean)) }); }
export function validateJsonScanOrchestrationRequest(body: unknown): ScanOrchestrationInput { if (!objectRecord(body)) failInvalid(); const record = body as Record<string, unknown>; validateKeys(record, ALLOWED_TOP_LEVEL); if (record.files !== undefined) failInvalid(); return Object.freeze({ intent: parseIntent(record.intent), pastedEvidence: stringField(record.pastedEvidence, 12_000), externalSnippets: parseItems(record.externalSnippets) as readonly ScanExternalSnippetInput[] | undefined, discoverContext: parseItems(record.discoverContext) as readonly ScanDiscoverContextInput[] | undefined, legacyContext: parseLegacyContext(record.legacyContext), discoveryProblemId: parseDiscoveryProblemId(record.discoveryProblemId), ...(record.weeklyOpportunity === undefined ? {} : { weeklyOpportunity: parseWeeklyReference(record.weeklyOpportunity) }) }); }
export async function validateMultipartScanOrchestrationRequest(request: Request): Promise<ScanOrchestrationInput> { const form = await request.formData(); for (const key of form.keys()) if (!ALLOWED_MULTIPART.has(key) || FORBIDDEN_CLIENT_FIELDS.has(key)) failInvalid(); const preflight = preflightScanEvidenceMultipartFiles(form.getAll("files")); const files: ScanEvidenceFileInput[] = []; for (const file of preflight.files) files.push({ filename: file.name, mimeType: file.type, byteLength: file.size, bytes: Buffer.from(await file.arrayBuffer()) }); return Object.freeze({ intent: parseIntent(parseBoundedJson(form.get("intent")) ?? {}), pastedEvidence: stringField(form.get("pastedEvidence"), 12_000), files: Object.freeze(files), externalSnippets: parseItems(parseBoundedJson(form.get("externalSnippets"))) as readonly ScanExternalSnippetInput[] | undefined, discoverContext: parseItems(parseBoundedJson(form.get("discoverContext"))) as readonly ScanDiscoverContextInput[] | undefined, legacyContext: parseLegacyContext(parseBoundedJson(form.get("legacyContext"))), discoveryProblemId: parseDiscoveryProblemId(form.get("discoveryProblemId") ?? undefined), ...(form.has("weeklyOpportunity") ? { weeklyOpportunity: parseWeeklyReference(form.get("weeklyOpportunity")) } : {}) }); }
export function authorizeScanOrchestration(user: AuthenticatedScanUser | null, config: Pick<ScanServerOrchestrationConfig, "allowedUserIds">, verifiedBetaAccount = false): ScanWorkflowAuthorizationContext | null {
  if (user?.id && verifiedBetaAccount) return Object.freeze({ authenticated: true, authorizationMode: "eligible_plan" });
  if (user?.id && config.allowedUserIds.has(user.id)) return Object.freeze({ authenticated: true, authorizationMode: "internal_user" });
  return null;
}
export async function persistScanOrchestrationArtifacts(input: { enabled: boolean; user: AuthenticatedScanUser | null; completedWorkflow: ScanWorkflowResult }) { let authorization: ScanArtifactPersistenceAuthorizationContext | null = null; try { authorization = createScanArtifactPersistenceAuthorizationContext(input.user); } catch { authorization = null; } await runScanArtifactPersistenceShadow({ enabled: input.enabled, authorization, completedWorkflow: input.completedWorkflow }); }
export function mapScanOrchestrationSuccessResponse(workflow: ScanWorkflowResult, scanId?: string): ScanServerOrchestrationSuccessResponse { return Object.freeze({ success: true, ...(scanId ? { scanId } : {}), workflow: { version: workflow.version, executionId: workflow.executionId, status: workflow.status, problemIntelligence: workflow.problemIntelligence, problemCalibration: { version: workflow.problemCalibration.version, score10: workflow.problemCalibration.score10, score100: workflow.problemCalibration.score100, scoreBand: workflow.problemCalibration.scoreBand, reliabilityClassification: workflow.problemCalibration.reliabilityClassification }, solutionIntelligence: workflow.solutionIntelligence, evidenceSummary: workflow.evidence, processingHistory: workflow.processingHistory, technicalContext: workflow.technicalContext } }); }
export function mapScanOrchestrationFailureResponse(failure: ScanWorkflowFailureResult): ScanServerOrchestrationFailureResponse { const message = failure.error.code === "scan_workflow_solution_grounding_failed" ? "The generated solutions could not be reliably grounded in the supplied evidence." : failure.error.message; return Object.freeze({ success:false, error:{ code: failure.error.code, stage: failure.error.stage, message }, execution:{ version:failure.version, executionId:failure.executionId, status:failure.status, processingHistory:failure.processingHistory } }); }
export function scanOrchestrationUnavailableResponse() { return Response.json({ success:false, error:{ code:"scan_workflow_temporarily_unavailable", message:"The Scan workflow is temporarily unavailable." } }, { status: 503 }); }
function scanNotExecutedResponse(acceptance: ScanAcceptanceContract) {
  if (acceptance.disposition === "already_completed") return Response.json({ success: true, scanId: acceptance.scanId, reused: true, disposition: acceptance.disposition }, { status: 200 });
  return Response.json({ success: false, scanId: acceptance.scanId, disposition: acceptance.disposition, error: { code: "scan_already_processing", stage: "acceptance", message: "This Scan is already in progress." } }, { status: 202 });
}

export async function runScanServerOrchestration(request: Request, config: ScanServerOrchestrationConfig = readScanServerOrchestrationConfig()): Promise<Response> {
  try {
    if (!config.workflowEnabled) return scanOrchestrationUnavailableResponse();
    const user = await requireUser(request);
    // requireUser has verified persisted Open Beta/owner access. No per-user invitation list applies.
    // Feature availability, SQL account rechecks, plan/month limits and execution claims still apply.
    const authorization = authorizeScanOrchestration(user as AuthenticatedScanUser, config, true);
    if (!authorization) return scanOrchestrationUnavailableResponse();
    const contentType = request.headers.get("content-type") || "";
    const submitted = contentType.includes("multipart/form-data") ? await validateMultipartScanOrchestrationRequest(request) : validateJsonScanOrchestrationRequest(await request.json());
    // Legacy clients cannot supply Discovery ownership or claim public-source provenance.
    if (submitted.legacyContext || submitted.externalSnippets || (submitted.discoveryProblemId && submitted.weeklyOpportunity)) failInvalid();
    const client = createScanOrchestrationPersistenceClient();
    const discovery = submitted.discoveryProblemId
      ? await loadScanDiscoveryContext(client, user.id, submitted.discoveryProblemId)
      : undefined;
    const weekly = submitted.weeklyOpportunity
      ? await loadWeeklyScanContext(user.id, submitted.weeklyOpportunity, client)
      : undefined;
    if (weekly?.synthetic) {
      return Response.json({ success: false, error: {
        code: "scan_synthetic_weekly",
        message: "Synthetic Weekly editions are available for review only.",
      } }, { status: 422 });
    }
    const input = weekly ? {
      ...submitted,
      intent: Object.keys(submitted.intent).length ? submitted.intent : { market: weekly.title },
      externalSnippets: weekly.externalSnippets,
      discoverContext: undefined,
    } : discovery ? {
      ...submitted,
      intent: Object.keys(submitted.intent).length ? submitted.intent : { description: "Review the original excerpts from the Discovery result." },
      legacyContext: discovery,
      externalSnippets: discovery.externalSnippets,
      discoverContext: [{ content: discovery.content }],
    } : submitted;
    if (!input.pastedEvidence || input.pastedEvidence.length < 20) {
      if (!input.files?.length && !input.externalSnippets?.length) {
        return Response.json({ success: false, error: {
          code: "scan_workflow_evidence_failed",
          message: "Add original research or an evidence file before running this Scan.",
        } }, { status: 400 });
      }
    }
    validateScanWorkflowIntent(input.intent);
    const workflowStartedAt = Date.now();
    await recordOperationalEvent({ workflow: "scan", eventType: "started", status: "started", userId: user.id || null, safeMetadata: { provider: "openrouter" } });
    const { acceptance, workflow: result } = await executeAcceptedScanWorkflow(input, request, user, authorization, client, discovery, weekly);
    if (!result) return scanNotExecutedResponse(acceptance);
    await persistScanOrchestrationArtifacts({ enabled: config.persistenceShadowEnabled, user: user as AuthenticatedScanUser, completedWorkflow: result });
    console.info("Scan workflow", buildSafeScanWorkflowLog({ event:"scan_workflow_completed", result }));
    await recordOperationalEvent({ workflow: "scan", eventType: "completed", status: "completed", userId: user.id || null, durationMs: Date.now() - workflowStartedAt, safeMetadata: { scanId: acceptance.scanId, provider: "openrouter", sourcesProcessed: result.evidence.sourceCount } });
    return Response.json(mapScanOrchestrationSuccessResponse(result, acceptance.scanId));
  } catch (error) {
    if (error instanceof WeeklyOpportunityUnavailable) return Response.json({ success: false, error: { code: "scan_weekly_unavailable", message: error.message } }, { status: 404 });
    if (error instanceof DiscoveryContextUnavailable) return Response.json({ success: false, error: { code: "scan_discovery_unavailable", message: error.message } }, { status: 404 });
    if (error instanceof ProviderBudgetError) return Response.json({ success: false, error: { code: "scan_budget_unavailable", message: error.message } }, { status: error.status });
    if (error instanceof ScanWorkflowError) {
      return Response.json({ success: false, error: { code: "scan_workflow_request_invalid", message: "Enter a market, audience, or region before starting the Scan." } }, { status: 400 });
    }
    if (error instanceof AuthError) return Response.json({ success:false, error:"Unauthorized" }, { status:error.status });
    if (isScanWorkflowFailure(error)) { console.warn("Scan workflow", buildSafeScanWorkflowLog({ event:"scan_workflow_failed", failure:error })); await recordOperationalEvent({ workflow: "scan", eventType: "failed", status: "failed", durationMs: undefined, failureCategory: error.error.code, safeMetadata: { provider: "openrouter" } }); return Response.json(mapScanOrchestrationFailureResponse(error), { status: scanWorkflowHttpStatusForFailure(error) }); }
    if (error instanceof ScanAcceptanceError) { await recordOperationalEvent({ workflow: "scan", eventType: "failed", status: "failed", failureCategory: error.code, safeMetadata: { provider: "openrouter", stage: "acceptance" } }).catch(() => undefined); return Response.json({ success:false, error:{ code:error.code, stage:"acceptance", message:error.message } }, { status: scanAcceptanceHttpStatusForCode(error.code) }); }
    if (error instanceof ScanEvidenceIngestionError) return Response.json({ success:false, error:{ code:error.code, message:publicScanEvidenceErrorMessage(error.code) } }, { status: scanEvidenceHttpStatusForCode(error.code) });
    await recordOperationalEvent({ workflow: "scan", eventType: "failed", status: "failed", failureCategory: "scan_workflow_persistence_failed", safeMetadata: { provider: "openrouter", stage: "persistence" } }).catch(() => undefined);
    return Response.json({ success:false, error:{ code:"scan_acceptance_persistence_failed", stage:"persistence", message:"The Scan could not be accepted." } }, { status:500 });
  }
}

export async function getScanDiscoveryContext(request: Request) {
  try {
    const user = await requireUser(request);
    const params = new URL(request.url).searchParams;
    const weeklyRef = params.get("weeklyOpportunity");
    if (weeklyRef !== null) {
      if (params.has("discoveryProblemId") || params.getAll("weeklyOpportunity").length !== 1) throw new WeeklyOpportunityUnavailable();
      const context = await loadWeeklyScanContext(user.id, weeklyRef, createScanOrchestrationPersistenceClient());
      return Response.json({
        title: context.title, editionId: context.editionId, synthetic: context.synthetic, weekly: context.weekly,
        externalSourceCount: context.externalSnippets.length,
      },
        { headers: { "Cache-Control": "private, no-store" } });
    }
    if (params.getAll("discoveryProblemId").length !== 1) throw new DiscoveryContextUnavailable();
    const problemId = params.get("discoveryProblemId") ?? "";
    const context = await loadScanDiscoveryContext(createScanOrchestrationPersistenceClient(), user.id, problemId);
    return Response.json({
      title: context.sourceProblemTitle,
      discovery: {
        audience: stringField(context.preview.audience, 120),
        problem: stringField(context.preview.problem, 800),
        solutionHypotheses: stringField(context.preview.solutionHypotheses, 800),
      },
      externalSourceCount: context.externalSnippets.length,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: "Unauthorized" }, { status: error.status });
    if (error instanceof WeeklyOpportunityUnavailable || error instanceof DiscoveryContextUnavailable) return Response.json({ error: error.message }, { status: 404 });
    return Response.json({ error: "Could not load this Discovery result." }, { status: 500 });
  }
}
