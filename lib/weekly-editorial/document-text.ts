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

export function readEditorialLandingPage(body: Buffer) {
  const root = parse(new TextDecoder("utf-8", { fatal: true }).decode(body), { scriptingEnabled: false });
  const main = elements(root).find(({ tagName }) => tagName === "main");
  if (!main) throw new Error("Editorial report has no main content.");
  const nodes = elements(main);
  const title = nodes.find(({ tagName }) => tagName === "h1");
  const dates = new Set(nodes.filter(({ tagName }) => tagName === "time")
    .map(({ attrs }) => attrs.find(({ name }) => name === "datetime")?.value)
    .filter((value): value is string => !!value && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/.test(value)));
  const publishedAt = dates.size === 1 ? new Date([...dates][0]) : null;
  if (!title || !publishedAt || !Number.isFinite(publishedAt.getTime())) throw new Error("Editorial report publication metadata unavailable.");
  return {
    title: elementText(title).slice(0, 140),
    publishedAt: publishedAt.toISOString(),
    links: nodes.filter(({ tagName }) => tagName === "a").flatMap(({ attrs }) =>
      attrs.find(({ name }) => name === "href")?.value ?? []),
    blocks: nodes.filter(({ tagName }) => tagName === "p").slice(0, 100)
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
