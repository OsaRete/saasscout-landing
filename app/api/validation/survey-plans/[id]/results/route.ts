import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { validationHandler } from "@/lib/validation/server/http";
import { validationAdmission } from "@/lib/validation/server/release-policy";
import { SurveyService } from "@/lib/validation/server/surveys";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = validationAdmission("survey.results", request.method);
  if (denied) return denied;
  const { id } = await context.params;
  const offset = Number(new URL(request.url).searchParams.get("offset") ?? 0);
  return validationHandler(request, "survey.results", (_, ownerId) =>
    new SurveyService(createSupabaseAdminClient()).results(ownerId, id, offset),
  );
}

export {
  validationDisabledResponse as HEAD,
  validationDisabledResponse as POST,
  validationDisabledResponse as PUT,
  validationDisabledResponse as PATCH,
  validationDisabledResponse as DELETE,
  validationDisabledResponse as OPTIONS,
} from "@/lib/validation/server/release-policy";
