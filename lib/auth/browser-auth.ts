import { isAuthRetryableFetchError, type AuthError } from "@supabase/supabase-js";

export const AUTH_UNAVAILABLE = "The sign-in service is temporarily unavailable. Please try again.";
export const LOCAL_APP_ORIGIN = "http://localhost:3000";
export const LOCAL_ORIGIN_MESSAGE = "Open SaaSScout at localhost:3000 to continue.";

export function authCallbackUrl() {
  const origin = window.location.origin;
  if (origin === "http://127.0.0.1:3000") return null;
  return new URL("/auth/callback", origin).href;
}

export function authServiceUnavailable(error: AuthError) {
  return isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500;
}
