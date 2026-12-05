export function isEmptySerpApiSearch(body: {
  search_metadata?: { status?: string };
  search_information?: { organic_results_state?: string };
  organic_results?: unknown;
}): boolean {
  return body.search_metadata?.status === "Success" &&
    body.search_information?.organic_results_state === "Fully empty" &&
    (body.organic_results === undefined || (Array.isArray(body.organic_results) && body.organic_results.length === 0));
}
