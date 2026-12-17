/**
 * The scheduled AI extraction (build plan step 4c). Vercel Schedules calls
 * this every 3 hours at :30 Pacific time (vercel.json, schedule "extract"),
 * so the day's first run comes 30 minutes after Gemini's free tier resets
 * its daily limit (midnight Pacific, 09:00 CET). Each run reads the jobs
 * the keyword screen passes that haven't been read yet, and logs its
 * requests, tokens and cost in extraction_runs (lib/extract/run.ts).
 * `npm run extract` runs the same code from your own machine.
 *
 * Private: the `schedule/v1beta` trigger in vercel.json means only
 * Vercel's scheduler can call this function; it has no public URL (as
 * app/api/crawl/route.ts).
 *
 * The prompt files are read from disk, so next.config.ts adds them to
 * this function's files (outputFileTracingIncludes).
 */
import { handleSchedule } from "@vercel/schedules";
import { runExtraction } from "@/lib/extract/run";
import { createAdminClient } from "@/lib/supabase-admin";

// Vercel stops the function after this many seconds: the most Hobby allows.
export const maxDuration = 300;

// Stop starting new jobs after 4 minutes. At one request every 4 s that's
// about 60 requests (retries included), so 8 runs a day come to about 480
// of the free tier's 500. If they reach 500, the limiter stops the run
// cleanly (stop_reason daily_limit) and the next day's runs carry on.
const BUDGET_MS = 4 * 60_000;

// No wait or request may run past 270 s, so a slow answer or a retry
// can't reach Vercel's 300 s stop. The last 30 s are for the run's final
// write to extraction_runs. A job cut off here is read in the next run.
const HARD_LIMIT_MS = 270_000;

// A crash (database down, missing key, missing prompt file) throws out of
// here: handleSchedule lets it through, so the run shows as failed (500)
// in Vercel's schedule history. A job the model can't answer doesn't: it
// gets an error row in job_extractions and the run goes on.
export const POST = handleSchedule(async ({ executionId }) => {
  const summary = await runExtraction(createAdminClient(), {
    trigger: "schedule",
    executionId,
    budgetMs: BUDGET_MS,
    hardLimitMs: HARD_LIMIT_MS,
    log: console.log,
  });

  if (!summary) return; // runExtraction already logged why it didn't run
  console.log(
    `Extraction run ${summary.runId} done. Stopped early: ${summary.stopReason ?? "no"}. ` +
      `Jobs read: ${summary.jobsDone}, failed: ${summary.jobsFailed}, postponed: ${summary.jobsPostponed} ` +
      `(${summary.toRead} were waiting). Requests: ${summary.requests}. Cost: $${summary.costUsd.toFixed(4)} ` +
      `(paid tier: $${summary.listCostUsd.toFixed(4)}).`,
  );
});
