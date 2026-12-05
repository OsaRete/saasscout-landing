import { normalizePublicExcerpt } from "../intelligence/discovery-response-normalization.ts";
import type { EditorialSource } from "../weekly-editorial/contract.ts";
import { normalizeScanEvidenceContent, scanEvidenceContentKey, SCAN_DOCUMENT_INGESTION_POLICY_V1 } from "./evidence-ingestion.ts";

function prepare(source: EditorialSource) {
  let length = 0;
  const words = Array.from(source.excerpt.matchAll(/[\p{L}\p{N}\p{M}]+/gu), (match) => {
    const key = normalizePublicExcerpt(match[0]);
    const offset = length;
    length += key.length + 1;
    return { key, offset, start: match.index, end: match.index + match[0].length };
  });
  return { source, words, length: Math.max(0, length - 1), normalized: normalizePublicExcerpt(source.excerpt) };
}

type PreparedSource = ReturnType<typeof prepare>;
type Passage = { start: number; end: number };

function sharedPassage(previous: PreparedSource, current: PreparedSource): Passage | undefined {
  if (current.normalized && previous.normalized === current.normalized) {
    return { start: 0, end: current.source.excerpt.length };
  }

  // Public evidence already uses 60 characters for containment. For partial
  // overlap require a majority of the shorter excerpt as well, so shared
  // topic phrases and brief boilerplate alone do not establish a copy.
  const minimum = Math.max(60, Math.floor(Math.min(previous.length, current.length) / 2) + 1);
  const matchingWords = new Uint16Array(previous.words.length + 1);
  let longest = minimum - 1;
  let passage: Passage | undefined;
  for (const [index, word] of current.words.entries()) {
    for (let j = previous.words.length; j > 0; j--) {
      matchingWords[j] = word.key && word.key === previous.words[j - 1].key ? matchingWords[j - 1] + 1 : 0;
      if (matchingWords[j] === 0) continue;
      const first = current.words[index - matchingWords[j] + 1];
      const characters = word.offset + word.key.length - first.offset;
      if (characters > longest) {
        longest = characters;
        passage = { start: first.start, end: word.end };
      }
    }
  }
  if (passage) {
    // Keep the start of a distinct following sentence when the overlap
    // happened to include common opening words such as "The".
    const matched = current.source.excerpt.slice(passage.start, passage.end);
    const sentenceEnd = Array.from(matched.matchAll(/[.!?](?=\s)/g)).at(-1)?.index;
    if (sentenceEnd !== undefined && normalizePublicExcerpt(matched.slice(0, sentenceEnd + 1)).length >= minimum) {
      passage.end = passage.start + sentenceEnd + 1;
    }
  }
  return passage;
}

function withoutRepeatedPassages(source: PreparedSource, seen: PreparedSource[]) {
  const passages = seen.flatMap((previous) => sharedPassage(previous, source) ?? []);
  if (!passages.length) return source.source.excerpt;

  let end = 0;
  const remaining: string[] = [];
  for (const passage of passages.sort((a, b) => a.start - b.start)) {
    if (passage.start >= end) remaining.push(source.source.excerpt.slice(end, passage.start));
    end = Math.max(end, passage.end);
  }
  remaining.push(source.source.excerpt.slice(end));
  // Keep original wording outside the shared spans, including any qualification
  // added by a copy. The complete excerpt is retained separately for review.
  return remaining.some((part) => /[\p{L}\p{N}]/u.test(part))
    ? remaining.join("[…]").trim()
    : "";
}

export function groupWeeklyScanEvidence(sources: readonly EditorialSource[]) {
  const groups: PreparedSource[][] = [];
  for (const source of sources) {
    const { normalizedContent } = normalizeScanEvidenceContent(source.excerpt);
    if (normalizedContent.length < SCAN_DOCUMENT_INGESTION_POLICY_V1.minimumUsefulCharacters) continue;

    const current = prepare(source);
    // Use provider provenance and verbatim overlap. Hostname differences alone
    // cannot establish independence. Merge groups connected by a shared source.
    const matches = groups.filter((group) => group.some((previous) =>
      previous.source.origin === source.origin ||
      previous.source.url === source.url ||
      (source.document && source.document.id === previous.source.document?.id) ||
      (source.fingerprint && previous.source.fingerprint === source.fingerprint) ||
      sharedPassage(previous, current)
    ));
    const [first, ...others] = matches;
    if (!first) {
      groups.push([current]);
      continue;
    }
    first.push(...others.flat(), current);
    for (const group of others) groups.splice(groups.indexOf(group), 1);
  }

  const snippets = groups.map((group) => ({
    title: group.length === 1 ? group[0].source.origin : "Weekly source excerpts",
    content: group.map((source, index) => withoutRepeatedPassages(source, group.slice(0, index))).filter(Boolean).join("\n\n"),
    sources: group.map(({ source: { id, title, url, excerpt, publishedAt, collectedAt, document } }) =>
      ({ id, title, url, excerpt, publishedAt, collectedAt, ...(document ? { document } : {}) })),
  }));
  // An entire report can also match several shorter excerpts joined together.
  // Merge their attributions before ingestion can drop an identical item.
  const byContent = new Map<string, (typeof snippets)[number]>();
  for (const snippet of snippets) {
    const { normalizedContent } = normalizeScanEvidenceContent(snippet.content, SCAN_DOCUMENT_INGESTION_POLICY_V1.maxExternalSnippetCharacters);
    const key = scanEvidenceContentKey(normalizedContent);
    const existing = byContent.get(key);
    if (existing) {
      existing.title = "Weekly source excerpts";
      existing.sources.push(...snippet.sources);
    } else {
      byContent.set(key, snippet);
    }
  }
  return [...byContent.values()];
}
