import { createHash, timingSafeEqual } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { WeeklyDeadline } from "@/lib/weekly-editorial/deadline";
import { weeklyPhase, prepareWeeklyEdition, publishWeeklyEdition, weeklyOperationalStatus } from "@/lib/weekly-editorial/generation";
import { weeklyCalendar } from "@/lib/weekly-editorial/period";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const headers = { "Cache-Control": "private, no-store" };
const hash = (value: string) => createHash("sha256").update(value).digest();

export async function HEAD() {
  return new Response(null, { status: 405, headers });
}

export async function GET(req: Request) {
  const deadline = new WeeklyDeadline();
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ code: "weekly_schedule_configuration_invalid" }, { status: 503, headers });
  if (!timingSafeEqual(hash(req.headers.get("authorization") || ""), hash(`Bearer ${secret}`))) {
    return Response.json({ code: "weekly_schedule_unauthorized" }, { status: 401, headers });
  }

  const query = new URL(req.url).searchParams;
  const phase = query.get("phase");
  if (query.size !== 1 || !phase || !["prepare", "publish", "reconcile", "status"].includes(phase)) {
    return Response.json({ code: "weekly_schedule_phase_invalid" }, { status: 400, headers });
  }
  const generationEnabled = process.env.WEEKLY_SCHEDULED_GENERATION_ENABLED === "true";
  const publicationEnabled = process.env.WEEKLY_PUBLICATION_ENABLED === "true";
  const now = new Date();
  const invocation = crypto.randomUUID();
  let preparation = "storage";
  let publication = "unconfirmed";
  try {
    if (phase === "status") return Response.json({ generationEnabled, publicationEnabled, ...await weeklyOperationalStatus(createSupabaseAdminClient(), now) }, { headers });
    const mayPrepare = phase !== "publish" && generationEnabled && weeklyCalendar(now).canPrepare;
    const mayPublish = phase !== "prepare" && publicationEnabled && weeklyCalendar(now).publicationDue;
    const db = createSupabaseAdminClient();
    await weeklyPhase(db, deadline, invocation, phase, true);
    if (!mayPrepare && !mayPublish) {
      await weeklyPhase(db, deadline, invocation, phase, false, "disabled_or_outside_window", "disabled_or_not_due");
      return Response.json({ code: "weekly_schedule_disabled_or_outside_window" }, { headers });
    }
    // Reconciliation may publish an already approved edition before considering recovery.
    publication = mayPublish ? await publishWeeklyEdition(db, phase === "reconcile", deadline) : "disabled_or_not_due";
    preparation = mayPrepare && ["disabled_or_not_due", "no_edition", "incomplete", "publication_unauthorized"].includes(publication)
      ? await prepareWeeklyEdition(db, () => new Date(), fetch, deadline) : "skipped";
    const recovered = phase === "reconcile" && mayPublish && ["coverage", "monitoring", "opportunity"].includes(preparation);
    if (recovered) {
      // Finalize committed. Re-read under the existing release lock, including current grant and approval.
      // Reserve two capped 3s RPCs plus 1s margin for release and the terminal phase event.
      publication = "unconfirmed";
      publication = deadline.remaining(165_000) >= 7_000
        ? await publishWeeklyEdition(db, true, deadline) ?? "unconfirmed"
        : "publication_deadline";
    }
    await weeklyPhase(db, deadline, invocation, phase, false, preparation, publication);
    console.info("Weekly editorial scheduler", { phase, period: weeklyCalendar(now).period, preparation, publication });
    const status = ["deadline", "configuration_missing", "budget", "research", "model", "quality", "storage", "claim_expired"].includes(preparation) ||
      ["configuration_missing", "invalid_draft", "publication_deadline", "unconfirmed"].includes(publication) ||
      (recovered && ["no_edition", "incomplete"].includes(publication)) ? 503 : 200;
    return Response.json({ preparation, publication }, { headers, status });
  } catch {
    if (phase !== "status") {
      try { await weeklyPhase(createSupabaseAdminClient(), deadline, invocation, phase, false, preparation, publication); }
      catch { /* A missing terminal event remains unconfirmed. */ }
    }
    console.warn("Weekly editorial scheduler unavailable", { phase, period: weeklyCalendar(now).period });
    return Response.json({ code: "weekly_storage_unavailable" }, { status: 503, headers });
  }
}
