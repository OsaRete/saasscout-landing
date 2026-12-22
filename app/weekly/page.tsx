"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../supabase";
import { PageHeader, Panel } from "@/components/ui";
import { WEEKLY_BEATS, type Citation, type PublishedEdition, type WeeklyArchivePage, type WeeklyStatus, type WeeklyReaderResponse } from "@/lib/weekly-editorial/contract";

const validationMethod = { interview: "customer_interview", survey: "survey", prototype: "interactive_prototype", desk_research: null };
const editionDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "long" });
const researchDate = new Intl.DateTimeFormat("en-US", { timeZone: "America/Bahia", dateStyle: "medium", timeStyle: "short" });

function formatEdition(value: string) {
  return editionDate.format(new Date(value));
}

const researchLabels = {
  processing: "Research is in progress.",
  incomplete: "Research could not be completed. No new research conclusion is available.",
  insufficient: "This attempt did not produce eligible editorial content.",
  approved: "Editorial review is complete. Publication is pending.",
  review: "Research is complete. Editorial review is pending.",
  coverage_held: "Research is complete. Factual coverage has not been released.",
  unknown: "This week’s research status is unconfirmed.",
  coverage: "", published: "",
};

function Research({ research }: { research: WeeklyStatus }) {
  const n = research.notice;
  if (!n) return researchLabels[research.outcome] ? <p role="status" className="text-amber-200">{researchLabels[research.outcome]}</p> : null;
  return <Panel>
    <h2 className="text-xl font-semibold">Research coverage · {formatEdition(n.period)}</h2>
    <p>Published {researchDate.format(new Date(n.publishedAt))} (Bahia time)</p>
    <p className="my-3">{researchDate.format(new Date(n.start))} to {researchDate.format(new Date(n.end))} · {n.searches} completed searches · {n.eligible} eligible excerpts</p>
    {[...n.scope, ...n.originals].map(({ host, beat }, i) => <p key={i}>{i < n.scope.length ? "Index" : "Original"} · {host} · {WEEKLY_BEATS[beat].label}</p>)}
    {Object.entries(n.excluded).map(([reason, count]) => <p key={reason}>Excluded · {reason.replaceAll("_", " ")} ({count})</p>)}
    <p className="mt-3">Only the listed sources and dates were covered. These counts cannot establish whether market opportunities exist.</p>
    {n.pending && <p>Editorial review was pending when this notice was published.</p>}
    {n.previous && <Link className="text-cyan-300 underline" href={"/weekly?editionId=" + n.previous}>Previous published intelligence</Link>}
    {research.outcome === "published" && <p className="mt-3 font-semibold">Approved editorial supplement below</p>}
  </Panel>;
}

function Edition({ edition }: { edition: PublishedEdition }) {
  const { content } = edition;
  const sourceNumbers = new Map(content.sources.map(({ id }, index) => [id, index + 1]));
  const sourceLink = ({ sourceId }: Citation) => <a href={`#weekly-source-${sourceId}`} className="text-cyan-300 underline">Source {sourceNumbers.get(sourceId)}</a>;
  return (
    <article className="grid gap-5">
      <Panel>
        {content.synthetic && <p className="mb-2 font-semibold text-amber-200">Synthetic local acceptance edition</p>}
        <h2 className="text-2xl font-bold">{content.kind === "monitoring" ? "Market monitoring" : content.kind === "opportunity" ? "Opportunity edition" : "Edition"} for {formatEdition(edition.period)}</h2>
        <p className="mt-2 text-sm text-slate-300">Published {researchDate.format(new Date(edition.published_at))} (Bahia time)</p>
        <p className="mt-1 text-sm text-slate-300">Research window {researchDate.format(new Date(edition.research_start))} to {researchDate.format(new Date(edition.research_end))}</p>
      </Panel>
      <Panel>
        <h3 className="text-xl font-semibold">Executive Market Brief</h3>
        {!content.brief.length && <p className="mt-3 text-slate-300">The approved source searches found no usable excerpts for this edition.</p>}
        {content.brief.map((item, index) => <div key={index} className="mt-4 border-l border-violet-400/40 pl-4">
          <blockquote className="break-words text-white">“{item.excerpt}”</blockquote>
          <p className="mt-1 text-sm text-slate-300">Editorial interpretation · {item.interpretation} {sourceLink(item)}</p>
        </div>)}
      </Panel>
      <Panel>
        <h3 className="text-xl font-semibold">{content.kind === "monitoring" ? "Scope of findings" : "Emerging Opportunities"}</h3>
        {!content.opportunities.length && <p className="mt-3 text-slate-300">This edition has insufficient evidence to support an opportunity.</p>}
        {content.opportunities.map((opportunity) => {
          const ref = encodeURIComponent(`${edition.id}:${opportunity.key}`);
          const validation = new URLSearchParams({ sourceType: "weekly", sourceId: `${edition.id}:${opportunity.key}` });
          const method = validationMethod[opportunity.next.method];
          if (method) validation.set("method", method);
          return <section key={opportunity.key} className="mt-5 space-y-3 rounded-xl border border-white/10 p-4 sm:p-5">
            <h4 className="text-lg font-semibold">{WEEKLY_BEATS[opportunity.key].label}</h4>
            <p className="break-words text-slate-300"><strong>Problem under investigation</strong> · {opportunity.problem}</p>
            <p className="break-words text-slate-300"><strong>Potentially affected segment</strong> · {opportunity.segment}</p>
            <ul className="space-y-2">{opportunity.observations.map((item) => <li key={item.sourceId} className="break-words text-sm text-slate-300">
              <strong>{item.stance === "contradicting" ? "Counterevidence" : item.stance === "supporting" ? "Supporting excerpt" : "Context"}</strong> · “{item.excerpt}” {sourceLink(item)}
            </li>)}</ul>
            {opportunity.differentiation && <div>
              <h5 className="font-semibold">Competitive Gaps</h5>
              <p className="break-words text-slate-300">Differentiation hypothesis · {opportunity.differentiation}</p>
            </div>}
            <h5 className="font-semibold">Solution hypotheses</h5>
            <ul className="list-disc space-y-1 pl-5 text-slate-300">{opportunity.hypotheses.map((item, index) => <li className="break-words" key={index}>{item}</li>)}</ul>
            <h5 className="font-semibold">Commercial assumptions to test</h5>
            <ul className="list-disc space-y-1 pl-5 text-slate-300">{opportunity.commercialAssumptions.map((item, index) => <li className="break-words" key={index}>{item}</li>)}</ul>
            <h5 className="font-semibold">Recommended Validation Actions</h5>
            <p className="break-words text-slate-300">{opportunity.next.action}</p>
            <p className="break-words text-slate-300">Reconsider the hypothesis if {opportunity.next.falsifier}</p>
            <div className="flex flex-wrap gap-4">
              <Link href={`/scan?weeklyOpportunity=${ref}`} className="text-cyan-300 underline">Open in Scan</Link>
              <Link href={`/validation/new?${validation}`} className="text-cyan-300 underline">Plan a private validation study</Link>
            </div>
          </section>;
        })}
      </Panel>
      <Panel>
        <h3 className="text-xl font-semibold">Market Evolution</h3>
        {!content.evolution.length && <p className="mt-3 text-slate-300">There is insufficient comparable evidence to identify a market change.</p>}
        {content.evolution.map(({ key, signal, detail }) => <p key={key} className="mt-3 text-slate-300">
          <strong>{WEEKLY_BEATS[key].label}</strong> · {signal === "insufficient" ? "Insufficient comparable evidence" : signal} · {detail}
        </p>)}
      </Panel>
      <Panel>
        <h3 id="weekly-evidence" className="scroll-mt-6 text-xl font-semibold">Sources and Evidence</h3>
        <ul className="mt-3 space-y-1 text-sm text-slate-300">{content.limitations.map((item) => <li key={item}>{item}</li>)}</ul>
        <ol className="mt-4 list-decimal space-y-4 pl-5">
          {content.sources.map((source) => <li id={`weekly-source-${source.id}`} key={source.id} className="scroll-mt-6 break-words">
            <a className="text-cyan-300 underline" href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
            <p className="mt-1 text-sm text-slate-300">{source.origin} · {source.document?.location ?? "Indexed excerpt"} · Published {source.publishedAt || "date unknown"} · Collected {researchDate.format(new Date(source.collectedAt))}</p>
            {source.document && source.document.url !== source.url &&
              <a className="text-sm text-cyan-300 underline" href={source.document.url} target="_blank" rel="noreferrer">Open source document</a>}
            <blockquote className="mt-1 text-slate-300">“{source.excerpt}”</blockquote>
          </li>)}
        </ol>
      </Panel>
    </article>
  );
}

function Archive({ page, before }: { page: WeeklyArchivePage; before: string | null }) {
  return (
    <Panel>
      <h2 className="text-2xl font-bold">Edition archive</h2>
      {page.entries.length === 0 && <p className="mt-3 text-slate-300">{before ? "No earlier editions on this page." : "No Weekly editions have been published yet."}</p>}
      <ol className="mt-3 divide-y divide-white/10">
        {page.entries.map(({ id, period, research_start, research_end, published_at, supplement_at }) => (
          <li key={id} className="py-3">
            <Link href={`/weekly?editionId=${id}`} className="rounded text-cyan-300 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
              Edition for {formatEdition(period)}
            </Link>
            <p className="mt-1 break-words text-sm text-slate-300">
              Research window {researchDate.format(new Date(research_start))} to {researchDate.format(new Date(research_end))}
            </p>
            <p className="text-sm text-slate-400">Published {researchDate.format(new Date(published_at))}
              {supplement_at && " · Supplement " + researchDate.format(new Date(supplement_at))}</p>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-5">
        {before && <Link className="text-cyan-300 underline" href="/weekly?archive=1">Newest editions</Link>}
        {page.nextBefore && <Link className="text-cyan-300 underline" href={`/weekly?archive=1&before=${page.nextBefore}`}>Older editions</Link>}
      </div>
    </Panel>
  );
}

type ReaderResult = { path: string; data: WeeklyReaderResponse | WeeklyArchivePage } | { path: string; error: string };

function WeeklyReader() {
  const router = useRouter();
  const search = useSearchParams();
  const archive = search.get("archive") === "1";
  const before = archive ? search.get("before") : null;
  const editionId = archive ? null : search.get("editionId");
  const params = new URLSearchParams();
  if (archive) params.set("view", "archive");
  if (before !== null) params.set("before", before);
  if (editionId !== null) params.set("editionId", editionId);
  const path = `/api/weekly-intelligence?${params}`;
  const [result, setResult] = useState<ReaderResult>();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (controller.signal.aborted) return;
        if (!session) { router.replace("/login"); return; }
        const response = await fetch(path, {
          headers: { Authorization: `Bearer ${session.access_token}` }, cache: "no-store", signal: controller.signal,
        });
        if (response.status === 401) { router.replace("/login"); return; }
        if (!response.ok) {
          if (!controller.signal.aborted) setResult({ path, error: response.status === 404
            ? "This Weekly edition is unavailable." : "Weekly Intelligence is temporarily unavailable." });
          return;
        }
        const data = await response.json();
        if (!controller.signal.aborted) setResult({ path, data });
      } catch {
        if (!controller.signal.aborted) setResult({ path, error: "Weekly Intelligence is temporarily unavailable." });
      }
    }
    void load();
    return () => controller.abort();
  }, [path, router]);

  const current = result?.path === path ? result : undefined;
  const data = current && "data" in current ? current.data : undefined;
  return (
    <div className="mt-6 grid gap-5">
      <nav aria-label="Weekly editions" className="flex flex-wrap gap-5">
        <Link href="/weekly" aria-current={!archive && !editionId ? "page" : undefined} className="text-cyan-300 underline">Latest edition</Link>
        <Link href="/weekly?archive=1" aria-current={archive ? "page" : undefined} className="text-cyan-300 underline">Edition archive</Link>
      </nav>
      {!current && <p role="status" className="text-slate-300">Loading published editions…</p>}
      {current && "error" in current && <p role="alert" className="text-rose-300">{current.error}</p>}
      {data && "entries" in data && <Archive page={data} before={before} />}
      {data && "editions" in data && <>
        {data.research && (data.status !== "upcoming" || data.research.outcome !== "unknown") && <Research research={data.research} />}
        {!editionId && !data.research && data.status === "delayed" && <p role="status" className="text-amber-200">The edition for {formatEdition(data.period)} is delayed. The last published edition is still available.</p>}
        {!editionId && (!data.research || data.research.outcome === "unknown") && data.status === "upcoming" && <p role="status" className="text-slate-300">The publication target for {formatEdition(data.period)} is 06:00 Bahia time.</p>}
        {data.editions[0] ? <Edition key={data.editions[0].id} edition={data.editions[0]} />
          : !data.research?.notice && <Panel><p>No Weekly editions have been published yet.</p></Panel>}
      </>}
    </div>
  );
}

export default function WeeklyPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Market research" title="Weekly Intelligence" description="Weekly research outcomes and published editions, dated in Bahia time." />
      <Suspense fallback={<p role="status" className="mt-6 text-slate-300">Loading published editions…</p>}>
        <WeeklyReader />
      </Suspense>
    </div>
  );
}
