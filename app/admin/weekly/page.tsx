"use client";

import Link from "next/link";
import { useState } from "react";
import { Panel } from "@/components/ui";
import { supabase } from "@/app/supabase";
import { useWeeklyInbox } from "./inbox";

function safeReference(value: string, origin: string) {
  try {
    const u = new URL(value);
    if (u.protocol === "https:" && u.hostname === origin && !u.port && !u.username && !u.password && !u.search && !u.hash) {
      return <a href={u.href} target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">{u.href}</a>;
    }
  } catch { /* Never navigate to an invalid provider reference. */ }
  return "Reference unavailable";
}

export default function WeeklyReviewPage() {
  const [period, setPeriod] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const { inbox, reload } = useWeeklyInbox(period ? "?period=" + period : "");
  const r = inbox?.review;
  const e = r?.edition;
  async function approve() {
    if (!r?.eligible || !e || busy || !r.digest || r.approved || !inbox?.actor) return;
    if (!window.confirm(["Approve this exact " + r.kind + " draft?", e.id, "Attempt " + e.attempt, r.digest,
      "I reviewed the originals, independence, dates, limitations and claims. Approval does not publish."].join("\n"))) return;
    setBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user.id !== inbox.actor) throw new Error();
      const result = await fetch("/api/admin/weekly", { method: "POST", cache: "no-store",
        headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true, edition: e.id, attempt: e.attempt, kind: r.kind, digest: r.digest }) });
      setMessage(result.ok ? "Approval recorded." : "Approval withheld. Check the current review.");
    } catch { setMessage("Approval unconfirmed. Check the audit history."); }
    finally { setBusy(false); reload(); }
  }
  return <main className="mx-auto grid max-w-4xl gap-5 p-6 text-slate-200 [overflow-wrap:anywhere]">
    <Link href="/dashboard" className="text-cyan-300">← Dashboard</Link>
    <h1 className="text-3xl font-semibold">Weekly editorial review</h1>
    <p role="status">{inbox?.indicator ?? "Checking owner access…"}</p>
    {r && <>
      <div className="flex flex-wrap gap-4">
        <label>Monday <input type="date" className="bg-slate-800" value={r.period} onChange={(event) => {
          const date = event.target.value;
          if (new Date(date).getUTCDay() === 1) { reload(); setMessage(""); setPeriod(date); }
        }} /></label>
        <button onClick={() => { reload(); setPeriod(""); setMessage(""); }}>Current week</button>
        <button onClick={reload}>Refresh</button>
      </div>
      <Panel>
        <h2 className="text-xl font-semibold">{r.period} · {r.kind ?? "Unconfirmed"} · {e?.state ?? "No edition"}</h2>
        {e && <>
          <p>{e.research_start} to {e.research_end} · Attempt {e.attempt}</p>
          <p>Edition {e.id}</p>
          <p>Research {r.facts.stop ?? r.facts.error ?? e.failure ?? (r.kind === "legacy" ? "legacy records" : "unconfirmed")}</p>
          {r.kind !== "legacy" && <>
            <p>{r.facts.candidates} candidates · {r.facts.eligible} eligible · {r.facts.truncated ?? 0} above selection cap</p>
            <p>{r.facts.searches} completed searches · {r.facts.documents} originals · {r.facts.models} completed model requests</p>
            <p>Exclusions {Object.entries(r.facts.excluded).map(([key, count]) => key + " " + count).join(", ") || "none recorded"}</p>
          </>}
          <p>Coverage {r.coverageAt ?? "unpublished"} · Editorial release {e.published_at ?? "unpublished"}</p>
          {e.lease_until && <p>Lease ends {e.lease_until}</p>}
        </>}
      </Panel>
      {e?.content && <Panel>
        <h2 className="text-xl font-semibold">Editorial content</h2>
        {e.content.sources.map((s) => <div key={s.id} className="my-4">
          <strong>{s.title} · {s.evidenceRole}</strong>
          <blockquote>{s.excerpt}</blockquote>
          {safeReference(s.url, s.origin)}
          {s.document && <p>{safeReference(s.document.url, s.origin)} · {s.document.location}</p>}
        </div>)}
        <pre className="my-4 whitespace-pre-wrap font-sans">{JSON.stringify(e.content, null, 2)}</pre>
        <p>PostgreSQL SHA-256</p><code>{r.digest}</code>
        <p>{r.approved ? "Approved" : r.eligible ? "Eligible for owner review" : "Ineligible for application approval"}</p>
        {r.eligible && !r.approved && <button disabled={busy} className="mt-4 rounded-lg bg-cyan-200 px-5 py-3 text-slate-950" onClick={approve}>Approve exact draft</button>}
        {r.approvals.map((a) => <p key={a.at}>{a.at} · Attempt {a.review.attempt} · {a.review.contentSha256}</p>)}
        <p role="status">{message}</p>
      </Panel>}
      <Panel>
        <h2 className="text-xl font-semibold">Acquisition and receipts</h2>
        {r.steps.map((s) => <p key={[s.provider,s.slot,s.attempt].join("-")}>{s.recorded_at} · {s.provider} {s.slot} · {s.scope?.host} {s.scope?.beat} · {s.reasons.join(", ") || (s.provider === "serpapi" ? "no results" : "completed")}</p>)}
        {r.providers.map((p) => <p key={p.provider + p.slot}>{p.provider} {p.slot} {p.host} · {p.receipt ?? "Receipt unavailable"} · dispatched {p.dispatched} · settled {p.finished ?? "unconfirmed"}</p>)}
      </Panel>
      <Panel>
        <h2 className="text-xl font-semibold">Phase history</h2>
        {!r.phases.length && <p>No durable phase records.</p>}
        {r.phases.map((p) => <p key={p.invocation + p.started}>{p.occurred_at} · {p.phase} · {p.started ? "started" : p.preparation + " / " + p.publication}</p>)}
      </Panel>
    </>}
  </main>;
}
