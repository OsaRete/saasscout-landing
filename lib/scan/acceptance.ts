import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export const SCAN_ACCEPTANCE_VERSION = "scan-acceptance@2" as const;

export type ScanAcceptanceInput = Readonly<{
  market?: string;
  audience?: string;
  region?: string;
  evidence?: string;
}>;

export type ScanAcceptanceContract = Readonly<{
  version: typeof SCAN_ACCEPTANCE_VERSION;
  scanId: string;
  disposition: "created" | "reused_pending" | "already_processing" | "already_completed" | "retry_created";
  existingStatus: "pending" | "processing" | "completed" | "failed" | null;
  executionClaimRequired: boolean;
  unlimitedEntitlementUsed: boolean;
  attemptNumber: number;
  retryOfScanId: string | null;
}>;

export type ScanExecutionClaim = Readonly<{ claimed: boolean; resultingStatus: "processing" | "completed" | "failed" | null; rejectionCode: string | null }>;

export class ScanAcceptanceError extends Error {
  readonly code: "scan_acceptance_request_invalid" | "scan_acceptance_persistence_failed" | "scan_acceptance_limit_exceeded" | "scan_global_budget_unavailable";

  constructor(
    code: "scan_acceptance_request_invalid" | "scan_acceptance_persistence_failed" | "scan_acceptance_limit_exceeded" | "scan_global_budget_unavailable",
    message = "The Scan acceptance request is invalid.",
  ) {
    super(message);
    this.name = "ScanAcceptanceError";
    this.code = code;
  }
}

type AuthenticatedScanUser = Readonly<{ id: string }>;
type ScanAcceptanceRpcResult = Readonly<Record<string, unknown>>;
type InsertableSupabaseClient = Pick<SupabaseClient, "from" | "rpc">;

function objectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype);
}

export function scanAcceptanceHttpStatusForCode(code: ScanAcceptanceError["code"]): number {
  if (code === "scan_global_budget_unavailable") return 503;
  if (code === "scan_acceptance_limit_exceeded") return 402;
  if (code === "scan_acceptance_persistence_failed") return 500;
  return 400;
}

function normalizeRpcResult(data: unknown): ScanAcceptanceRpcResult | null {
  if (Array.isArray(data)) return objectRecord(data[0]) ? data[0] : null;
  return objectRecord(data) ? data : null;
}

export async function acceptScanRequest(input: ScanAcceptanceInput, user: AuthenticatedScanUser, client: InsertableSupabaseClient, requestFingerprint: string): Promise<ScanAcceptanceContract> {
  const { data, error } = await client.rpc("accept_scan_request_v2", {
    p_user_id: user.id,
    p_request_fingerprint: requestFingerprint,
    p_market: input.market ?? null,
    p_audience: input.audience ?? null,
    p_region: input.region ?? null,
    p_evidence: input.evidence ?? null,
  });

  const result = normalizeRpcResult(data);

  if (error || !result) {
    throw new ScanAcceptanceError("scan_acceptance_persistence_failed", "The Scan could not be accepted.");
  }

  if (result.accepted === false && result.rejection_code === "scan_limit_exceeded") {
    throw new ScanAcceptanceError("scan_acceptance_limit_exceeded", "You have reached your plan Scan limit.");
  }

  if (result.accepted === false && result.rejection_code === "global_budget_unavailable") {
    throw new ScanAcceptanceError("scan_global_budget_unavailable", "Global provider spending admission is unavailable or exhausted.");
  }

  const dispositions = new Set(["created", "reused_pending", "already_processing", "already_completed", "retry_created"]);
  const statuses = new Set(["pending", "processing", "completed", "failed"]);
  if (result.accepted !== true || typeof result.scan_id !== "string" || !dispositions.has(String(result.disposition)) ||
      !(result.existing_status === null || statuses.has(String(result.existing_status))) || typeof result.execution_claim_required !== "boolean" ||
      typeof result.unlimited_entitlement_used !== "boolean" || typeof result.attempt_number !== "number") {
    throw new ScanAcceptanceError("scan_acceptance_persistence_failed", "The Scan could not be accepted.");
  }

  return Object.freeze({ version: SCAN_ACCEPTANCE_VERSION, scanId: result.scan_id, disposition: result.disposition as ScanAcceptanceContract["disposition"], existingStatus: result.existing_status as ScanAcceptanceContract["existingStatus"], executionClaimRequired: result.execution_claim_required, unlimitedEntitlementUsed: result.unlimited_entitlement_used, attemptNumber: result.attempt_number, retryOfScanId: typeof result.retry_of_scan_id === "string" ? result.retry_of_scan_id : null });
}

export async function claimScanExecution(userId: string, scanId: string, requestFingerprint: string, client: InsertableSupabaseClient): Promise<ScanExecutionClaim> {
  const { data, error } = await client.rpc("claim_scan_execution_v1", { p_user_id: userId, p_scan_id: scanId, p_request_fingerprint: requestFingerprint });
  const result = normalizeRpcResult(data);
  if (error || !result || typeof result.claimed !== "boolean") throw new ScanAcceptanceError("scan_acceptance_persistence_failed", "The Scan execution could not be claimed.");
  return Object.freeze({ claimed: result.claimed, resultingStatus: result.resulting_status === "processing" || result.resulting_status === "completed" || result.resulting_status === "failed" ? result.resulting_status : null, rejectionCode: typeof result.rejection_code === "string" ? result.rejection_code : null });
}
