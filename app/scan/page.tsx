"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../supabase";
import {
  SCAN_MANUAL_FILE_FIELD,
  classifyScanManualFile,
  hasUsefulManualEvidence,
  normalizeScanManualIntent,
} from "@/lib/scan/manual-contract";

const MAX_FILE_SIZE_MB = 5;
const MIN_USEFUL_EVIDENCE_CHARACTERS = 20;
const SUPPORTED_EVIDENCE_EXTENSIONS = [".txt", ".pdf", ".docx"];
const SAFE_SCAN_FAILURE_MESSAGE = "Your scan could not be completed. Please try again.";
const SOLUTION_GROUNDING_FAILURE_MESSAGE = "The generated opportunities could not be verified against your evidence. Please retry the scan.";
class ScanSubmissionError extends Error {}

type LoadingStep =
  | "idle"
  | "checking"
  | "extracting"
  | "collectingSources"
  | "analyzingEvidence"
  | "saving"
  | "generating"
  | "completed";




type UserProfile = {
  id: string;
  user_id: string;
  plan: string;
  scan_limit: number;
  scans_used: number;
  external_sources_limit: number;
  weekly_intelligence_enabled: boolean;
  pdf_export_enabled: boolean;
};

type UserCapabilities = {
  role: "internal_tester" | null;
  isInternalTester: boolean;
  unlimitedScans: boolean;
  isOwnerAdministrator?: boolean;
  scansThisMonth?: number;
};

type LinkedScanContext = {
  id: string;
  key: string;
  title: string;
  externalSourceCount: number;
  editionId?: string;
  synthetic?: boolean;
  discovery?: { audience?: string; problem?: string; solutionHypotheses?: string };
  weekly?: { segment: string; problem: string; researchObjective: string };
};

type ScanFieldEdit = { contextKey: string | null; value: string };

function formatFileSize(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileType(fileName: string) {
  const extension = fileName.split(".").pop()?.toUpperCase();
  return extension || "FILE";
}

function ScanPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const discoveryProblemId = searchParams.get("discoveryProblemId");
  const weeklyOpportunity = searchParams.get("weeklyOpportunity");
  const hasDiscoveryLink = searchParams.has("discoveryProblemId");
  const hasWeeklyLink = searchParams.has("weeklyOpportunity");
  const linkedContextId = hasWeeklyLink ? weeklyOpportunity : discoveryProblemId;
  const invalidContextLink = (hasDiscoveryLink && hasWeeklyLink) ||
    searchParams.getAll("discoveryProblemId").length > 1 || searchParams.getAll("weeklyOpportunity").length > 1;
  const contextKey = linkedContextId && !invalidContextLink
    ? `${hasWeeklyLink ? "weeklyOpportunity" : "discoveryProblemId"}:${linkedContextId}`
    : null;
  const contextType = hasWeeklyLink ? "Weekly opportunity" : "Discovery result";
  const hasContextLink = hasWeeklyLink || hasDiscoveryLink;
  const legacyLink = !hasContextLink &&
    ["evidence", "problemId", "problemTitle", "discoveryId"].some((name) => searchParams.has(name));
  const [linkedContext, setLinkedContext] = useState<LinkedScanContext | null>(null);
  const [unavailableContextKey, setUnavailableContextKey] = useState<string | null>(null);
  const [processingScanId, setProcessingScanId] = useState<string | null>(null);
  const researchContext = linkedContext?.key === contextKey ? linkedContext : null;

  const [loadingAuth, setLoadingAuth] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [capabilities, setCapabilities] = useState<UserCapabilities | null>(null);

  const [marketEdit, setMarketEdit] = useState<ScanFieldEdit>();
  const [audienceEdit, setAudienceEdit] = useState<ScanFieldEdit>();
  const [regionEdit, setRegionEdit] = useState<ScanFieldEdit>();
  const weeklyContext = researchContext?.weekly;
  const discoveryContext = researchContext?.discovery;
  const market = marketEdit?.contextKey === contextKey
    ? marketEdit.value
    : researchContext?.title.trim().slice(0, 120) ?? "";
  const audience = audienceEdit?.contextKey === contextKey
    ? audienceEdit.value
    : weeklyContext?.segment ?? discoveryContext?.audience ?? "";
  const region = regionEdit?.contextKey === contextKey ? regionEdit.value : "";
  const [evidence, setEvidence] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState<LoadingStep>("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function checkUser() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login");
        return;
      }

      setUserId(user.id);
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.access_token) {
        try {
          const capabilityResponse = await fetch("/api/user/capabilities", {
            headers: { Authorization: `Bearer ${session.access_token}` },
          });
          if (capabilityResponse.ok) {
            const capabilityBody = await capabilityResponse.json();
            setCapabilities(capabilityBody.capabilities ?? null);
          }
        } catch {
          // Capability labels are descriptive only. The database remains authoritative,
          // and a failed display lookup must leave the ordinary quota experience usable.
          setCapabilities(null);
        }
      }
      const { data: profileData, error: profileError } = await supabase
  .from("user_profiles")
  .select("*")
  .eq("user_id", user.id)
  .maybeSingle();

if (profileError) {
  console.error("Profile error:", profileError);
}

if (profileData) {
  setUserProfile(profileData);
}
      setLoadingAuth(false);
    }

    checkUser();
  }, [router]);

  useEffect(() => {
    if (!userId || !linkedContextId || !contextKey) return;
    const controller = new AbortController();
    const reference = linkedContextId;

    async function loadContext() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (controller.signal.aborted) return;
        if (!session) throw new Error("Research context unavailable");
        const response = await fetch(`/api/scan/workflow?${new URLSearchParams({ [hasWeeklyLink ? "weeklyOpportunity" : "discoveryProblemId"]: reference })}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Research context unavailable");
        const body = await response.json();
        if (!controller.signal.aborted) {
          setLinkedContext({ ...body, id: reference, key: contextKey });
          setUnavailableContextKey(null);
        }
      } catch {
        if (!controller.signal.aborted) {
          setLinkedContext(null);
          setUnavailableContextKey(contextKey);
        }
      }
    }
    void loadContext();
    return () => controller.abort();
  }, [contextKey, hasWeeklyLink, linkedContextId, userId]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];

    setMessage("");

    if (!file) {
      setEvidenceFile(null);
      return;
    }

    const classification = classifyScanManualFile(file);

    if (classification === "scan_manual_file_empty") {
      setEvidenceFile(null);
      setMessage("The selected evidence file is empty. Upload a non-empty TXT, PDF, or DOCX file.");
      return;
    }

    if (classification === "scan_manual_file_unsupported") {
      setEvidenceFile(null);
      setMessage("Only .txt, .pdf, and .docx files are supported.");
      return;
    }

    if (classification === "scan_manual_file_too_large") {
      setEvidenceFile(null);
      setMessage(`File is too large. Maximum size is ${MAX_FILE_SIZE_MB}MB.`);
      return;
    }

    setEvidenceFile(file);
  }

  function removeSelectedFile() {
    setEvidenceFile(null);
    setMessage("");
  }

  function getButtonText() {
    if (!loading) return "Find Opportunities";

    if (loadingStep === "checking") return "Checking scan limit...";
    if (loadingStep === "extracting") return "Extracting document...";
    if (loadingStep === "collectingSources") return "Collecting external sources...";
    if (loadingStep === "analyzingEvidence") return "Analyzing evidence...";
    if (loadingStep === "saving") return "Saving scan...";
    if (loadingStep === "generating") return "Generating opportunities...";

    return "Analyzing...";
  }

  async function runServerScanWorkflow({
    accessToken,
    cleanMarket,
    cleanAudience,
    cleanRegion,
  }: {
    accessToken: string;
    cleanMarket: string;
    cleanAudience: string;
    cleanRegion: string;
  }) {
    const intent = normalizeScanManualIntent({
      market: cleanMarket,
      audience: cleanAudience,
      region: cleanRegion,
    });

    const formData = new FormData();
    formData.append("intent", JSON.stringify(intent));
    if (researchContext) formData.append(hasWeeklyLink ? "weeklyOpportunity" : "discoveryProblemId", researchContext.id);

    if (evidence.trim()) {
      formData.append("pastedEvidence", evidence.trim());
    }

    if (evidenceFile) {
      formData.append(SCAN_MANUAL_FILE_FIELD, evidenceFile);
    }

    const response = await fetch("/api/scan/workflow", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    });

    const result = await response.json().catch(() => null);

    if (response.status === 202 && result?.error?.code === "scan_already_processing" && typeof result.scanId === "string") {
      return { state: "processing" as const, scanId: result.scanId };
    }
    if (!response.ok || result?.success !== true || typeof result.scanId !== "string") {
      const safeCode = typeof result?.error?.code === "string" ? result.error.code : "scan_workflow_failed";
      const safeStage = typeof result?.error?.stage === "string" ? result.error.stage : "unknown";
      console.warn("Scan workflow failed", { code: safeCode, stage: safeStage, status: response.status });
      throw new ScanSubmissionError(safeCode === "scan_workflow_solution_grounding_failed" ? SOLUTION_GROUNDING_FAILURE_MESSAGE : (typeof result?.error?.message === "string" ? result.error.message : SAFE_SCAN_FAILURE_MESSAGE));
    }

    return { state: "completed" as const, scanId: result.scanId as string };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!userId || researchContext?.synthetic || (hasContextLink && !researchContext)) return;

    if (!researchContext?.externalSourceCount && !hasUsefulManualEvidence({ pastedEvidence: evidence, file: evidenceFile })) {
      setMessage("Evidence is required. Paste at least 20 useful characters or upload a supported TXT, PDF, or DOCX file before running a Scan.");
      return;
    }

    setLoading(true);
    setLoadingStep("checking");
    setProcessingScanId(null);
    setMessage("");

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        setMessage("Your session expired. Please log in again.");
        setLoading(false);
        setLoadingStep("idle");
        return;
      }

      const accessToken = session.access_token;
      const cleanMarket = market.trim();
      const cleanAudience = audience.trim();
      const cleanRegion = region.trim();

      setLoadingStep("generating");
      const result = await runServerScanWorkflow({ accessToken, cleanMarket, cleanAudience, cleanRegion });
      if (result.state === "processing") {
        setProcessingScanId(result.scanId);
        setLoading(false);
        setLoadingStep("idle");
        return;
      }
      setLoadingStep("completed");
      router.push(`/results?scanId=${result.scanId}`);
    } catch (error) {
      console.error("Scan submission failed", { code: "scan_submission_failed" });
      setMessage(error instanceof ScanSubmissionError ? error.message : SAFE_SCAN_FAILURE_MESSAGE);
      setLoading(false);
      setLoadingStep("idle");
    }

  }
  if (loadingAuth) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#050816] text-white">
        <p className="text-gray-400">Loading SaaSScout...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#050816] text-white">
      <div className="mx-auto max-w-5xl px-6 py-10">
        <div className="flex items-center justify-between">
          <Link href="/dashboard">
            <Image
              src="/brand/logo-main.png"
              alt="SaaSScout"
              width={170}
              height={48}
              className="h-10 w-auto"
            />
          </Link>

          <Link
            href="/dashboard"
            className="rounded-xl border border-white/10 px-4 py-2 text-sm text-gray-300 hover:bg-white/5 hover:text-white"
          >
            Back to Dashboard
          </Link>
        </div>

        <section className="mt-16 rounded-[2rem] border border-white/10 bg-[#0B1020] p-8 shadow-2xl md:p-12">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-sm uppercase tracking-widest text-violet-400">
                New Market Scan
              </p>

              <h1 className="mt-4 text-4xl font-bold tracking-tight md:text-5xl">
                What market do you want to analyze?
              </h1>

              <p className="mt-5 max-w-2xl text-lg text-gray-400">
                Provide real evidence by pasting conversations, reviews, tickets, or uploading a supported file.
                Market, audience, and region help frame the analysis, but the grounded Scan workflow requires independent evidence before it can run.
              </p>
            </div>

            {capabilities?.unlimitedScans ? (
              <div className="inline-flex shrink-0 items-center rounded-full border border-violet-500/30 bg-violet-500/10 px-4 py-2 text-xs font-semibold uppercase tracking-widest text-violet-200">
                {capabilities.isOwnerAdministrator ? "Owner administrator" : "Internal tester"} · Unlimited scans
              </div>
            ) : (
              <div className="w-fit rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold uppercase tracking-widest text-gray-300">
                {userProfile
  ? `${userProfile.plan.toUpperCase()} · ${
      userProfile.plan === "free" ? Math.max(0, Math.min(3, userProfile.scan_limit) - (capabilities?.scansThisMonth ?? 0)) : Math.max(0, Math.min(userProfile.scan_limit - userProfile.scans_used, 3 - (capabilities?.scansThisMonth ?? 0)))
    } scans left this UTC month`
  : "Loading plan..."}
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="mt-10 grid gap-6">
            {researchContext && (
              <div className="rounded-xl border border-violet-500/30 p-4 text-sm text-violet-200">
                <p className="font-semibold">Deep Scan for {researchContext.title}</p>
                {weeklyContext && (
                  <div className="my-2 space-y-1">
                    <p>Weekly Intelligence filled in Market / Niche and Target audience. You can edit both fields. Scan has not run.</p>
                    <p><span className="font-medium">Editorial problem hypothesis</span> — {weeklyContext.problem}</p>
                    <p><span className="font-medium">Suggested research objective</span> — {weeklyContext.researchObjective}</p>
                  </div>
                )}
                {researchContext.synthetic ? (
                  <p className="mt-1">Synthetic local acceptance edition. Review these fictional excerpts in Weekly Intelligence.</p>
                ) : hasWeeklyLink && <p className="mt-1">Scan evidence comes from the published source excerpts.</p>}
                {discoveryContext && (
                  <div className="my-2 space-y-1">
                    <p>Review the imported fields before starting your Scan.</p>
                    {discoveryContext.problem && <p><span className="font-medium">Discovery interpretation</span> · {discoveryContext.problem}</p>}
                    {discoveryContext.solutionHypotheses && <p><span className="font-medium">Solution hypotheses</span> · {discoveryContext.solutionHypotheses}</p>}
                    <Link className="underline" href={`/discover?problemId=${encodeURIComponent(researchContext.id)}`}>Review original Discovery sources</Link>
                  </div>
                )}
                {researchContext.editionId && (
                  <Link className="underline" href={`/weekly?editionId=${researchContext.editionId}#weekly-evidence`}>Review Weekly source excerpts</Link>
                )}
                {researchContext.synthetic ? <p>Scan execution is disabled for this synthetic edition.</p> : <p>{researchContext.externalSourceCount
                  ? hasWeeklyLink
                    ? `This Scan can use ${researchContext.externalSourceCount} groups of original Weekly excerpts. A group may have several source links. Independence across groups may be uncertain.`
                    : `This Scan can use excerpts from ${researchContext.externalSourceCount} source groups. Add your own research if available.`
                  : hasWeeklyLink
                    ? "No Weekly excerpts meet Scan’s evidence requirements. Add original research to run the Scan."
                    : "Source provenance is unavailable for this result. Add original research to run the Scan."}</p>}
              </div>
            )}
            {hasContextLink && !researchContext && (
              <p role="status" className="text-sm text-gray-300">
                {!contextKey || unavailableContextKey === contextKey
                  ? <>This {contextType} is unavailable. <Link className="underline" href="/scan">Start a new Scan</Link></>
                  : `Loading ${contextType} context…`}
              </p>
            )}
            {legacyLink && (
              <p className="text-sm text-gray-300">This older link can open the Scan form. Add original evidence to begin.</p>
            )}
            <div>
              <label htmlFor="scan-market" className="mb-2 block text-sm text-gray-300">
                Market / Niche
              </label>

              <input
                id="scan-market"
                type="text"
                maxLength={120}
                placeholder="Context: Freelance designers, fitness coaches, book authors..."
                value={market}
                onChange={(e) => setMarketEdit({ contextKey, value: e.target.value })}
                className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4 text-white outline-none transition placeholder:text-gray-600 focus:border-violet-500"
              />
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <label htmlFor="scan-audience" className="mb-2 block text-sm text-gray-300">
                  Target audience
                </label>

                <input
                  id="scan-audience"
                  type="text"
                  maxLength={120}
                  placeholder="Solo founders, agencies, coaches..."
                  value={audience}
                  onChange={(e) => setAudienceEdit({ contextKey, value: e.target.value })}
                  className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4 text-white outline-none transition placeholder:text-gray-600 focus:border-violet-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm text-gray-300">
                  Region
                </label>

                <input
                  type="text"
                  maxLength={80}
                  placeholder="Global, US, Brazil, LatAm..."
                  value={region}
                  onChange={(e) => setRegionEdit({ contextKey, value: e.target.value })}
                  className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4 text-white outline-none transition placeholder:text-gray-600 focus:border-violet-500"
                />
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
              <p className="text-sm font-semibold text-white">
                Paste research evidence
              </p>

              <p className="mt-2 text-sm text-gray-500">
                Paste real conversations, reviews, support tickets, interview
                notes, market reports, or podcast transcripts. Minimum useful length: 20 characters.
              </p>

              <textarea
                maxLength={6000}
                placeholder="Example: Paste Reddit posts, customer reviews, support tickets, interview notes, podcast transcripts, or market research here..."
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
                className="mt-4 min-h-[220px] w-full resize-y rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4 text-white outline-none transition placeholder:text-gray-600 focus:border-violet-500"
              />

              <div className="mt-2 flex justify-end text-xs text-gray-500">
                {evidence.length}/6000
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs uppercase tracking-widest text-gray-500">
              <div className="h-px flex-1 bg-white/10" />
              or
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.03] p-5">
              <p className="text-sm font-semibold text-white">
                Upload an evidence file
              </p>

              <p className="mt-2 text-sm text-gray-500">
                Upload a TXT, PDF, or DOCX file. Maximum size:{" "}
                {MAX_FILE_SIZE_MB}MB.
              </p>

              <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center">
                <label
                  htmlFor="evidence-file"
                  className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/20 transition hover:bg-violet-500"
                >
                  Choose File
                </label>

                <input
                  id="evidence-file"
                  type="file"
                  accept={SUPPORTED_EVIDENCE_EXTENSIONS.join(",")}
                  onChange={handleFileChange}
                  className="hidden"
                />

                <p className="text-sm text-gray-400">
                  {evidenceFile ? evidenceFile.name : "No file selected"}
                </p>
              </div>

              {evidenceFile && (
                <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl border border-violet-500/30 bg-violet-500/10 px-5 py-4">
                  <div>
                    <p className="text-sm font-semibold text-violet-100">
                      📄 {evidenceFile.name}
                    </p>

                    <p className="mt-1 text-xs text-violet-200/80">
                      {getFileType(evidenceFile.name)} ·{" "}
                      {formatFileSize(evidenceFile.size)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={removeSelectedFile}
                    className="rounded-lg border border-white/10 px-3 py-2 text-xs text-gray-300 transition hover:bg-white/10"
                  >
                    Remove
                  </button>
                </div>
              )}

              <div className="mt-5 grid gap-3 text-sm text-gray-500 sm:grid-cols-2">
                <p>✓ Reddit discussions</p>
                <p>✓ Customer interviews</p>
                <p>✓ Product reviews</p>
                <p>✓ Support tickets</p>
                <p>✓ Podcast transcripts</p>
                <p>✓ Market reports</p>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || researchContext?.synthetic || (hasContextLink && !researchContext) || (!researchContext?.externalSourceCount && !evidenceFile && evidence.trim().length < MIN_USEFUL_EVIDENCE_CHARACTERS)}
              className="mt-4 rounded-2xl bg-violet-600 px-6 py-4 font-semibold text-white shadow-lg shadow-violet-600/30 transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {getButtonText()}
            </button>

            {processingScanId && (
              <p role="status" className="rounded-xl border border-violet-500/30 px-4 py-3 text-sm text-violet-200">
                This Scan is already in progress. <Link className="underline" href={`/results?scanId=${processingScanId}`}>View Scan status</Link>
              </p>
            )}

            {message && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-center text-sm text-red-200">
                {message}
              </div>
            )}
          </form>
        </section>
      </div>
    </main>
  );
}

export default function ScanPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#050816] text-white">
          <p className="text-gray-400">Loading scan...</p>
        </main>
      }
    >
      <ScanPageContent />
    </Suspense>
  );
}
