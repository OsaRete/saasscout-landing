import type { SolutionCategory, SolutionIntelligenceResult } from "./solution-intelligence.ts";

export function categoryOpportunityTitle(category: SolutionCategory, market: string) {
  return `${category.replaceAll("_", " ")} for ${market}`;
}

export function categoryAssessmentForTitle(solution: SolutionIntelligenceResult | undefined, title: string) {
  return solution?.evaluatedCategories.find(({ category }) => title.startsWith(categoryOpportunityTitle(category, "")));
}
