import type { DiscoveryCitation } from "../intelligence/discovery-response-normalization.ts";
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

export type ScanResearch = {
  version: "scan-research@1";
  executionId: string;
  technical: ScanWorkflowTechnicalContext;
  evidence: readonly (ScanReviewEvidence & { discoveryCitations?: readonly DiscoveryCitation[] })[];
  problemClaims: AnalyzeEvidenceGrounding;
  solution: ScanWorkflowResult["solutionIntelligence"];
  reliability: ScanCalibratedScore["reliabilityClassification"];
  supportScore: number;
  discovery?: { problemId: string; discoveryId: string };
};
