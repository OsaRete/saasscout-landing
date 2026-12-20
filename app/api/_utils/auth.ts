import { createClient } from "@supabase/supabase-js";

export class AuthError extends Error {
  status = 401;

  constructor(message = "Unauthorized", status = 401) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

async function authenticatedIdentity(req: Request) {
  const authHeader = req.headers.get("authorization");

  if (!authHeader?.startsWith("Bearer ")) {
    throw new AuthError();
  }

  const token = authHeader.slice("Bearer ".length).trim();

  if (!token) {
    throw new AuthError();
  }

  const supabase = authenticatedDataClient(token);

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(token);

  // Auth uses status 0 for transport failures.
  if (error && (error.status === 0 || (error.status ?? 0) >= 500)) {
    throw new AuthError("Identity could not be verified.", 503);
  }
  if (error || !user) {
    throw new AuthError();
  }

  return { user, supabase };
}

export async function requireVerifiedIdentity(req: Request) {
  const { user } = await authenticatedIdentity(req);
  if (!user.email_confirmed_at) throw new AuthError("Verify your email to manage renewal.", 403);
  return user;
}

export async function requireUser(req: Request) {
  const { user, supabase } = await authenticatedIdentity(req);
  // The JWT establishes identity, never Beta authority. Recheck the persisted
  // membership on every protected request, including OAuth and existing sessions.
  let admission;
  try {
    admission = await supabase.rpc("application_beta_access");
  } catch {
    throw new AuthError("Beta access could not be verified.", 503);
  }
  if (admission.error || typeof admission.data !== "boolean") {
    throw new AuthError("Beta access could not be verified.", 503);
  }
  if (admission.data !== true) {
    throw new AuthError("A verified, active Beta account is required.", 403);
  }

  return user;
}

export function authenticatedDataClient(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase public client is not configured.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}
