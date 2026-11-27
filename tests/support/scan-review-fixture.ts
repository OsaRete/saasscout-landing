export const SCAN_REVIEW_FIRST_PASSAGE =
  "The warehouse team misses its dispatch deadline when carrier reconciliation is performed manually.";
export const SCAN_REVIEW_SECOND_PASSAGE =
  "A separate shift log records duplicate carrier entries during manual reconciliation.";
export const SCAN_REVIEW_OUTSIDE_LIMIT = "This synthetic marker must remain outside the prompt and review record.";

const prefix = "Routine log with no finding. ".repeat(53);
export const SCAN_REVIEW_LONG_UPLOAD = [
  prefix + SCAN_REVIEW_FIRST_PASSAGE,
  SCAN_REVIEW_SECOND_PASSAGE,
  " Routine continuation without a finding.".repeat(160),
  SCAN_REVIEW_OUTSIDE_LIMIT,
].join("\n");
