export const sources = [
  { title: "Synthetic finance operations note", link: "https://example.com/accounting/exception-queue", snippet: "Our reconciliation team manually matches credits when the invoice identifiers differ." },
  { title: "Synthetic workflow forum discussion", link: "https://example.org/finance/credits", snippet: "We export exception records before close because our reconciliation workflow leaves mismatched credits for manual review." },
  { title: "Synthetic counterexample", link: "https://example.net/accounting/matching", snippet: "Our standard identifier mapping handles these credits without a separate manual review." },
];

export function reportFor(sources, mode) {
  const supporting = sources.filter(({ beat }) => beat === "invoice-reconciliation");
  const cite = ({ id, excerpt }) => ({ sourceId: id, excerpt });
  const report = {
    brief: sources.length ? [{ ...cite(sources[0]), interpretation: "Credit exceptions may deserve closer review during month-end close." }] : [],
    opportunities: supporting.length < 2 ? [] : [{
      key: "invoice-reconciliation",
      segment: "Finance teams closing invoices across multiple systems",
      problem: "Investigate when mismatched credit identifiers send invoices to manual review.",
      observations: supporting.map((source) => ({
        ...cite(source), stance: source.origin === "example.net" ? "contradicting" : "supporting",
      })),
      hypotheses: ["Test whether an exception queue makes credit matching less repetitive."],
      differentiation: "A review queue focused on unresolved credits could complement existing matching.",
      commercialAssumptions: ["The close owner would sponsor a trial if it reduces rework."],
      next: { method: "interview", action: "Ask finance operators to show a recent unresolved credit and trace their workaround.", falsifier: "routine matching already resolves the exceptions without extra work." },
    }],
  };
  if (mode === "fabricated") report.brief[0].sourceId = "made-up-source";
  return report;
}
