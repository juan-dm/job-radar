/**
 * The public pages' reads. Each one is cached for a few minutes
 * (`use cache`, Next.js Cache Components: node_modules/next/dist/docs/01-app/
 * 01-getting-started/08-caching.md), so a page view doesn't hit the database
 * and the crawl's changes show up within minutes. The pages then filter and
 * count in memory (lib/public/jobs.ts): a few hundred rows, not worth a
 * query per filter.
 */
import { cacheLife } from "next/cache";
import { readAll } from "../crawler/store";
import { createPublicClient } from "../supabase-public";
import { notExpired, type PublicJob } from "./jobs";

/**
 * Every open job in our five countries with a usable answer (the public_jobs
 * view), minus jobs whose deadline has passed: they are dropped here, once,
 * so every page's count and list agree.
 */
export async function getPublicJobs(): Promise<PublicJob[]> {
  "use cache";
  cacheLife("minutes");
  const db = createPublicClient();
  const jobs = await readAll<PublicJob>("reading public_jobs", (from, to) =>
    db.from("public_jobs").select("*").order("id").range(from, to),
  );
  return notExpired(jobs, new Date().toISOString().slice(0, 10));
}

export type PublicCompany = {
  id: number;
  name: string;
  slug: string;
  website: string | null;
  category: string | null;
  countries: string[];
};

/** One company by its URL slug, or null. Only the columns a page shows (not `notes`). */
export async function getCompany(slug: string): Promise<PublicCompany | null> {
  "use cache";
  cacheLife("minutes");
  const { data, error } = await createPublicClient()
    .from("companies")
    .select("id, name, slug, website, category, countries")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`reading the company: ${error.message}`);
  return (data as PublicCompany | null) ?? null;
}
