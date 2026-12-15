"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  DISCOVERY_PROMPT_VERSION,
  INSUFFICIENT_DISCOVERY_EVIDENCE,
  LEGACY_DISCOVERY_EVIDENCE_PLACEHOLDER,
  type DiscoveryResearch,
} from "../../lib/intelligence/discovery-response-normalization";
import { supabase } from "../supabase";
import { loadCommercialCapabilities, type CommercialCapabilities } from "@/lib/auth/commercial-entitlements";
import { Button, EmptyState, LoadingState, Notice } from "../../components/ui";

type UserProfile = {
  external_sources_limit: number;
};

type Discovery = {
  id: string;
  user_id: string;
  plan: string;
  sources_limit: number;
  total_sources_analyzed: number;
  summary: string | null;
  status: string;
  created_at: string;
};

type DiscoveredProblem = {
  id: string;
  discovery_id: string;
  user_id: string;
  problem_title: string;
  problem_summary: string | null;
  affected_niches: string | null;
  suggested_solutions: string | null;
  pain_score: number | null;
  revenue_score: number | null;
  urgency_score: number | null;
  trend_score?: number | null;
  buying_signal_score?: number | null;
  frequency_score?: number | null;
  opportunity_score?: number | null;
  source_quality_score?: number | null;
  problem_cluster?: string | null;
  build_difficulty: string | null;
  source_evidence: string | null;
  research_provenance?: DiscoveryResearch | null;
  created_at: string;
};

type FounderMatch = {
  id: string;
  user_id: string;
  problem_id: string;
  problem_title: string;
  founder_fit_score: number;
  experience_match: number;
  skill_match: number;
  budget_match: number;
  time_match: number;
  created_at: string;
};

const limitedCoverageMessage = "Live search coverage was limited for this run.";
const insufficientEvidenceMessage = "Insufficient evidence. Discovery found no source excerpts that support a specific opportunity.";

function displaySourceEvidence(value: string | null, sourceCount?: number) {
  const evidence = value?.trim();
  return sourceCount !== 0 && evidence !== LEGACY_DISCOVERY_EVIDENCE_PLACEHOLDER ? evidence : "";
}

function splitByPipe(value: string | null) {
  return String(value || "")
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatDate(date: string) {
  return new Date(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getOpportunityScore(problem: DiscoveredProblem) {
  const research = problem.research_provenance;
  if (research?.version !== DISCOVERY_PROMPT_VERSION ||
      research.citations.some((citation) => citation.relationship === "contradicts") ||
      new Set(research.citations.map((citation) => citation.sourceGroup)).size < 2) return null;
  return problem.opportunity_score ?? null;
}

function getFounderFitLabel(score: number) {
  if (score >= 85) return "Excellent fit";
  if (score >= 70) return "Good fit";
  if (score >= 50) return "Possible fit";
  if (score > 0) return "Weak fit";
  return "Not calculated";
}

export default function DiscoverPage() {
  const router = useRouter();
  const discoveryRequestId = useRef<string | null>(null);

  const [loadingAuth, setLoadingAuth] = useState(true);
  const [loadingData, setLoadingData] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [matchingProblemId, setMatchingProblemId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const [userId, setUserId] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<CommercialCapabilities | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [discoveries, setDiscoveries] = useState<Discovery[]>([]);
  const [problems, setProblems] = useState<DiscoveredProblem[]>([]);
  const [founderMatches, setFounderMatches] = useState<FounderMatch[]>([]);
  const [selectedDiscoveryId, setSelectedDiscoveryId] = useState<string | null>(
    null
  );

  const loadDiscoveryData = useCallback(async () => {
    //setLoadingData(true);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.push("/login");
      return;
    }

    setUserId(user.id);
    setLoadingAuth(false);

    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) {
      void loadCommercialCapabilities(session.access_token).then(setCapabilities);
    }

    const { data: profileData } = await supabase
      .from("user_profiles")
      .select("external_sources_limit")
      .eq("user_id", user.id)
      .maybeSingle();

    setUserProfile(profileData || null);

    const { data: discoveryData, error: discoveryError } = await supabase
      .from("opportunity_discoveries")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (discoveryError) {
      console.error(discoveryError);
      setMessage("Could not load discoveries.");
      setLoadingData(false);
      return;
    }

    const discoveryIds = (discoveryData || []).map((item) => item.id);

    let problemsData: DiscoveredProblem[] = [];

    if (discoveryIds.length > 0) {
      const { data, error } = await supabase
        .from("discovered_problems")
        .select("*")
        .eq("user_id", user.id)
        .in("discovery_id", discoveryIds);

      if (error) console.error(error);
      else problemsData = data || [];
    }

    const { data: founderMatchData } = await supabase
      .from("founder_problem_matches")
      .select("*")
      .eq("user_id", user.id);

    setDiscoveries(discoveryData || []);
    setProblems(problemsData);
    setFounderMatches(founderMatchData || []);
    const requestedProblem = new URLSearchParams(window.location.search).get("problemId");
    const requestedRun = problemsData.find((problem) => problem.id === requestedProblem)?.discovery_id;
    setSelectedDiscoveryId((current) => current || requestedRun || discoveryData?.[0]?.id || null);
    setLoadingData(false);
  }, [router]);

  // useEffect(() => {
  //   void loadDiscoveryData();
  // }, [loadDiscoveryData]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDiscoveryData();
    }, 0);
  
    return () => window.clearTimeout(timer);
  }, [loadDiscoveryData]);

  const selectedDiscovery = useMemo(() => {
    return discoveries.find((item) => item.id === selectedDiscoveryId) || null;
  }, [discoveries, selectedDiscoveryId]);

  const founderMatchesByProblem = useMemo(() => new Map(
    founderMatches.map((match) => [match.problem_id, match])
  ), [founderMatches]);

  const selectedProblems = useMemo(() => {
    if (selectedDiscovery?.status !== "completed") return [];

    return problems
      .filter((problem) => problem.discovery_id === selectedDiscovery.id)
      .sort((a, b) => {
        const founderA = founderMatchesByProblem.get(a.id)?.founder_fit_score || 0;
        const founderB = founderMatchesByProblem.get(b.id)?.founder_fit_score || 0;

        const scoreA = (getOpportunityScore(a) ?? 0) + founderA * 0.4;
        const scoreB = (getOpportunityScore(b) ?? 0) + founderB * 0.4;

        return scoreB - scoreA;
      });
  }, [problems, selectedDiscovery, founderMatchesByProblem]);

  const bestProblem = selectedProblems[0] || null;

  async function handleAnalyzeMarket() {
    if (!userId || analyzing) return;

    setAnalyzing(true);
    setMessage("");

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        setMessage("Your session expired. Please log in again.");
        return;
      }

      discoveryRequestId.current ??= crypto.randomUUID();
      const response = await fetch("/api/discover-opportunities", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": discoveryRequestId.current,
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({}),
      });

      const result = await response.json();
      if (!response.ok || result.outcome !== "completed") {
        void loadCommercialCapabilities(session.access_token).then(setCapabilities);
      }
      discoveryRequestId.current = null;

      if (!response.ok) {
        setMessage(result.error || "Could not analyze market signals.");
        setAnalyzing(false);
        return;
      }

      if (result.outcome === INSUFFICIENT_DISCOVERY_EVIDENCE) {
        setMessage(result.limited_search_coverage
          ? `${insufficientEvidenceMessage} ${limitedCoverageMessage}`
          : insufficientEvidenceMessage);
        return;
      }

      if (result.outcome === "no_new_opportunities") {
        setMessage("Discovery found signals already covered in your history.");
        return;
      }

      await loadDiscoveryData();

      if (result.discovery?.id) {
        setSelectedDiscoveryId(result.discovery.id);
      }

      setMessage(result.limited_search_coverage
        ? `Discovery completed. ${limitedCoverageMessage}`
        : "Discovery completed.");
    } catch (error) {
      console.error(error);
      setMessage("Something went wrong analyzing market signals.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleCalculateFounderFit(problem: DiscoveredProblem) {
    if (!userId || matchingProblemId) return;

    setMatchingProblemId(problem.id);
    setMessage("");

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        setMessage("Your session expired. Please log in again.");
        return;
      }

      const response = await fetch("/api/founder-match", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ problemId: problem.id }),
      });

      const result = await response.json();

      if (!response.ok) {
        setMessage(result.error || "Could not calculate founder fit.");
        setMatchingProblemId(null);
        return;
      }

      const savedMatch = result.match as FounderMatch;

      setFounderMatches((current) => [
        savedMatch,
        ...current.filter((match) => match.problem_id !== savedMatch.problem_id),
      ]);

      setMessage("Founder fit calculated successfully.");
    } catch (error) {
      console.error(error);
      setMessage("Something went wrong calculating founder fit.");
    } finally {
      setMatchingProblemId(null);
    }
  }

  async function handlePrepareDeepScan(problem: DiscoveredProblem) {
    if (!userId) return;

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      setMessage("Your session expired. Please log in again.");
      return;
    }

    const response = await fetch("/api/discover/actions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        discoveryId: problem.discovery_id,
        problemId: problem.id,
        actionType: "prepared_deep_scan",
      }),
    });

    if (!response.ok) {
      setMessage("Could not prepare deep scan for this problem.");
      return;
    }

    router.push(`/scan?discoveryProblemId=${encodeURIComponent(problem.id)}`);
  }

  if (loadingAuth || loadingData) {
    return (
      <LoadingState title="Loading opportunity discovery" description="Preparing live signals, data moat context, and founder-fit state." />
    );
  }

  return (
    <main className="min-h-screen bg-[#050816] text-white">
      <div className="mx-auto max-w-7xl px-6 py-10">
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

          <div className="flex gap-3">
            <Link
              href="/weekly"
              className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-sm text-cyan-200 hover:bg-cyan-500/20"
            >
              Weekly Intelligence
            </Link>

            <Link
              href="/founder-profile"
              className="rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-2 text-sm text-violet-200 hover:bg-violet-500/20"
            >
              Founder Profile
            </Link>

            <Link
              href="/scan"
              className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500"
            >
              New Scan
            </Link>
          </div>
        </div>

        <section className="mt-14 rounded-[2rem] border border-white/10 bg-gradient-to-br from-white/[0.05] via-cyan-600/[0.08] to-violet-600/[0.08] p-8 shadow-2xl md:p-12">
          <p className="text-sm uppercase tracking-widest text-cyan-300">
            Discover Opportunities
          </p>

          <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_360px]">
            <div>
              <h1 className="text-4xl font-bold tracking-tight md:text-5xl">
                Discover SaaS opportunities from market signals and your research.
              </h1>

              <p className="mt-5 max-w-3xl text-gray-400">
                Discover analyzes available external sources and your Weekly Intelligence history.
                Review source excerpts, business hypotheses, and suggested validation steps.
              </p>

              <div className="mt-6 flex flex-wrap gap-3 text-xs">
                <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-cyan-200">
                  Live external search
                </span>
                <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-4 py-2 text-violet-200">
                  Your research history
                </span>
                <span className="rounded-full border border-green-500/30 bg-green-500/10 px-4 py-2 text-green-200">
                  Founder fit ready
                </span>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-black/20 p-6">
              <p className="text-sm text-gray-400">Current plan</p>
              <h2 className="mt-2 text-3xl font-bold">
                {capabilities?.entitlement.plan.toUpperCase() ?? "—"}
              </h2>

              <p className="mt-3 text-sm text-gray-400">
                Source limit:{" "}
                <span className="font-semibold text-cyan-200">
                  {userProfile?.external_sources_limit || 10}
                </span>
              </p>

              {capabilities && capabilities.entitlement.discovery.remaining !== null && (
                <p className="mt-3 text-sm text-gray-400">
                  {capabilities.entitlement.discovery.remaining} discoveries left {capabilities.entitlement.plan === "free" ? "this UTC month" : "this billing period"}
                </p>
              )}

              {capabilities?.entitlement.discovery.remaining === 0 && (
                <p className="mt-3 text-sm text-slate-300">
                  Discovery allowance reached. {capabilities.entitlement.plan === "pro"
                    ? "Your allowance renews with your paid period."
                    : <Link href="/billing" className="text-violet-200 underline">View paid plans and allowances</Link>}
                </p>
              )}

              <button
                onClick={handleAnalyzeMarket}
                disabled={analyzing}
                className="mt-6 flex w-full items-center justify-center rounded-2xl bg-gradient-to-r from-cyan-500 to-violet-600 px-6 py-4 text-sm font-bold text-white shadow-xl shadow-cyan-500/20 transition hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {analyzing ? "Analyzing available signals..." : "Run Discovery"}
              </button>

              <p className="mt-3 text-xs leading-relaxed text-gray-500">
                Live search depends on available capacity.
              </p>
            </div>
          </div>

          {message && (
            <Notice
              tone={(message.startsWith(insufficientEvidenceMessage) || message.includes(limitedCoverageMessage)) ? "info" : message.toLowerCase().includes("could not") || message.toLowerCase().includes("wrong") || message.toLowerCase().includes("expired") ? "error" : "success"}
              className="mt-6"
            >
              {message}
            </Notice>
          )}
        </section>

        {discoveries.length === 0 ? (
          <EmptyState
            icon="✦"
            title="No discoveries yet"
            description="Run your first discovery to analyze available market and research signals."
            primaryAction={<Button onClick={handleAnalyzeMarket} disabled={analyzing}>{analyzing ? "Analyzing available signals..." : "Run Discovery"}</Button>}
            className="mt-10"
          />
        ) : (
          <>
            <section className="mt-8 rounded-3xl border border-white/10 bg-[#0B1020] p-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <h2 className="text-xl font-bold">Discovery history</h2>
                  <p className="mt-1 text-sm text-gray-500">
                    Review and compare your previous discovery runs.
                  </p>
                </div>

                <p className="text-sm text-gray-500">
                  {discoveries.length} run{discoveries.length === 1 ? "" : "s"}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap gap-3">
                {discoveries.map((discovery) => (
                  <button
                    key={discovery.id}
                    onClick={() => setSelectedDiscoveryId(discovery.id)}
                    className={`rounded-xl border px-4 py-2 text-sm transition ${
                      selectedDiscoveryId === discovery.id
                        ? "border-cyan-500/40 bg-cyan-500/20 text-white"
                        : "border-white/10 bg-white/[0.03] text-gray-400 hover:bg-white/[0.06]"
                    }`}
                  >
                    {formatDate(discovery.created_at)} ·{" "}
                    {discovery.total_sources_analyzed} sources
                  </button>
                ))}
              </div>
            </section>

            {selectedDiscovery && (
              <>
                <section className="mt-8 rounded-3xl border border-white/10 bg-[#0B1020] p-7">
                  <h2 className="text-2xl font-bold">Discovery Summary</h2>
                  <p className="mt-4 max-w-4xl leading-relaxed text-gray-400">
                    {selectedDiscovery.status === "completed"
                      ? selectedDiscovery.summary || "No Discovery summary is available."
                      : selectedDiscovery.status === "failed" ? "This Discovery run failed." : "This Discovery run has not completed."}
                  </p>
                </section>

                <section className="mt-8 grid gap-6">
                  {selectedProblems.map((problem) => {
                    const niches = splitByPipe(problem.affected_niches);
                    const solutions = splitByPipe(problem.suggested_solutions);
                    const founderMatch = founderMatchesByProblem.get(problem.id);

                    const sourceEvidence = displaySourceEvidence(problem.source_evidence, selectedDiscovery.total_sources_analyzed);
                    const research = problem.research_provenance?.version === DISCOVERY_PROMPT_VERSION ? problem.research_provenance : null;
                    const supportingGroups = new Set(research?.citations
                      .filter((citation) => citation.relationship === "supports").map((citation) => citation.sourceGroup)).size;
                    const opportunityScore = getOpportunityScore(problem);
                    const founderFitScore = Number(founderMatch?.founder_fit_score || 0);

                    return (
                      <div key={problem.id} id={`problem-${problem.id}`} className="rounded-3xl border border-white/10 bg-[#0B1020] p-7 shadow-2xl">
                        <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
                          <div className="flex-1">
                            <h3 className="mt-3 text-3xl font-bold">
                              {problem.problem_title}
                            </h3>

                            <p className="mt-4 max-w-4xl leading-relaxed text-gray-400">
                              {problem.problem_summary || "No summary available."}
                            </p>
                            <p className="mt-2 text-xs text-gray-500">AI interpretation of the reported problem</p>

                            <div className="mt-5 flex flex-wrap gap-3">
                              <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs text-cyan-200">
                                Cluster: {problem.problem_cluster || "General"}
                              </span>

                              <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-gray-300">
                                Build difficulty: {problem.build_difficulty || "Unknown"}
                              </span>
                            </div>
                          </div>

                          <div className="grid w-full gap-4 md:grid-cols-2 xl:max-w-xl">
                            <div className="rounded-3xl border border-cyan-500/30 bg-cyan-500/10 p-5">
                              <p className="text-xs uppercase tracking-widest text-cyan-200">
                                AI prioritization score
                              </p>
                              <h4 className="mt-3 text-4xl font-bold">
                                {opportunityScore?.toFixed(1) ?? "—"}
                              </h4>
                              <p className="mt-2 text-sm text-cyan-100/80">
                                {opportunityScore !== null ? "Model estimate for comparing research leads."
                                  : research ? "Evidence is limited or mixed." : "Historical score basis unavailable."}
                              </p>
                            </div>

                            <div className="rounded-3xl border border-green-500/30 bg-green-500/10 p-5">
                              <p className="text-xs uppercase tracking-widest text-green-200">
                                Founder Fit
                              </p>
                              <h4 className="mt-3 text-4xl font-bold">
                                {founderFitScore > 0 ? founderFitScore.toFixed(1) : "—"}
                              </h4>
                              <p className="mt-2 text-sm text-green-100/80">
                                {getFounderFitLabel(founderFitScore)}
                              </p>

                              <button
                                type="button"
                                onClick={() => handleCalculateFounderFit(problem)}
                                disabled={matchingProblemId === problem.id}
                                className="mt-4 flex w-full items-center justify-center rounded-xl bg-green-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-green-500 disabled:opacity-60"
                              >
                                {matchingProblemId === problem.id
                                  ? "Calculating..."
                                  : founderFitScore > 0
                                  ? "Recalculate Fit"
                                  : "Calculate Founder Fit"}
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="mt-6 grid gap-4 lg:grid-cols-3">
                          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                            <h4 className="font-semibold">Affected Niches</h4>
                            <div className="mt-4 space-y-3">
                              {(niches.length ? niches : ["No niches detected."]).map((item) => (
                                <p key={item} className="rounded-xl bg-black/20 px-4 py-3 text-sm text-gray-300">
                                  {item}
                                </p>
                              ))}
                            </div>
                          </div>

                          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                            <h4 className="font-semibold">Solution hypotheses</h4>
                            <div className="mt-4 space-y-3">
                              {(solutions.length ? solutions : ["No solution angle available."]).map((item) => (
                                <p key={item} className="rounded-xl bg-black/20 px-4 py-3 text-sm text-gray-300">
                                  {item}
                                </p>
                              ))}
                            </div>
                          </div>

                          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                            <h4 className="font-semibold">Source excerpts</h4>
                            {research ? (
                              <>
                                <p className="mt-2 text-sm text-gray-400">
                                  {supportingGroups} distinct supporting {supportingGroups === 1 ? "source group" : "source groups"}.
                                  Review each excerpt for relevance to the AI interpretation.
                                </p>
                                <ul className="mt-4 space-y-3">
                                  {research.citations.map((citation) => (
                                    <li key={citation.evidenceId} className="break-words text-sm text-gray-300">
                                      <a className="text-cyan-300 underline" href={citation.url} target="_blank" rel="noreferrer">{citation.title}</a>
                                      <span className="ml-2 text-xs text-gray-400">{citation.relationship === "contradicts" ? "Contradictory report" : "Cited in support"}</span>
                                      <blockquote className="mt-1">“{citation.excerpt}”</blockquote>
                                    </li>
                                  ))}
                                </ul>
                              </>
                            ) : (
                              <p className="mt-4 whitespace-pre-line break-words text-sm text-gray-300">
                                Historical provenance is unknown.{sourceEvidence ? ` Recorded note:
${sourceEvidence}` : ""}
                              </p>
                            )}

                            <button
                              type="button"
                              onClick={() => handlePrepareDeepScan(problem)}
                              className="mt-5 flex w-full items-center justify-center rounded-xl bg-violet-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-violet-500"
                            >
                              Prepare Deep Scan
                            </button>
                            <Link className="mt-3 inline-block text-sm text-cyan-200 underline"
                              href={`/validation/new?sourceType=discover&sourceId=${encodeURIComponent(problem.id)}`}>
                              Validate this problem
                            </Link>
                          </div>
                        </div>
                        {research && (
                          <dl className="mt-6 grid gap-4 text-sm md:grid-cols-2">
                            {[
                              ["Reported alternatives and limitations", research.alternatives],
                              ["Unknowns and conflicting evidence", research.unknowns],
                              ["Business model hypothesis", research.businessHypothesis],
                              ["Next validation step", research.nextStep],
                            ].map(([label, value]) => (
                              <div key={label} className="rounded-2xl border border-white/10 p-4">
                                <dt className="font-semibold">{label}</dt>
                                <dd className="mt-2 text-gray-300">{value}</dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </div>
                    );
                  })}
                </section>
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
