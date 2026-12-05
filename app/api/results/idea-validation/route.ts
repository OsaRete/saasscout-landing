import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { AuthError, requireUser } from "../../_utils/auth";
import { aggregateUserDataMoat, type DataMoatAggregationClient } from "@/lib/data-moat/aggregation";
import { buildIdeaValidationDataMoatContext, stripIdeaValidationDiagnostics, validateIdeaAgainstDataMoatContext } from "@/lib/idea-validation";
import { RESULTS_IDEA_VALIDATION_MAX_IDEAS } from "@/lib/results/idea-validation-contract";
import { recordOperationalEvent } from "@/lib/operational-events";
import { priorScanEvidenceContext, readPriorScanEvidence } from "@/lib/results/prior-scan-evidence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AcceptedIdea = Readonly<{ id: string }>;
const opportunityId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getSupabaseUserClient(req: Request) {
  const token = req.headers.get("authorization")?.slice("Bearer ".length).trim() || "";
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "",
    { global: { headers: { Authorization: `Bearer ${token}` } } },
  );
}

function parseIdeas(body: unknown): { ideas: AcceptedIdea[]; requestedCount: number; error?: string } {
  if (!body || typeof body !== "object" || !Array.isArray((body as { ideas?: unknown }).ideas)) return { ideas: [], requestedCount: 0, error: "invalid_ideas" };
  const rawIdeas = (body as { ideas: Array<{ id?: unknown } | null> }).ideas;
  if (rawIdeas.length > RESULTS_IDEA_VALIDATION_MAX_IDEAS) return { ideas: [], requestedCount: rawIdeas.length, error: "too_many_ideas" };

  const ideas: AcceptedIdea[] = [];
  for (const idea of rawIdeas) if (typeof idea?.id === "string" && opportunityId.test(idea.id)) {
    ideas.push({ id: idea.id.toLowerCase() });
  }

  return { ideas, requestedCount: rawIdeas.length };
}

function logResultsValidation(event: string, payload: Record<string, unknown>) {
  console.info("Results idea validation diagnostics", { event, ...payload });
}

export async function POST(req: Request) {
  const requestStartedAt = Date.now();
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => null);
    const parsed = parseIdeas(body);

    if (parsed.error === "invalid_ideas") {
      logResultsValidation("results_idea_validation_rejected", { requestedCount: parsed.requestedCount, acceptedCount: 0, reason: parsed.error, durationMs: Date.now() - requestStartedAt });
      return NextResponse.json({ error: "invalid_ideas" }, { status: 400 });
    }

    if (parsed.error === "too_many_ideas") {
      logResultsValidation("results_idea_validation_rejected", { requestedCount: parsed.requestedCount, acceptedCount: 0, maxIdeas: RESULTS_IDEA_VALIDATION_MAX_IDEAS, reason: parsed.error, durationMs: Date.now() - requestStartedAt });
      return NextResponse.json({ error: "too_many_ideas", maxIdeas: RESULTS_IDEA_VALIDATION_MAX_IDEAS }, { status: 413 });
    }

    if (parsed.ideas.length === 0) {
      logResultsValidation("results_idea_validation_empty", { requestedCount: parsed.requestedCount, acceptedCount: 0, durationMs: Date.now() - requestStartedAt });
      return NextResponse.json({ validations: {} });
    }

    const client = getSupabaseUserClient(req);
    const owned = await client.from("opportunities").select("id,scan_id,title,mvp,pricing,pain,customer")
      .eq("user_id", user.id).in("id", [...new Set(parsed.ideas.map(({ id }) => id))]);
    if (owned.error) throw owned.error;
    if (!owned.data.length) return NextResponse.json({ validations: {} });
    const ownedById = new Map(owned.data.map((idea) => [idea.id, idea]));
    const aggregationStartedAt = Date.now();
    const aggregation = await aggregateUserDataMoat(client as unknown as DataMoatAggregationClient, user.id, {
      includeSharedContext: false,
      limitPerSource: 100,
    });
    const aggregationDurationMs = Date.now() - aggregationStartedAt;
    const context = buildIdeaValidationDataMoatContext(aggregation);
    const originIds = [...new Set(owned.data.map(({ scan_id }) => scan_id).filter(Boolean))];
    if (!originIds.length) return NextResponse.json({ validations: {} });
    const researchIds = [...new Set([...originIds, ...context.items
      .filter((item) => item.source === "completed_scans").map(({ id }) => id)])];
    const [origins, research] = await Promise.all([
      client.from("scan").select("id,user_id,created_at,status").eq("user_id", user.id).eq("status", "completed").in("id", originIds),
      client.from("evidence_analysis").select("scan_id,research_provenance").in("scan_id", researchIds),
    ]);
    if (origins.error || research.error) throw origins.error ?? research.error;
    const evidenceByScan = new Map(research.data.map((row) => [row.scan_id, readPriorScanEvidence(row.research_provenance)]));
    const priorContexts = new Map(origins.data.map((origin) => [origin.id, priorScanEvidenceContext(context, origin, evidenceByScan)]));
    const validationStartedAt = Date.now();
    const validations: Array<readonly [string, ReturnType<typeof stripIdeaValidationDiagnostics>]> = [];
    const validatedById = new Map<string, ReturnType<typeof stripIdeaValidationDiagnostics>>();

    for (const requested of parsed.ideas) {
      const idea = ownedById.get(requested.id);
      const priorContext = idea && priorContexts.get(idea.scan_id);
      if (!idea || !priorContext) continue;
      const existing = validatedById.get(idea.id);
      if (existing) {
        validations.push([idea.id, existing] as const);
        continue;
      }

      const validation = stripIdeaValidationDiagnostics(validateIdeaAgainstDataMoatContext({
        userId: user.id,
        idea: {
          title: idea.title,
          summary: (idea.mvp || idea.pricing)?.slice(0, 600),
          problem: idea.pain?.slice(0, 600),
          audience: idea.customer?.slice(0, 240),
        },
        dataMoatContext: priorContext,
      }));
      validatedById.set(idea.id, validation);
      validations.push([idea.id, validation] as const);
    }

    const durationMs = Date.now() - requestStartedAt;
    logResultsValidation("results_idea_validation_completed", {
      requestedCount: parsed.requestedCount,
      acceptedCount: parsed.ideas.length,
      uniqueIdeaCount: validatedById.size,
      successfulValidationCount: validations.length,
      aggregationDurationMs,
      validationDurationMs: Date.now() - validationStartedAt,
      durationMs,
    });

    await recordOperationalEvent({ workflow: "results_validation", eventType: context.aggregationDiagnostics.normalizationFailures.length > 0 ? "degraded" : "completed", status: context.aggregationDiagnostics.normalizationFailures.length > 0 ? "degraded" : "completed", userId: user.id, durationMs, safeMetadata: { batchSize: parsed.ideas.length, ideasValidated: validatedById.size, aggregationSources: aggregation.diagnostics.sourcesQueried.length } });

    return NextResponse.json({
      validations: Object.fromEntries(validations),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: "Unauthorized" }, { status: error.status });
    }

    await recordOperationalEvent({ workflow: "results_validation", eventType: "failed", status: "failed", durationMs: Date.now() - requestStartedAt, failureCategory: error instanceof Error ? error.name : "results_idea_validation_failed", safeMetadata: {} });

    console.error("Results idea validation failed", {
      event: "results_idea_validation_failed",
      errorName: error instanceof Error ? error.name : "UnknownError",
      durationMs: Date.now() - requestStartedAt,
    });

    return NextResponse.json({ error: "results_idea_validation_failed" }, { status: 500 });
  }
}
