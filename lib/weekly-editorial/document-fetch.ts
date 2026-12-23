import "server-only";

import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP, isIPv4 } from "node:net";

const maxBytes = 4 * 1024 * 1024;
const forbidden = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) forbidden.addSubnet(network, prefix);
forbidden.addAddress("168.63.129.16");

export function isPublicDocumentAddress(address: string) {
  return isIPv4(address) && !forbidden.check(address);
}

export function editorialDocumentUrl(value: string, hosts: readonly string[]) {
  if (value.length > 2048 || /[\s\\\x00-\x1f\x7f]/.test(value) || !value.startsWith("https://")) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      !url.search && !url.hash && !isIP(url.hostname.replace(/^\[|\]$/g, "")) &&
      hosts.includes(url.hostname) ? url : null;
  } catch { return null; }
}

type DocumentResponse = { url: URL; body: Buffer };

// Pin the validated address to the TLS connection. HTTPS still verifies the
// certificate for the approved hostname. No proxy, cookies or credentials.
export async function retrieveEditorialDocument(
  initial: URL, contentType: "text/html" | "application/pdf", signal = AbortSignal.timeout(8_000),
): Promise<DocumentResponse> {
  const host = initial.hostname;
  let url = editorialDocumentUrl(initial.href, [host]);
  for (let redirects = 0; url && redirects <= 2; redirects++) {
    signal.throwIfAborted();
    const target = url;
    const response = await new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
      const req = request(target, {
        signal, agent: false, family: 4,
        headers: { Accept: contentType, "Accept-Encoding": "identity", "User-Agent": "SaaSScout-Editorial/1.0" },
        lookup(hostname, _options, callback) {
          void lookup(hostname, { all: true, family: 4 }).then((addresses) => {
            if (hostname !== host || !addresses.length || addresses.some(({ address }) => !isPublicDocumentAddress(address))) {
              callback(new Error("Editorial document address refused."), "", 4);
              return;
            }
            callback(null, addresses[0].address, 4);
          }, () => callback(new Error("Editorial document lookup failed."), "", 4));
        },
      }, resolve);
      req.on("error", () => reject(new Error("Editorial document connection failed.")));
      req.end();
    });
    const status = response.statusCode ?? 0;
    if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
      response.destroy();
      url = editorialDocumentUrl(new URL(response.headers.location, target).href, [host]);
      continue;
    }
    if (status !== 200 || response.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== contentType ||
        (response.headers["content-encoding"] ?? "identity") !== "identity" ||
        Number(response.headers["content-length"] ?? 0) > maxBytes) {
      response.destroy();
      throw new Error("Editorial document response refused.");
    }
    let size = 0;
    const parts: Buffer[] = [];
    for await (const part of response) {
      size += part.length;
      if (size > maxBytes) {
        response.destroy();
        throw new Error("Editorial document exceeded its byte limit.");
      }
      parts.push(part);
    }
    return { url: target, body: Buffer.concat(parts, size) };
  }
  throw new Error("Editorial document redirect refused.");
}
