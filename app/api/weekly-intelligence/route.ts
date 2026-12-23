import { AuthError, requireUser } from "../_utils/auth";
import { isEditionId, isWeeklyPeriod, type WeeklyReaderResponse } from "@/lib/weekly-editorial/contract";
import { weeklyCalendar } from "@/lib/weekly-editorial/period";
import { readWeeklyArchive, readWeeklyEditions, readWeeklyStatus } from "@/lib/weekly-editorial/read";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(req: Request) {
  try {
    await requireUser(req);
    const params = new URL(req.url).searchParams;
    const before = params.get("before");
    if (params.get("view") === "archive" && [...params.keys()].every((key) => key === "view" || key === "before") &&
        params.getAll("view").length === 1 && params.getAll("before").length <= 1) {
      if (before !== null && !isWeeklyPeriod(before)) {
        return Response.json({ error: "Invalid archive cursor." }, { status: 400, headers });
      }
      return Response.json(await readWeeklyArchive(req, before), { headers });
    }
    if ((params.has("view") || params.has("before")) && !params.has("runId")) {
      return Response.json({ error: "Invalid archive request." }, { status: 400, headers });
    }
    const editionId = params.get("editionId");
    if (params.has("runId") || (editionId !== null && !isEditionId(editionId))) {
      return Response.json({ error: "Weekly edition not found." }, { status: 404, headers });
    }
    const { period, next, publicationDue } = weeklyCalendar(new Date());
    const [editions, research] = await Promise.all([readWeeklyEditions(req, editionId), readWeeklyStatus(req, editionId)]);
    if (editionId && !editions.length && !research?.notice) return Response.json({ error: "Weekly edition not found." }, { status: 404, headers });
    const status = research?.notice?.period === period || editions.some((edition) => edition.period === period) ? "published"
      : !publicationDue ? "upcoming" : editions.length ? "delayed" : "empty";
    return Response.json({ editions, research: research ?? undefined, period, nextPeriod: next, status } satisfies WeeklyReaderResponse, { headers });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status, headers });
    return Response.json({ error: "Could not load Weekly Intelligence." }, { status: 503, headers });
  }
}
