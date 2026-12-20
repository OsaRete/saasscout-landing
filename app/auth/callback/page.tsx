"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/app/supabase";
import UpdatePasswordForm from "@/components/update-password-form";
import { AUTH_UNAVAILABLE, authServiceUnavailable, billingContinuation, consumeBillingPlan } from "@/lib/auth/browser-auth";

type CallbackResult =
  | { kind: "recovery"; userId: string }
  | { kind: "signed_in"; userId: string }
  | { kind: "invalid" | "unavailable" };

async function completeCallback(): Promise<CallbackResult> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  const hasError = url.searchParams.has("error") || url.searchParams.has("error_code");
  window.history.replaceState(window.history.state, "", url.pathname);
  if (!code || hasError) return { kind: "invalid" };

  // Only a fresh, successful exchange can authorize this screen. An old browser
  // session or a user-supplied URL parameter cannot select the recovery flow.
  let recoveredToken: string | undefined;
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") recoveredToken = session?.access_token;
  });
  try {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return { kind: authServiceUnavailable(error) ? "unavailable" : "invalid" };
    if (!data.session) return { kind: "invalid" };
    if (data.session.access_token === recoveredToken) {
      return { kind: "recovery", userId: data.session.user.id };
    }
    return { kind: "signed_in", userId: data.session.user.id };
  } catch {
    return { kind: "unavailable" };
  } finally {
    subscription.unsubscribe();
  }
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const exchange = useRef<Promise<CallbackResult> | null>(null);
  const [result, setResult] = useState<CallbackResult>();

  useEffect(() => {
    let cancelled = false;
    exchange.current ??= completeCallback();
    void exchange.current.then((outcome) => {
      if (cancelled) return;
      if (outcome.kind === "signed_in") router.replace(billingContinuation(consumeBillingPlan(outcome.userId)));
      else setResult(outcome);
    });
    return () => { cancelled = true; };
  }, [router]);

  if (result?.kind === "recovery") return <UpdatePasswordForm userId={result.userId} />;

  return (
    <main className="mx-auto max-w-lg px-6 py-20 text-white" aria-live="polite">
      <h1 className="text-2xl font-semibold">{result ? "Unable to finish sign-in" : "Completing sign-in…"}</h1>
      {result && (
        <>
          <p className="mt-4 text-gray-300">
            {result.kind === "unavailable" ? AUTH_UNAVAILABLE
              : "This link is invalid, expired, or was opened in a different browser. If your email was confirmed, you can sign in with your password."}
          </p>
          <div className="mt-6 flex flex-wrap gap-5">
            <Link href="/login" className="text-violet-300">Back to sign-in</Link>
            <Link href="/reset-password" className="text-violet-300">Request a password reset</Link>
          </div>
        </>
      )}
    </main>
  );
}
