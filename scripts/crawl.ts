/**
 * Runs the crawler from your own machine, with the same code the
 * scheduled function will use.
 *
 * Run: npm run crawl                       (every board that's due)
 *      npm run crawl -- --company <slug>   (one company, due or not)
 *      npm run crawl -- --all              (every board, due or not: after a reader changed)
 *      npm run crawl -- --minutes 4        (stop starting boards after 4 minutes)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.
 * The secret key skips Row Level Security, so it's only read here and
 * never printed.
 */
import { loadEnvFile } from "node:process";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { runCrawl } from "../lib/crawler/crawl";
import { requireEnv } from "../lib/env";

async function main() {
  const { values } = parseArgs({
    options: { company: { type: "string" }, all: { type: "boolean" }, minutes: { type: "string" } },
  });
  if (values.all && values.company !== undefined) throw new Error("use --all or --company, not both");
  const minutes = values.minutes === undefined ? undefined : Number(values.minutes);
  if (minutes !== undefined && !(minutes > 0)) throw new Error(`--minutes must be a number above 0, not "${values.minutes}"`);

  loadEnvFile(".env.local");
  const db = createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SECRET_KEY"), {
    // A script has no browser session to keep, so turn that off.
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const started = Date.now();
  const summary = await runCrawl(db, {
    trigger: "manual",
    onlySlug: values.company,
    all: values.all,
    budgetMs: minutes === undefined ? undefined : minutes * 60_000,
    log: console.log,
  });

  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(
    `\nDone in ${seconds} s: ${summary.boards_done} boards crawled, ${summary.boards_failed} failed` +
      (summary.boards_left ? `, ${summary.boards_left} left for later` : "") +
      `.\nJobs: ${summary.jobs_new} new, ${summary.jobs_updated} changed, ${summary.jobs_reopened} reopened, ` +
      `${summary.jobs_closed} closed, ${summary.jobs_skipped} skipped.`,
  );
  if (summary.descriptions_failed) console.log(`Descriptions that failed to load: ${summary.descriptions_failed}`);
  if (summary.failures.length > 0) {
    console.log(`\nFailed boards:`);
    for (const failure of summary.failures) console.log(`  - ${failure}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
