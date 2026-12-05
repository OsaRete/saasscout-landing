export type PublicSourceRole = "problem" | "context" | "noise";

// This is routing metadata for snippets. It establishes neither provenance nor demand.
export function publicSourceRole(title: unknown, excerpt: unknown): PublicSourceRole {
  if (typeof excerpt !== "string" || excerpt.trim().length < 20) return "noise";
  const headline = typeof title === "string" ? title : "";
  const text = `${headline} ${excerpt}`;
  const observedText = excerpt.replace(/\b(?:without (?:a |separate )*|no (?:need for )?)(?:manual (?:review|work)|errors?|delays?|exceptions?)\b/gi, "");
  const friction = /\b(?:manually|manual work|manual review|wasting time|workarounds?|mismatch\w*|exceptions?|duplicat\w*|delay\w*|errors?|missed|unmatched|fail\w*|unable|cannot|could not|missing required approvals?|insufficient (?:supporting )?(?:documentation|records)|does not support|(?:can|doesn)['’]t|have to)\b/i.test(observedText);
  const observation = /\b(?:i|we|my|our)\b|\b(?:operators?|teams?|agencies|staff|respondents?) (?:report\w*|describ\w*|still|spend\w*|wasting|manually|face\w*|observ\w*)\b|\b(?:survey|study|audit|case report) (?:found|documented|reported|observed)\b/i.test(excerpt);
  const concrete = /\b(?:work orders?|inventory|stock counts?|appointments?|scheduling|invoices?|reconcil\w*|payments?|orders?|records?|exports?|imports?|reviews?|assign\w*|checklists?|access|certif\w*|spreadsheet\w*|google sheets|workflow|handoff\w*|tools?|software)\b/i.test(text);
  const promotion = /\b(?:book a demo|request an? .* consultation|contact sales|seamless\w*|all-in-one|buy now|save hours|get started|(?:we )?help (?:teams|customers|businesses) (?:automate|eliminate|streamline))\b/i.test(excerpt);
  const specificAccount = /\b(?:we|i|our team|respondents?) (?:found|spent|recorded|compared|had to|manually|still|could not|were unable)\b/i.test(observedText);
  const describesAlternative = /\b(?:supports?|allows?|handles?|automati\w+|compar\w*|match\w*|reconcil\w*|prevents?|documents?|provides?|offers?|using|existing|manag\w*|records?|workaround|workflow|implementation|guide)\b/i.test(excerpt);
  if (friction && observation && (!promotion || specificAccount)) return "problem";
  if (concrete && describesAlternative) return "context";
  return "noise";
}
