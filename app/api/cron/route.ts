import { createHash, timingSafeEqual } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { prepareWeeklyEdition, publishWeeklyEdition, weeklyOperationalStatus } from "@/lib/weekly-editorial/generation";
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
  try {
    if (phase === "status") return Response.json({ generationEnabled, publicationEnabled, ...await weeklyOperationalStatus(createSupabaseAdminClient(), now) }, { headers });
    const mayPrepare = phase !== "publish" && generationEnabled && weeklyCalendar(now).canPrepare;
    const mayPublish = phase !== "prepare" && publicationEnabled && weeklyCalendar(now).publicationDue;
    if (!mayPrepare && !mayPublish) return Response.json({ code: "weekly_schedule_disabled_or_outside_window" }, { headers });
    const db = createSupabaseAdminClient();
    // Reconciliation publishes a ready edition before considering recovery.
    let publication = mayPublish ? await publishWeeklyEdition(db, now) : "disabled_or_not_due";
    const preparation = mayPrepare && publication !== "published" ? await prepareWeeklyEdition(db, () => new Date()) : "skipped";
    if (mayPublish && preparation === "ready") publication = await publishWeeklyEdition(db, new Date());
    console.info("Weekly editorial scheduler", { phase, period: weeklyCalendar(now).period, preparation, publication });
    const status = ["configuration_missing", "budget", "research", "model", "quality", "storage", "claim_expired"].includes(preparation) ? 503 : 200;
    return Response.json({ preparation, publication }, { headers, status });
  } catch {
    console.warn("Weekly editorial scheduler unavailable", { phase, period: weeklyCalendar(now).period });
    return Response.json({ code: "weekly_storage_unavailable" }, { status: 503, headers });
  }
}
