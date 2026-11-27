import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "placeholder-key";

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { flowType: "pkce", detectSessionInUrl: false },
});

export async function isGoogleAuthAvailable() {
  const response = await fetch(new URL("auth/v1/settings", `${supabaseUrl.replace(/\/$/, "")}/`), {
    headers: { apikey: supabaseKey },
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return false;
  const settings = await response.json();
  return settings.external?.google === true;
}
