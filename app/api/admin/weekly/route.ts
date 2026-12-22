import { AuthError, authenticatedDataClient } from "../../_utils/auth";
import { requireOwnerAdministrator } from "@/lib/auth/owner-administrator";
import { parseUniqueJson } from "@/lib/parse-unique-json";
import { isEditionId, isWeeklyPeriod } from "@/lib/weekly-editorial/contract";
import { weeklyCalendar } from "@/lib/weekly-editorial/period";
import { weeklyIndicator, type WeeklyReview } from "@/lib/weekly-editorial/review";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
function failure(error: unknown) {
  return Response.json({ error: error instanceof AuthError ? error.message : "Weekly review unavailable." },
    { status: error instanceof AuthError ? error.status : 503, headers });
}

export async function GET(request: Request) {
  try {
    const { user, client } = await requireOwnerAdministrator(request);
    const now = new Date();
    const params = new URL(request.url).searchParams;
    const period = params.get("period") ?? weeklyCalendar(now).period;
    if (!isWeeklyPeriod(period)) throw new AuthError("Invalid period.", 400);
    const { data, error } = await client.rpc("weekly_owner_review", { p_actor: user.id, p_period: period });
    if (error || !data) throw new Error();
    const review = data as WeeklyReview;
    return Response.json({ indicator: weeklyIndicator(review, now), ...(params.has("summary") ? {} : { review }) }, { headers });
  } catch (error) { return failure(error); }
}

async function confirmation(req: Request) {
  if (req.headers.get("content-type")?.split(";")[0].trim() !== "application/json") throw new AuthError("JSON required.", 415);
  const reader = req.body?.getReader();
  if (!reader) throw new AuthError("Body required.", 400);
  const buffer = new Uint8Array(512);
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > buffer.length) {
      await reader.cancel();
      throw new AuthError("Request too large.", 413);
    }
    buffer.set(value, size);
    size += value.length;
  }
  try {
    const body = parseUniqueJson(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, size))) as Record<string, unknown>;
    if (Object.keys(body).length === 5 && body.confirm === true && typeof body.edition === "string" && isEditionId(body.edition) &&
        (body.attempt === 1 || body.attempt === 2) && (body.kind === "opportunity" || body.kind === "monitoring") &&
        typeof body.digest === "string" && /^[a-f0-9]{64}$/.test(body.digest)) {
      return { p_edition: body.edition, p_attempt: body.attempt, p_digest: body.digest, p_kind: body.kind };
    }
  } catch { /* Reject malformed and duplicate properties alike. */ }
  throw new AuthError("Confirm the exact current review.", 400);
}

export async function POST(request: Request) {
  try {
    const { user, client } = await requireOwnerAdministrator(request);
    // Next's internal request URL can use a different host behind a proxy.
    const site = new URL(process.env.NEXT_PUBLIC_SITE_URL || request.url);
    if (request.headers.get("origin") !== site.origin || request.headers.get("host") !== site.host) throw new AuthError("Invalid origin.", 403);
    const args = await confirmation(request);
    const ticket = await client.rpc("weekly_review_ticket", { p_actor: user.id, ...args });
    if (ticket.error) throw new Error();
    if (!ticket.data) throw new AuthError("Review denied.", 403);
    const actor = authenticatedDataClient(request.headers.get("authorization")!.slice(7).trim());
    const { data, error } = await actor.rpc("weekly_confirm_review", { p_ticket: ticket.data });
    if (error) throw new Error();
    if (data === "denied") throw new AuthError("Review denied.", 403);
    if (data !== "approved" && data !== "already_approved") throw new AuthError("Review changed. Reload the draft.", 409);
    return Response.json({ result: data }, { headers });
  } catch (error) { return failure(error); }
}
