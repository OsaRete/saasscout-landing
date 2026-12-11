import "server-only";

import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { parse, type DefaultTreeAdapterTypes as Html } from "parse5";

export type DocumentBlock = { text: string; location: string };
const ignored = new Set(["script", "style", "template", "noscript", "nav", "footer", "form", "iframe", "svg"]);

function elements(root: Html.Node) {
  const output: Html.Element[] = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    if ("tagName" in node) {
      if (ignored.has(node.tagName) || node.attrs.some(({ name }) => name === "hidden")) continue;
      output.push(node);
    }
    if ("childNodes" in node) for (let index = node.childNodes.length - 1; index >= 0; index--) {
      stack.push(node.childNodes[index]);
    }
  }
  return output;
}

function elementText(element: Html.Element) {
  const stack: Html.Node[] = [element];
  const parts: string[] = [];
  while (stack.length) {
    const node = stack.pop()!;
    if ("tagName" in node && (ignored.has(node.tagName) || node.attrs.some(({ name }) => name === "hidden"))) continue;
    if ("value" in node) parts.push(node.value);
    if ("childNodes" in node) for (let index = node.childNodes.length - 1; index >= 0; index--) {
      stack.push(node.childNodes[index]);
    }
  }
  return parts.join("").replace(/\s+/g, " ").trim();
}

const attribute = (element: Html.Element, name: string) =>
  element.attrs.find((item) => item.name === name)?.value;

const publicationTimestamp = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/;
const monthNames = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

function calendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value) ? value : null;
}

function normalizedTimestamp(value: string) {
  const day = publicationTimestamp.exec(value)?.[1];
  const ms = Date.parse(value);
  if (!day || !calendarDate(day) || !Number.isFinite(ms) || /[+-]14:(?!00)/.test(value)) {
    throw new Error("Editorial report publication metadata unavailable.");
  }
  return new Date(ms).toISOString();
}

function samePage(reference: unknown, page: URL) {
  if (typeof reference !== "string" || !reference.trim()) return false;
  try { return new URL(reference, page).href === page.href; } catch { return false; }
}

function structuredPublicationDates(head: Html.Element, page: URL) {
  const nodes = elements(head);
  const canonical = nodes.filter((node) => node.tagName === "link" && attribute(node, "rel") === "canonical");
  if (canonical.length !== 1 || !samePage(attribute(canonical[0], "href"), page)) return null;

  const openGraphUrls = nodes.filter((node) => node.tagName === "meta" && attribute(node, "property") === "og:url");
  if (openGraphUrls.some((node) => !samePage(attribute(node, "content"), page))) return null;

  const dates: string[] = nodes.filter((node) =>
    node.tagName === "meta" && attribute(node, "property") === "article:published_time")
    .map((node) => attribute(node, "content") ?? "");

  // Read bounded, same-page schema.org records as data. Do not follow graph references.
  for (const script of head.childNodes.slice(0, 256)) {
    if (!("tagName" in script) || script.tagName !== "script" ||
        attribute(script, "type") !== "application/ld+json") continue;
    const text = script.childNodes.map((node) => "value" in node ? node.value : "").join("");
    if (text.length > 64_000) continue;
    let data;
    try { data = JSON.parse(text); } catch { continue; }
    if (!["https://schema.org", "https://schema.org/", "http://schema.org"].includes(data?.["@context"])) continue;
    const records = Array.isArray(data["@graph"]) ? data["@graph"].slice(0, 128) : [data];
    for (const item of records) {
      if (!item || !["Article", "NewsArticle", "Report", "WebPage"].includes(item["@type"]) ||
          !Object.hasOwn(item, "datePublished")) continue;
      const entity = item.mainEntityOfPage;
      const explicit = [item.url, typeof entity === "string" ? entity : entity?.["@id"]]
        .filter((reference) => reference !== undefined);
      const references = explicit.length ? explicit : [item["@id"]];
      if (references.every((reference) => samePage(reference, page))) {
        dates.push(typeof item.datePublished === "string" ? item.datePublished : "");
      }
    }
  }
  return dates;
}

function dateText(value: string) {
  const fixedDate = calendarDate(value);
  if (fixedDate) return fixedDate;
  const named = /^([A-Za-z]+) (\d{1,2}), (\d{4})$/.exec(value);
  if (!named) return null;
  const month = monthNames.findIndex((name) => name === named[1] || name.slice(0, 3) === named[1]) + 1;
  return calendarDate(`${named[3]}-${String(month).padStart(2, "0")}-${named[2].padStart(2, "0")}`);
}

function labeledPublicationDate(nodes: Html.Element[]) {
  let label: string | undefined;
  for (const node of nodes) {
    if (!["span", "p", "dd"].includes(node.tagName) ||
        !node.childNodes.some((child) => "value" in child && /^\s*Published: /.test(child.value))) continue;
    if (label !== undefined) return null;
    label = elementText(node);
  }
  if (!label) return null;
  const values = /^Published: ([^.]+?)(?:\. Publicly Released: ([^.]+?))?\.?$/.exec(label);
  const date = values && dateText(values[1]);
  return date && (!values?.[2] || dateText(values[2]) === date) ? date : null;
}

export function editorialPdfConfirmsDate(cover: string, publishedAt: string) {
  const dates = new Set([...cover.replace(/\s+/g, " ").matchAll(/\b([A-Za-z]+ \d{1,2}, \d{4})\b/g)]
    .map((match) => dateText(match[1].replace(/^[A-Za-z]+/, (word) => word[0].toUpperCase() + word.slice(1).toLowerCase())))
    .filter(Boolean));
  return dates.size === 1 && dates.has(publishedAt);
}

export function readEditorialLandingPage(body: Buffer, pageUrl?: URL, usePdf = false) {
  const root = parse(new TextDecoder("utf-8", { fatal: true }).decode(body), { scriptingEnabled: false });
  const allNodes = elements(root);
  const head = allNodes.find((node) => node.tagName === "head");
  const structured = head && pageUrl ? structuredPublicationDates(head, pageUrl) : null;
  const primary = allNodes.find((node) => node.tagName === "main");
  const pageHeadings = allNodes.filter((node) => node.tagName === "h1");
  const heading = pageHeadings.length === 1 ? pageHeadings[0] : undefined;
  const alternatives: Html.Element[] = [];
  if (!primary && structured?.length && heading) {
    for (let ancestor = heading.parentNode; ancestor && "parentNode" in ancestor; ancestor = ancestor.parentNode) {
      if ("tagName" in ancestor && (ancestor.tagName === "article" ||
          ["main", "document"].includes(attribute(ancestor, "role") ?? ""))) alternatives.push(ancestor);
    }
  }
  const main = primary ?? (alternatives.length === 1 ? alternatives[0] : undefined);
  const nodes = main ? elements(main) : [];
  if (!main && (!usePdf || !structured)) throw new Error("Editorial report has no main content.");

  const title = nodes.find((node) => node.tagName === "h1") ?? (usePdf && structured ? heading : undefined);
  const scopedDates = nodes.filter((node) => node.tagName === "time" &&
      !/\b(?:updated|modified|last-modified)\b/i.test(attribute(node, "class") ?? "") &&
      attribute(node, "itemprop") !== "dateModified")
    .map((node) => attribute(node, "datetime"))
    .filter((value): value is string => !!value && publicationTimestamp.test(value));
  const dates = new Set([...(structured ?? []), ...scopedDates].map(normalizedTimestamp));
  const publishedAt = dates.size === 1 ? [...dates][0] : dates.size === 0 && usePdf && structured
    ? labeledPublicationDate(allNodes) : null;
  const titleText = title && elementText(title).slice(0, 140);
  if (!titleText || !publishedAt) throw new Error("Editorial report publication metadata unavailable.");
  return {
    title: titleText,
    publishedAt,
    links: (main ? nodes : allNodes).filter((node) => node.tagName === "a").flatMap((node) => attribute(node, "href") ?? []),
    blocks: nodes.filter((node) => node.tagName === "p").slice(0, 100)
      .map((node, index) => ({ text: elementText(node).slice(0, 6000), location: `Main content, paragraph ${index + 1}` })),
  };
}

const extractPdf = `
  const { parentPort, workerData } = require("node:worker_threads");
  const quiet = () => {};
  console.log = quiet;
  console.warn = quiet;
  console.error = quiet;
  (async () => {
    const { getDocument } = await import(workerData.moduleUrl);
    const task = getDocument({
      data: workerData.bytes, stopAtErrors: true, isEvalSupported: false,
      useSystemFonts: false, useWorkerFetch: false, useWasm: false, enableXfa: false,
    });
    try {
      const doc = await task.promise;
      let remaining = 80_000;
      const blocks = [];
      for (let page = 1; page <= Math.min(doc.numPages, 8) && remaining > 0; page++) {
        const textPage = await doc.getPage(page);
        const reader = textPage.streamTextContent().getReader();
        let text = "";
        try {
          while (remaining > 0) {
            const { value, done } = await reader.read();
            if (done) break;
            for (const item of value.items) {
              if (typeof item.str !== "string" || remaining <= 0) continue;
              const part = (item.str + (item.hasEOL ? "\\n" : " ")).slice(0, remaining);
              text += part;
              remaining -= part.length;
            }
          }
        } finally { if (remaining <= 0) await reader.cancel(); }
        blocks.push({ text, location: "PDF page " + page });
        textPage.cleanup();
      }
      parentPort.postMessage(blocks);
    } finally { await task.destroy(); }
  })().catch(() => parentPort.postMessage(null));
`;

export async function readEditorialPdf(body: Buffer): Promise<DocumentBlock[]> {
  if (body.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("Editorial PDF signature invalid.");
  const require = createRequire(process.cwd() + "/package.json");
  const moduleUrl = pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href;
  const bytes = Uint8Array.from(body);
  return new Promise((resolve, reject) => {
    const worker = new Worker(extractPdf, {
      eval: true, env: {}, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 96 },
      workerData: { moduleUrl, bytes }, transferList: [bytes.buffer],
    });
    const done = (blocks: DocumentBlock[] | null) => {
      clearTimeout(timer);
      void worker.terminate().catch(() => {});
      if (blocks?.length) resolve(blocks);
      else reject(new Error("Editorial PDF extraction failed or timed out."));
    };
    const timer = setTimeout(() => done(null), 7_000);
    worker.once("message", done);
    worker.once("error", () => done(null));
    worker.once("exit", () => done(null));
  });
}
