const methods = ["survey", "interactive_prototype", "external_mvp", "commercial_intent"] as const;
export type ParticipantReceiptMethod = (typeof methods)[number];

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

async function digest(value: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

async function requestIdForReceipt(receipt: string) {
  // Keep the existing idempotency and retry contract. Only this digest is sent
  // to the submission endpoint. It cannot be used in place of the receipt.
  const bytes = (await digest(`saasscout.validation.participant-receipt:${receipt}`)).slice(0, 16);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const value = hex(bytes);
  return [value.slice(0, 8), value.slice(8, 12), value.slice(12, 16), value.slice(16, 20), value.slice(20)].join("-");
}

export async function createParticipantReceipt(method: ParticipantReceiptMethod, publicToken: string) {
  const publicationHash = hex(await digest(publicToken));
  const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
  const code = `v1.${method}.${publicationHash}.${secret}`;
  return { code, requestId: await requestIdForReceipt(code) };
}

export async function parseParticipantReceipt(code: string) {
  const parts = /^v1\.([a-z_]+)\.([a-f0-9]{64})\.[a-f0-9]{64}$/.exec(code);
  if (!parts || !methods.includes(parts[1] as ParticipantReceiptMethod)) return null;
  return {
    method: parts[1] as ParticipantReceiptMethod,
    publicationHash: parts[2],
    requestId: await requestIdForReceipt(code),
  };
}
