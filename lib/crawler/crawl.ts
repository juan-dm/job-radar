/**
 * One crawl run: picks the boards that are due, and for each one reads
 * the feed, compares it with the stored jobs and writes the differences.
 * Used by `npm run crawl` (scripts/crawl.ts) and by the scheduled
 * function on Vercel (app/api/crawl/route.ts).
 *
 * A board that fails (feed error, database error) is recorded in
 * crawl_state and skipped; the run goes on with the next board. Its jobs
 * stay as they were, and it's tried again after RETRY_AFTER_MS.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanText, diffBoard, needsDescription } from "./diff";
import { dueBoards, isCrawlable, type Company } from "./due";
import { politeFetcher } from "./fetch";
import { READERS } from "./readers";
import {
  applyDiff,
  claimBoard,
  failBoard,
  finishBoard,
  finishRun,
  loadBoards,
  loadStoredJobs,
  startRun,
  type RunCounts,
} from "./store";
import type { Get } from "./types";

export type CrawlOptions = {
  trigger: "schedule" | "manual";
  /** The scheduler's ID for this run; the same ID never runs twice. */
  executionId?: string;
  /** Stop starting new boards after this long (ms). No limit if left out. */
  budgetMs?: number;
  /** Crawl only this company (by slug), whether it's due or not. */
  onlySlug?: string;
  /** Crawl every crawlable board, due or not (e.g. after a reader changed). */
  all?: boolean;
  /** Where progress lines go (console.log in the script). */
  log?: (line: string) => void;
};

export type CrawlSummary = RunCounts & {
  /** False if this execution ID had already run, so nothing was done. */
  ran: boolean;
  /** Boards due but not started because the time budget ran out. */
  boards_left: number;
  jobs_skipped: number;
  descriptions_failed: number;
  failures: string[];
};

const hasReader = (ats: string) => Object.hasOwn(READERS, ats);

/** After this many description fetches fail in a row, the board is left alone until its next crawl. */
const MAX_FAILURES_IN_A_ROW = 5;

/** An error as one short line: Supabase's details can hold a whole job row. */
function shortMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.length > 300 ? `${message.slice(0, 300)}…` : message;
}

/** What one board added to the run's counts. */
type BoardResult = {
  jobs_new: number;
  jobs_updated: number;
  jobs_reopened: number;
  jobs_closed: number;
  jobs_skipped: number;
  descriptions_failed: number;
};

/**
 * Reads one board and writes its differences. Throws on any failure.
 * `deadline` (a time in ms) stops description fetches when the run's
 * time budget is up.
 */
async function crawlBoard(
  db: SupabaseClient,
  company: Company,
  emptyCrawlsBefore: number,
  get: Get,
  deadline: number,
): Promise<BoardResult> {
  const reader = READERS[company.ats];
  const boardId = company.ats_board_id!; // isCrawlable checked it

  await claimBoard(db, company.id);
  const feed = await reader.listJobs(boardId, get);
  const stored = await loadStoredJobs(db, company.id);

  // Jobs the list gave no description for: fetch the ones we want, one at a time.
  // A job whose fetch fails or doesn't happen keeps a null description,
  // and the board's next crawl tries again. Fetching stops when the time
  // budget is up, or after a few failures in a row (the system is
  // probably down or limiting us, so more requests would only add load).
  let descriptionsFailed = 0;
  if (reader.fetchDescription) {
    let failuresInARow = 0;
    for (const job of needsDescription(stored, feed)) {
      if (Date.now() > deadline || failuresInARow >= MAX_FAILURES_IN_A_ROW) break;
      try {
        job.description = cleanText(await reader.fetchDescription(boardId, job, get));
        failuresInARow = 0;
      } catch {
        descriptionsFailed++;
        failuresInARow++;
      }
    }
  }

  const diff = diffBoard(stored, feed, {
    emptyCrawlsBefore,
    listHasDescriptions: !reader.fetchDescription,
  });
  await applyDiff(db, company.id, diff);
  await finishBoard(db, company.id, diff.emptyCrawls);

  return {
    jobs_new: diff.inserts.length,
    jobs_updated: diff.updates.length,
    jobs_reopened: diff.reopens.length,
    jobs_closed: diff.closes.length,
    jobs_skipped: diff.skipped,
    descriptions_failed: descriptionsFailed,
  };
}

export async function runCrawl(db: SupabaseClient, options: CrawlOptions): Promise<CrawlSummary> {
  const log = options.log ?? (() => {});
  const summary: CrawlSummary = {
    ran: false,
    boards_done: 0,
    boards_failed: 0,
    boards_left: 0,
    jobs_new: 0,
    jobs_updated: 0,
    jobs_reopened: 0,
    jobs_closed: 0,
    jobs_skipped: 0,
    descriptions_failed: 0,
    failures: [],
  };

  const runId = await startRun(db, options.trigger, options.executionId ?? null);
  if (runId === null) {
    log(`Run ${options.executionId} already ran; nothing to do.`);
    return summary;
  }
  summary.ran = true;
  const counts = (): RunCounts => ({
    boards_done: summary.boards_done,
    boards_failed: summary.boards_failed,
    jobs_new: summary.jobs_new,
    jobs_updated: summary.jobs_updated,
    jobs_reopened: summary.jobs_reopened,
    jobs_closed: summary.jobs_closed,
  });

  try {
    const { companies, states } = await loadBoards(db);
    let boards: Company[];
    if (options.onlySlug !== undefined) {
      boards = companies.filter((company) => company.slug === options.onlySlug && isCrawlable(company, hasReader));
    } else if (options.all) {
      boards = companies.filter((company) => isCrawlable(company, hasReader));
    } else {
      boards = dueBoards(companies, states, hasReader, Date.now());
    }
    if (options.onlySlug !== undefined && boards.length === 0) {
      throw new Error(`no crawlable company with slug "${options.onlySlug}" (verified board on a system we read)`);
    }
    const emptyCrawls = new Map(states.map((state) => [state.company_id, state.empty_crawls]));
    log(`${boards.length} board(s) to crawl.`);

    // One polite fetcher for the whole run, so its gaps cover every board.
    const polite = politeFetcher();
    const deadline = Date.now() + (options.budgetMs ?? Infinity);

    for (const [index, company] of boards.entries()) {
      if (Date.now() > deadline) {
        summary.boards_left = boards.length - index;
        log(`Time budget used up; ${summary.boards_left} board(s) left for the next run.`);
        break;
      }
      const where = `${company.ats}/${company.ats_board_id}`;
      try {
        const result = await crawlBoard(db, company, emptyCrawls.get(company.id) ?? 0, polite(company.ats), deadline);
        summary.boards_done++;
        summary.jobs_new += result.jobs_new;
        summary.jobs_updated += result.jobs_updated;
        summary.jobs_reopened += result.jobs_reopened;
        summary.jobs_closed += result.jobs_closed;
        summary.jobs_skipped += result.jobs_skipped;
        summary.descriptions_failed += result.descriptions_failed;
        log(
          `${company.name} (${where}): ${result.jobs_new} new, ${result.jobs_updated} changed, ` +
            `${result.jobs_reopened} reopened, ${result.jobs_closed} closed` +
            (result.jobs_skipped ? `, ${result.jobs_skipped} skipped` : "") +
            (result.descriptions_failed ? `, ${result.descriptions_failed} descriptions failed` : ""),
        );
      } catch (err) {
        const message = shortMessage(err);
        summary.boards_failed++;
        summary.failures.push(`${company.name} (${where}): ${message}`);
        log(`${company.name} (${where}): FAILED ${message}`);
        await failBoard(db, company.id, message);
      }
    }

    await finishRun(db, runId, counts(), null);
    return summary;
  } catch (err) {
    // Something outside a single board failed (e.g. the database is down).
    await finishRun(db, runId, counts(), shortMessage(err)).catch(() => {});
    throw err;
  }
}
