"use client";

import Image from "next/image";
import { useState } from "react";
import { isGoogleAuthAvailable, supabase } from "@/app/supabase";
import {
  AUTH_UNAVAILABLE,
  LOCAL_APP_ORIGIN,
  LOCAL_ORIGIN_MESSAGE,
  authCallbackUrl,
  authServiceUnavailable,
  billingContinuation,
  rememberBillingPlan,
} from "@/lib/auth/browser-auth";
import type { PublicBetaStatus } from "@/lib/auth/public-beta";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { planNames, type PaidPlan } from "@/lib/billing/types";

export default function PasswordAuthForm({
  mode,
  betaStatus,
  sessionExpired = false,
  billingPlan,
}: {
  mode: "login" | "signup";
  betaStatus?: PublicBetaStatus;
  sessionExpired?: boolean;
  billingPlan?: PaidPlan;
}) {
  const router = useRouter();
  const signup = mode === "signup";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(sessionExpired ? "Your session expired. Sign in again to continue." : "");

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setMessage("");

    try {
      const credentials = { email: email.trim().toLowerCase(), password };
      if (signup) {
        const redirectTo = authCallbackUrl();
        if (!redirectTo) {
          setMessage(LOCAL_ORIGIN_MESSAGE);
          return;
        }
        rememberBillingPlan();
        const { data, error } = await supabase.auth.signUp({
          ...credentials,
          options: { emailRedirectTo: redirectTo },
        });

        if (data.session) {
          rememberBillingPlan();
          router.replace(billingContinuation(billingPlan));
        }
        else if (!error || ["user_already_exists", "email_exists", "over_email_send_rate_limit"].includes(error.code ?? "")) {
          if (!error && data.user) rememberBillingPlan(billingPlan, data.user.id);
          setPassword("");
          setMessage("Check your inbox for a confirmation link and open it in this browser. If you’ve already confirmed your email, sign in.");
        } else if (error.code === "weak_password") {
          setMessage("Choose a stronger password and try again.");
        } else if (error.status === 429) {
          setMessage("Too many attempts. Please wait and try again.");
        } else {
          setMessage(AUTH_UNAVAILABLE);
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword(credentials);
        if (!error) {
          rememberBillingPlan();
          router.replace(billingContinuation(billingPlan));
        }
        else if (error.code === "email_not_confirmed") setMessage("Verify your email before signing in. Check your inbox for the confirmation link.");
        else if (error.status === 429) setMessage("Too many attempts. Please wait and try again.");
        else if (authServiceUnavailable(error)) setMessage(AUTH_UNAVAILABLE);
        else setMessage("The email or password is incorrect, or sign-in is unavailable for this account.");
      }
    } catch {
      setMessage(AUTH_UNAVAILABLE);
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    if (loading) return;
    setLoading(true);
    setMessage("");

    try {
      const redirectTo = authCallbackUrl();
      if (!redirectTo) {
        setMessage(LOCAL_ORIGIN_MESSAGE);
        return;
      }
      if (await isGoogleAuthAvailable()) {
        rememberBillingPlan(billingPlan);
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo },
        });
        if (!error) return;
      }
      setMessage("Google sign-in is unavailable. Continue with email below.");
    } catch {
      setMessage("Google sign-in is unavailable. Continue with email below.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#050816] text-white">
      <div className="mx-auto flex min-h-screen max-w-7xl items-center justify-center px-6 py-12">
        <div className="grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/10 bg-[#0B1020] shadow-2xl md:grid-cols-2">
          <div className="hidden bg-gradient-to-br from-violet-600/30 to-cyan-500/10 p-10 md:block">
            <Image
              src="/brand/logo-main.png"
              alt="SaaSScout"
              width={180}
              height={50}
              className="h-10 w-auto"
            />

            <div className="mt-20">
              <p className="text-sm uppercase tracking-widest text-violet-200">
                Founder Intelligence
              </p>

              <h1 className="mt-4 text-4xl font-bold leading-tight">
                Find real problems before you build.
              </h1>

              <p className="mt-6 text-gray-300">
                Access your SaaSScout dashboard, scan markets, and evaluate
                opportunities from real market pain.
              </p>
            </div>
          </div>

          <div className="p-8 md:p-10">
            <Link href="/" className="text-sm text-gray-400 hover:text-white">
              ← Back to landing
            </Link>

            <h1 className="mt-10 text-3xl font-bold">
              {mode === "login" ? "Welcome back" : "Create your account"}
            </h1>

            <p className="mt-3 text-gray-400">
              {!signup
                ? "Sign in to continue to SaaSScout."
                : betaStatus === "open"
                  ? "Create a Free account. If email confirmation is required, follow the link in your inbox."
                  : betaStatus === "closed"
                    ? "Public Beta is currently closed. You can create an account, and you’ll need an active invitation to enter the workspace."
                    : "Beta availability is temporarily unavailable. You can create an account and check access after signing in."}
            </p>

            {billingPlan && <p className="mt-3 text-sm text-violet-200">Review the {planNames[billingPlan]} plan in Billing after signing in.</p>}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="mt-8 w-full rounded-xl border border-white/10 bg-white/[0.04] px-5 py-3 font-semibold text-white transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Please wait..." : "Continue with Google"}
            </button>

            <div className="my-6 flex items-center gap-4">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-xs text-gray-500">or</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <form onSubmit={handleAuth} className="space-y-4">
              <label htmlFor="auth-email" className="block text-sm text-gray-300">Email address</label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition focus:border-violet-400 focus-visible:ring-2 focus-visible:ring-violet-400"
              />

              <label htmlFor="auth-password" className="block text-sm text-gray-300">Password</label>
              <input
                id="auth-password"
                type="password"
                autoComplete={signup ? "new-password" : "current-password"}
                required
                minLength={signup ? 6 : undefined}
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition focus:border-violet-400 focus-visible:ring-2 focus-visible:ring-violet-400"
              />

              {mode === "login" && (
                <div className="text-right">
                  <Link
                    href="/reset-password"
                    className="text-sm text-violet-300 hover:text-violet-200"
                  >
                    Forgot password?
                  </Link>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-violet-600 px-5 py-3 font-semibold shadow-lg shadow-violet-600/30 transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? "Please wait..." : signup ? "Create account" : "Sign in"}
              </button>
            </form>

            {message && (
              <div role="status" className="mt-5 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-gray-300">
                {message === LOCAL_ORIGIN_MESSAGE
                  ? <a href={`${LOCAL_APP_ORIGIN}/${signup ? "register" : "login"}`} className="text-violet-300 underline">{message}</a>
                  : message}
              </div>
            )}

            <Link
              href={`${signup ? "/login" : "/register"}${billingPlan ? `?plan=${billingPlan}` : ""}`}
              className="mt-6 inline-block text-sm text-violet-300 hover:text-violet-200"
            >
              {signup ? "Already have an account? Sign in" : "Don’t have an account? Create one"}
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
