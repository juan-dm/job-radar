/**
 * The one place that makes a Supabase client with the secret key.
 * Used by `npm run crawl` (scripts/crawl.ts), `npm run load-companies`
 * (scripts/load-companies.ts), `npm run extract` (scripts/extract.ts) and
 * the scheduled crawl and extraction functions (app/api/crawl/route.ts,
 * app/api/extract/route.ts).
 *
 * The secret key skips Row Level Security, so it can read and write every
 * table. It must never get the NEXT_PUBLIC_ prefix, never reach browser
 * code, and never be printed.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireEnv } from "./env";

export function createAdminClient(): SupabaseClient {
  return createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SECRET_KEY"), {
    // No browser session to keep on a server or in a script, so turn that off.
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
