import { AuthError, requireUser } from "../../_utils/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { getPublicBetaStatus } from "@/lib/auth/public-beta";
import { resolveUserCapabilities } from "@/lib/auth/user-capabilities";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const capabilities = await resolveUserCapabilities(user.id);
    const client = createSupabaseAdminClient();
    const { data: entitlement, error } = await client.rpc("application_commercial_entitlements", { p_user_id: user.id });
    if (error || !entitlement) throw new Error("Capabilities unavailable");
    if (!entitlement.allowed) throw new AuthError("Account access denied.", 403);
    return Response.json({
      capabilities: {
        ...capabilities,
        isOwnerAdministrator: entitlement.isOwnerAdministrator,
        scansThisMonth: entitlement.utcMonthUsage.scan,
        discoveriesThisMonth: entitlement.utcMonthUsage.discovery,
        unlimitedScans: entitlement.unlimitedScans,
        entitlement,
      },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AuthError) {
      const publicBeta = error.status === 403 ? await getPublicBetaStatus() : undefined;
      return Response.json({ error: error.message, publicBeta }, { status: error.status, headers: { "Cache-Control": "private, no-store" } });
    }
    return Response.json({ error: "Capabilities unavailable" }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }
}
