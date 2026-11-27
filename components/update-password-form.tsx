"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { supabase } from "@/app/supabase";
import { AUTH_UNAVAILABLE, authServiceUnavailable } from "@/lib/auth/browser-auth";

export default function UpdatePasswordForm({ userId }: { userId: string }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [updated, setUpdated] = useState(false);

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();

    if (loading || updated) return;
    setMessage("");

    if (password !== confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError && authServiceUnavailable(sessionError)) {
        setMessage(AUTH_UNAVAILABLE);
        return;
      }
      if (session?.user.id !== userId) {
        setMessage("Your recovery session ended. Request a new reset link.");
        return;
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (!error) {
        setPassword("");
        setConfirmPassword("");
        setUpdated(true);
        setMessage("Password updated successfully.");
      } else if (error.code === "weak_password") {
        setMessage("Choose a stronger password and try again.");
      } else if (error.code === "same_password") {
        setMessage("Choose a password you haven’t used for this account.");
      } else if (authServiceUnavailable(error)) {
        setMessage(AUTH_UNAVAILABLE);
      } else {
        setMessage("Your password could not be updated. Request a new reset link.");
      }
    } catch {
      setMessage(AUTH_UNAVAILABLE);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#050816] text-white">
      <div className="mx-auto flex min-h-screen max-w-7xl items-center justify-center px-6 py-12">
        <div className="w-full max-w-md rounded-[2rem] border border-white/10 bg-[#0B1020] p-8 shadow-2xl md:p-10">
          <Image
            src="/brand/logo-main.png"
            alt="SaaSScout"
            width={180}
            height={50}
            className="h-10 w-auto"
          />

          <Link
            href="/login"
            className="mt-8 inline-block text-sm text-gray-400 hover:text-white"
          >
            ← Back to login
          </Link>

          <h1 className="mt-8 text-3xl font-bold">
            Create a new password
          </h1>

          <p className="mt-3 text-gray-400">
            Choose a secure password for your SaaSScout account.
          </p>

          {!updated && <form onSubmit={handleUpdatePassword} className="mt-8 space-y-4">
            <label htmlFor="new-password" className="block text-sm text-gray-300">New password</label>
            <input
              id="new-password"
              autoComplete="new-password"
              type="password"
              required
              minLength={6}
              placeholder="New password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition focus:border-violet-400 focus-visible:ring-2 focus-visible:ring-violet-400"
            />

            <label htmlFor="confirm-password" className="block text-sm text-gray-300">Confirm new password</label>
            <input
              id="confirm-password"
              autoComplete="new-password"
              type="password"
              required
              minLength={6}
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition focus:border-violet-400 focus-visible:ring-2 focus-visible:ring-violet-400"
            />

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-violet-600 px-5 py-3 font-semibold shadow-lg shadow-violet-600/30 transition hover:bg-violet-500 disabled:opacity-60"
            >
              {loading ? "Updating..." : "Update password"}
            </button>
          </form>}

          {message && (
            <div role="status" className="mt-5 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-gray-300">
              {message}
            </div>
          )}
          {updated && <Link href="/dashboard" className="mt-5 inline-block text-violet-300">Continue to Dashboard</Link>}
        </div>
      </div>
    </main>
  );
}
