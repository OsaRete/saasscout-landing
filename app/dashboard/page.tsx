"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "../supabase";
import AppShell from "../../components/app-shell";
import { WeeklyInbox } from "@/app/admin/weekly/inbox";
import type { PublishedEdition, WeeklyReaderResponse } from "@/lib/weekly-editorial/contract";
import {
  Badge,
  Button,
  CardSkeleton,
  EmptyState,
  LoadingState,
  MetricCard,
  PageHeader,
  Panel,
} from "../../components/ui";

type Scan = {
  id: string;
  created_at: string;
  user_id: string;
  market: string | null;
  audience: string | null;
  region: string | null;
  status: string;
};

type Opportunity = {
  id: string;
  created_at: string;
  user_id: string;
  scan_id: string;
  title: string;
  score: number;
  pain: string;
  customer: string;
  mvp: string;
  pricing: string;
  difficulty: string;
};

type SavedIdea = {
  id: string;
  created_at: string;
  user_id: string;
  opportunity_id: string;
};

function formatDate(date: string) {
  return new Date(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function DashboardPage() {
  const router = useRouter();

  const [loadingAuth, setLoadingAuth] = useState(true);
  const [loadingData, setLoadingData] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  const [scans, setScans] = useState<Scan[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [savedIdeas, setSavedIdeas] = useState<SavedIdea[]>([]);
  const [weeklyReport, setWeeklyReport] = useState<PublishedEdition | null>(null);

  useEffect(() => {
    async function loadDashboard() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login");
        return;
      }

      setLoadingAuth(false);

      const { data: scansData } = await supabase
        .from("scan")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      const { data: opportunitiesData } = await supabase
        .from("opportunities")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      const { data: savedData } = await supabase
        .from("saved_ideas")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      setScans(scansData || []);
      setOpportunities(opportunitiesData || []);
      setSavedIdeas(savedData || []);
      setLoadingData(false);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const response = await fetch("/api/weekly-intelligence", {
          headers: { Authorization: `Bearer ${session.access_token}` }, cache: "no-store",
        });
        if (response.ok) {
          const result: WeeklyReaderResponse = await response.json();
          setWeeklyReport(result.editions[0] ?? null);
        }
      } catch {
        // The separately loaded editorial summary cannot block the workspace.
      }
    }

    loadDashboard();
  }, [router]);

  async function handleLogout() {
    setSigningOut(true);
    setLogoutError(false);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) setLogoutError(true);
      else router.replace("/login");
    } catch {
      setLogoutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  const savedOpportunities = useMemo(() => {
    return savedIdeas
      .map((savedIdea) =>
        opportunities.find(
          (opportunity) => opportunity.id === savedIdea.opportunity_id,
        ),
      )
      .filter(Boolean) as Opportunity[];
  }, [savedIdeas, opportunities]);

  if (loadingAuth) {
    return (
      <LoadingState
        title="Loading SaaSScout"
        description="Checking your workspace and preparing dashboard intelligence."
      />
    );
  }

  return (
    <AppShell active="/dashboard">
      <WeeklyInbox />
      <PageHeader
        eyebrow="SaaSScout control center"
        title="SaaSScout Intelligence Control Center"
        description="A grounded view of the markets, problems, and persisted evidence already observed across your workspace."
        actions={
          <>
            <Button
              href="/results"
              variant="secondary"
              className="h-11 px-5 py-0"
            >
              View Results
            </Button>
            <Button
              href="/scan"
              className="h-11 px-5 py-0 shadow-xl shadow-violet-600/25"
            >
              New Market Scan
            </Button>
            <Button
              onClick={handleLogout}
              disabled={signingOut}
              variant="ghost"
              className="h-11 px-4 py-0 text-gray-400 hover:text-white"
            >
              {signingOut ? "Signing out…" : "Logout"}
            </Button>
          </>
        }
      />

      {logoutError && <p role="alert" className="mt-4 text-violet-200">Could not sign out. Please try again.</p>}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total scans"
          value={loadingData ? "—" : scans.length}
          helper="Evidence collected from your market searches"
          tone="green"
        />
        <MetricCard
          label="Opportunities"
          value={loadingData ? "—" : opportunities.length}
          helper="Structured ideas generated from scan outputs"
          tone="violet"
        />
        <MetricCard
          label="Saved ideas"
          value={loadingData ? "—" : savedIdeas.length}
          helper="Shortlisted opportunities ready for validation"
          tone="cyan"
        />
        <div className="rounded-[1.5rem] border border-white/10 bg-[radial-gradient(circle_at_top_right,rgba(34,211,238,0.14),transparent_34%),rgba(255,255,255,0.045)] p-6 shadow-xl shadow-black/10">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-gray-400">Latest report</p>
            <Badge tone={weeklyReport ? "green" : "neutral"}>
              {weeklyReport ? "Ready" : "Pending"}
            </Badge>
          </div>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-white">
            {weeklyReport ? formatDate(`${weeklyReport.period}T12:00:00Z`) : "—"}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-cyan-200/90">
            Most recent shared Weekly edition.
          </p>
        </div>
      </div>

      <Panel accent className="mt-8 overflow-hidden p-0">
        <div className="relative border-b border-white/10 px-6 py-7 md:px-8">
          <div className="absolute right-0 top-0 h-40 w-40 rounded-full bg-cyan-400/10 blur-3xl" />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm font-semibold uppercase tracking-[0.22em] text-violet-300">
                  Weekly Intelligence
                </p>
                <Badge tone={weeklyReport ? "green" : "neutral"}>
                  {weeklyReport ? "Latest signal loaded" : "Awaiting report"}
                </Badge>
              </div>

              <h2 className="mt-4 max-w-4xl text-3xl font-bold tracking-tight md:text-4xl">
                Latest market intelligence
              </h2>

              {weeklyReport?.content.synthetic && <p className="mt-4 text-sm font-semibold text-amber-200">Synthetic local acceptance edition</p>}
              <p className="mt-4 max-w-3xl text-base leading-relaxed text-gray-300">
                {weeklyReport?.content.brief[0]?.interpretation ||
                  "SaaSScout publishes market intelligence every Monday morning."}
              </p>

              {weeklyReport && (
                <p className="mt-4 text-sm text-gray-500">
                  Latest published edition · {formatDate(`${weeklyReport.period}T12:00:00Z`)}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-3 lg:justify-end">
              <Button href="/weekly" className="w-fit">
                Open Weekly Intelligence
              </Button>
              <Button href="/discover" variant="cyan" className="w-fit">
                Run Discovery
              </Button>
            </div>
          </div>
        </div>

      </Panel>

      <div className="mt-8 grid gap-6 xl:grid-cols-3">
        <Panel className="lg:col-span-2 xl:col-span-2">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">
                Recent activity
              </p>
              <h2 className="mt-2 text-2xl font-bold">Recent scans</h2>
              <p className="mt-1 text-sm text-gray-500">
                Latest evidence runs and market analyses in this workspace.
              </p>
            </div>

            <Button href="/scans" variant="ghost" className="px-3 py-2">
              View all
            </Button>
          </div>

          {loadingData ? (
            <CardSkeleton rows={4} />
          ) : scans.length === 0 ? (
            <EmptyState
              icon="⌁"
              title="No scans yet"
              description="Create your first evidence-based market scan to start building reusable opportunity intelligence."
              primaryAction={
                <Button href="/scan">Create your first scan</Button>
              }
            />
          ) : (
            <div className="space-y-4">
              {scans.slice(0, 5).map((scan) => (
                <div
                  key={scan.id}
                  className="group flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.035] p-5 transition hover:-translate-y-0.5 hover:border-violet-500/30 hover:bg-white/[0.06] hover:shadow-xl hover:shadow-violet-950/10 md:flex-row md:items-center md:justify-between"
                >
                  <div>
                    <h3 className="font-semibold text-white transition group-hover:text-violet-100">
                      {scan.market || "Evidence-based scan"}
                    </h3>
                    <p className="mt-1 text-sm text-gray-400">
                      {formatDate(scan.created_at)}
                      {scan.audience ? ` · ${scan.audience}` : ""}
                      {scan.region ? ` · ${scan.region}` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <Badge className="capitalize">{scan.status}</Badge>

                    <Link
                      href="/results"
                      className="text-sm font-medium text-violet-300 hover:text-violet-200"
                    >
                      View results
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel className="border-cyan-500/15 bg-[radial-gradient(circle_at_top_right,rgba(34,211,238,0.1),transparent_34%),rgba(11,16,32,0.95)]">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
              Next best action
            </p>
            <h2 className="mt-2 text-2xl font-bold">Quick actions</h2>
            <p className="mt-2 text-sm leading-relaxed text-gray-500">
              Start with a new scan, then review generated intelligence and
              saved validation candidates.
            </p>

            <div className="mt-5 grid gap-3">
              <Button
                href="/scan"
                className="justify-start rounded-2xl px-5 py-4 text-base"
              >
                New Market Scan
              </Button>

              <Button
                href="/discover"
                variant="cyan"
                className="justify-start rounded-2xl px-5 py-4 text-base"
              >
                Opportunity Discovery
              </Button>

              <Button
                href="/scans"
                variant="secondary"
                className="justify-start rounded-2xl px-5 py-4 text-base"
              >
                View Scan History
              </Button>

              <Button
                href="/results"
                variant="secondary"
                className="justify-start rounded-2xl px-5 py-4 text-base"
              >
                View Opportunities
              </Button>

              <Button
                href="/weekly"
                variant="secondary"
                className="justify-start rounded-2xl border-violet-500/30 bg-violet-500/10 px-5 py-4 text-base text-violet-200 hover:bg-violet-500/20"
              >
                Weekly Intelligence
              </Button>
            </div>
          </Panel>

          <Panel>
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
                  Validation shortlist
                </p>
                <h2 className="mt-2 text-2xl font-bold">Saved ideas</h2>
              </div>
              <Button href="/saved" variant="ghost" className="px-3 py-2">
                View all
              </Button>
            </div>

            <div className="mt-6 space-y-4">
              {loadingData ? (
                <CardSkeleton rows={3} />
              ) : savedOpportunities.length === 0 ? (
                <EmptyState
                  icon="☆"
                  title="No saved ideas yet"
                  description="Save promising opportunities from results when you are ready to validate them."
                  primaryAction={
                    <Button href="/results" variant="cyan">
                      Explore opportunities
                    </Button>
                  }
                  className="p-6"
                />
              ) : (
                savedOpportunities.slice(0, 3).map((idea) => (
                  <Link
                    key={idea.id}
                    href={`/opportunity/${idea.id}`}
                    className="group block rounded-2xl border border-white/10 bg-white/[0.035] p-4 transition hover:-translate-y-0.5 hover:border-cyan-500/30 hover:bg-white/[0.06] hover:shadow-xl hover:shadow-cyan-950/10"
                  >
                    <p className="font-medium text-white transition group-hover:text-cyan-100">
                      {idea.title}
                    </p>
                    <p className="mt-2 text-sm text-gray-500">
                      Score: {idea.score} · {idea.pricing}
                    </p>
                  </Link>
                ))
              )}
            </div>
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
