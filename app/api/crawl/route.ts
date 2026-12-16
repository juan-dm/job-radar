/**
 * The scheduled crawl. Vercel Schedules calls this every 30 minutes
 * (vercel.json, schedule "crawl"). Each call crawls the boards that are
 * due: not read in the last 20 hours, and not tried in the last 2 hours
 * (lib/crawler/due.ts). So every board is read about once a day.
 * `npm run crawl` runs the same code from your own machine.
 *
 * Private: the `schedule/v1beta` trigger in vercel.json means only
 * Vercel's scheduler can call this function; it has no public URL.
 * handleSchedule only reads the scheduler's headers (any request could
 * send those), so it isn't what keeps others out.
 */
import { handleSchedule } from "@vercel/schedules";
import { runCrawl } from "@/lib/crawler/crawl";
import { createAdminClient } from "@/lib/supabase-admin";

// Vercel stops the function after this many seconds: the most Hobby allows.
export const maxDuration = 300;

// Stop starting new boards after 4 minutes. The minute left over is for
// the board in progress and the run's final write to crawl_runs. Boards
// not started stay due, so the next run (30 minutes later) takes them.
const BUDGET_MS = 4 * 60_000;

// A crash (database down, missing key) throws out of here: handleSchedule
// lets it through, so the run shows as failed (500) in Vercel's schedule
// history. A single failing board doesn't: runCrawl records it and goes on.
export const POST = handleSchedule(async ({ executionId }) => {
  const started = Date.now();
  const summary = await runCrawl(createAdminClient(), {
    trigger: "schedule",
    executionId,
    budgetMs: BUDGET_MS,
    log: console.log,
  });

  if (!summary.ran) return; // runCrawl already logged that this run was a repeat
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(
    `Crawl done in ${seconds} s: ${summary.boards_done} boards crawled, ${summary.boards_failed} failed, ` +
      `${summary.boards_left} left for the next run. Jobs: ${summary.jobs_new} new, ${summary.jobs_updated} changed, ` +
      `${summary.jobs_reopened} reopened, ${summary.jobs_closed} closed.`,
  );
});
