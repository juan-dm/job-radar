/**
 * A Supabase client with the public (publishable) key, for the public pages.
 * It can only read what row level security and the column grants allow:
 * the `public_jobs` view, `companies` and the answer columns of
 * `job_extractions` (supabase/migrations/20261219170000_create_public_jobs_view.sql).
 * It never sees job descriptions. Safe on a server; the key is public anyway.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireEnv } from "./env";

export function createPublicClient(): SupabaseClient {
  return createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
