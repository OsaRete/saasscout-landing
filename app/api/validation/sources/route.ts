import { validationHandler } from "@/lib/validation/server/http";
import { validationAdmission } from "@/lib/validation/server/release-policy";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const denied = validationAdmission("subject.source", request.method);
  if (denied) return denied;
  return validationHandler(request, "subject.source", (service, ownerId) => {
    const query = new URL(request.url).searchParams;
    return service.readSource(ownerId, query.get("type") ?? "", query.get("id") ?? "");
  });
}

export {
  validationDisabledResponse as HEAD,
  validationDisabledResponse as POST,
  validationDisabledResponse as PUT,
  validationDisabledResponse as PATCH,
  validationDisabledResponse as DELETE,
  validationDisabledResponse as OPTIONS,
} from "@/lib/validation/server/release-policy";
