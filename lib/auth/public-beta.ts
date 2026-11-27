import "server-only";

import { createSupabaseAdminClient } from "../supabase/server-admin";

export type PublicBetaStatus = "open" | "closed" | "unavailable";

export async function getPublicBetaStatus(): Promise<PublicBetaStatus> {
  try {
    const { data, error } = await createSupabaseAdminClient()
      .from("application_beta_release")
      .select("open_free_beta")
      .eq("singleton", true)
      .abortSignal(AbortSignal.timeout(3000))
      .maybeSingle();

    if (error || typeof data?.open_free_beta !== "boolean") return "unavailable";
    return data.open_free_beta ? "open" : "closed";
  } catch {
    return "unavailable";
  }
}
