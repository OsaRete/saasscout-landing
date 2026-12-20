import "server-only";
import { AuthError } from "../../app/api/_utils/auth.ts";
import { BillingError } from "./config.ts";

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function billingFailure(error: unknown) {
  if (error instanceof BillingError || error instanceof AuthError) return json({ error: error.message }, error.status);
  // Stripe errors can contain payment objects, email addresses and request bodies.
  return json({ error: "Billing is temporarily unavailable. Please try again." }, 503);
}

export async function rawBody(request: Request, maxBytes: number) {
  const length = Number(request.headers.get("content-length"));
  if (length > maxBytes) throw new BillingError("Billing request is too large.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new BillingError("A billing request body is required.", 400);
  const timeout = AbortSignal.timeout(5_000);
  const abort = () => { void reader.cancel().catch(() => {}); };
  timeout.addEventListener("abort", abort, { once: true });
  try {
    const chunks: Uint8Array[] = [];
    let count = 0;
    for (;;) {
      const chunk = await reader.read();
      if (timeout.aborted) throw new BillingError("Billing request timed out.", 408);
      if (chunk.done) return Buffer.concat(chunks);
      count += chunk.value.byteLength;
      if (count > maxBytes) {
        abort();
        throw new BillingError("Billing request is too large.", 413);
      }
      chunks.push(chunk.value);
    }
  } finally {
    timeout.removeEventListener("abort", abort);
    reader.releaseLock();
  }
}

export async function readObject(request: Request, keys: string[]) {
  const body = await rawBody(request, 2048);
  let value: unknown;
  try { value = JSON.parse(body.toString("utf8")); } catch { /* handled below */ }
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || !keys.every((key) => Object.hasOwn(value, key))) {
    throw new BillingError("Invalid billing request.", 400);
  }
  return value as Record<string, unknown>;
}
