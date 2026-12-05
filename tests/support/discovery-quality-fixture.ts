export const reportingExcerpt = "Agency operators report manually copying monthly invoice data across two spreadsheets.";
export const secondExcerpt = "Our project coordinator spent two hours reconciling duplicate invoice lines before sending the report.";
export const contraryExcerpt = "Agencies that use a shared ledger say their monthly invoices require no spreadsheet reconciliation.";

export function discoveryCandidate(overrides: Record<string, unknown> = {}) {
  return {
    problem_title: "Spreadsheet reconciliation for agency reports",
    problem_summary: "Some agency operators report manually reconciling monthly invoices across two spreadsheets.",
    affected_niches: "Agencies that report from separate client spreadsheets",
    suggested_solutions: "A read-only exception report with a preview of duplicate invoice lines",
    alternatives: "A shared ledger worked for some agencies. Its fit for teams with separate client spreadsheets is unknown.",
    unknowns: "Frequency across agencies and willingness to pay are unknown.",
    businessHypothesis: "Per-client pricing could fit agencies that reconcile invoices monthly if a pilot saves measurable time.",
    nextStep: "Ask five agency coordinators to compare flagged exceptions against a completed monthly report and count false positives.",
    pain_score: 6, revenue_score: 2, urgency_score: 5, trend_score: 1, buying_signal_score: 1,
    frequency_score: 4, source_quality_score: 5, opportunity_score: 60,
    build_difficulty: "Medium", problem_cluster: "Invoice operations",
    citations: [{ evidenceId: "discovery-evidence-1", excerpt: reportingExcerpt, relationship: "supports" }],
    ...overrides,
  };
}
