"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/app/supabase";
import type { WeeklyReview } from "@/lib/weekly-editorial/review";

type Inbox = { review?: WeeklyReview; indicator: string; actor: string };
export function useWeeklyInbox(query: string) {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let controller: AbortController | undefined;
    let alive = true;
    const load = async () => {
      if (!alive) return;
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error();
        const response = await fetch("/api/admin/weekly" + query, {
          cache: "no-store", signal, headers: { Authorization: "Bearer " + session.access_token },
        });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!signal.aborted) setInbox({ ...result, actor: session.user.id });
      } catch {
        if (!signal.aborted) setInbox({ indicator: "Owner review unavailable.", actor: "" });
      }
    };
    const clear = () => { controller?.abort(); setInbox(null); };
    const visible = () => { if (!document.hidden) void load(); };
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      clear();
      setTimeout(visible, 0);
    });
    const interval = setInterval(visible, 60_000);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", visible);
    void load();
    return () => {
      alive = false;
      controller?.abort();
      clearInterval(interval);
      subscription.unsubscribe();
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", visible);
    };
  }, [query, revision]);
  return { inbox, reload: () => { setInbox(null); refresh((n) => n + 1); } };
}

export function WeeklyInbox() {
  const { inbox } = useWeeklyInbox("?summary=1");
  return inbox?.actor ? <Link className="my-4 block rounded-xl border border-cyan-300/30 p-4 text-cyan-200" href="/admin/weekly">
    Weekly review · {inbox.indicator} →
  </Link> : null;
}
