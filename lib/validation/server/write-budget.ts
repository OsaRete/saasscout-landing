import "server-only";
import type { SupabaseAdminClient } from "@/lib/supabase/server-admin";
import { ValidationServerError } from "./contracts";

export async function takeValidationWriteSlot(db: SupabaseAdminClient, ownerId: string) {
  const { data, error } = await db.rpc("validation_take_owner_write_slot", { p_owner_id: ownerId });
  if (error || typeof data !== "boolean")
    throw new ValidationServerError(503, "constraint_conflict", "Validation authoring is temporarily unavailable.");
  if (!data)
    throw new ValidationServerError(429, "rate_limited", "You reached the hourly limit for Validation authoring. Try again later.");
}
