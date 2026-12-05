import type { DiscoveryCitation } from "../intelligence/discovery-response-normalization.ts";
import type { EditorialSource } from "../weekly-editorial/contract.ts";
import type { AnalyzeEvidenceGrounding } from "./output-validation.ts";
import type { ScanCalibratedScore } from "./score-calibration.ts";
import type { ScanWorkflowResult, ScanWorkflowTechnicalContext } from "./workflow.ts";

export type ScanReviewEvidence = Readonly<{
  evidenceId: string;
  sourceKind: string;
  origin: string;
  title?: string;
  excerpt: string;
  excerptTruncated: boolean;
  ingestedAt: string;
}>;

type WeeklyScanSource = Pick<EditorialSource, "id" | "title" | "url" | "excerpt" | "publishedAt" | "collectedAt" | "document"> & {
  stance?: "supporting" | "contradicting" | "context";
};

export type ScanResearch = {
  version: "scan-research@1";
  executionId: string;
  technical: ScanWorkflowTechnicalContext;
  evidence: readonly (ScanReviewEvidence & { discoveryCitations?: readonly DiscoveryCitation[]; weeklySources?: readonly WeeklyScanSource[] })[];
  problemClaims: AnalyzeEvidenceGrounding;
  solution: ScanWorkflowResult["solutionIntelligence"];
  reliability: ScanCalibratedScore["reliabilityClassification"];
  supportScore: number;
  weeklyOpportunity?: string;
  discovery?: { problemId: string; discoveryId: string };
};
