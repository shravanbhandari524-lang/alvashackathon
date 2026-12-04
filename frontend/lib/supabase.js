import { createClient } from "@supabase/supabase-js";
import { ApiError } from "./errors.js";

let browserClient = null;

export function isSupabaseConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/** Return the singleton browser Supabase client configured for PKCE Auth. */
export function getSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

  if (!url || !anonKey) {
    throw new ApiError(
      "AUTH_NOT_CONFIGURED",
      "Supabase Auth is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in frontend/.env.local.",
      503
    );
  }

  if (!browserClient) {
    browserClient = createClient(url, anonKey, {
      auth: {
        flowType: "pkce",
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }

  return browserClient;
}

/** Resolve the current Supabase access token JWT in the browser, or null. */
export async function getCurrentAccessToken() {
  if (typeof window === "undefined" || !isSupabaseConfigured()) {
    return null;
  }
  try {
    const client = getSupabaseBrowserClient();
    const { data } = await client.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}
