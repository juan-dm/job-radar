/**
 * For proxy.ts: does this address name a page that exists? Reads a slim copy
 * of the public view (only the columns that decide an address) and keeps it
 * in memory for a minute per server instance, so most requests cost nothing.
 * Uses the same rules as the pages and the sitemap (lib/public/paths.ts).
 */
import { readAll } from "../crawler/store";
import { createPublicClient } from "../supabase-public";
import type { PublicJob } from "./jobs";
import { pathExists, shownJobs } from "./paths";

const TTL_MS = 60_000;
const COLUMNS = "id, level, role_family, cities, company_slug, deadline";

let cached: { at: number; jobs: PublicJob[] } | null = null;
let inFlight: Promise<PublicJob[]> | null = null;

async function load(): Promise<PublicJob[]> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.jobs;
  inFlight ??= (async () => {
    const db = createPublicClient();
    const rows = await readAll<PublicJob>("reading public_jobs for the 404 check", (from, to) =>
      db.from("public_jobs").select(COLUMNS).order("id").range(from, to),
    );
    const jobs = shownJobs(rows, new Date().toISOString().slice(0, 10));
    cached = { at: Date.now(), jobs };
    return jobs;
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/** True if the page exists. If the database can't be read, returns true: the page itself then decides. */
export async function pageExists(pathname: string): Promise<boolean> {
  try {
    return pathExists(pathname, await load());
  } catch (error) {
    console.error("404 check skipped:", error instanceof Error ? error.message : error);
    return true;
  }
}
