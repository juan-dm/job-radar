/**
 * Checks every company's job-board ID against the board's public feed,
 * then writes the results back into data/companies.csv.
 *
 * Run: npx tsx scripts/check-boards.ts
 *
 * For each company on a supported job-board system (ats), it asks that
 * system's public API for the board's open jobs once, then sets:
 * - board_job_count: open jobs found (blank if the board doesn't exist)
 * - board_verified_at: time of the check, only when the board had jobs
 *
 * A board with 0 jobs is never marked verified: SmartRecruiters answers
 * "200 OK, 0 jobs" even for companies that don't exist, so 0 can't tell
 * a real board from a wrong ID. Those rows are listed for a manual check.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";

const CSV_PATH = "data/companies.csv";
// Tells board owners who is calling and where to find out more.
const USER_AGENT = "JobRadarBot/0.1 (+https://github.com/juan-dm/job-radar)";
// Pause after each board so we never send bursts of requests.
const DELAY_MS = 1000;
const TIMEOUT_MS = 15_000;

// Same names as the columns of the companies table, so the step 2c load
// script can copy rows across. countries is stored as "GB|DE" here;
// the loader turns it into a Postgres array.
const COLUMNS = [
  "name",
  "slug",
  "website",
  "category",
  "countries",
  "ats",
  "ats_board_id",
  "board_verified_at",
  "board_job_count",
  "source",
  "notes",
] as const;
type Row = Record<(typeof COLUMNS)[number], string>;

type Board = {
  // Public URLs that list a board's jobs, tried in order until one isn't a 404.
  urls: (id: string) => string[];
  // Reads the number of open jobs out of the JSON answer.
  countJobs: (body: unknown) => number;
};

// Throws if the API answered with something other than a list,
// so a changed API shows up as an error instead of a wrong count.
function lengthOf(list: unknown): number {
  if (!Array.isArray(list)) throw new Error("unexpected response shape");
  return list.length;
}

const BOARDS: Record<string, Board> = {
  greenhouse: {
    urls: (id) => [`https://boards-api.greenhouse.io/v1/boards/${id}/jobs`],
    countJobs: (body) => lengthOf((body as { jobs?: unknown }).jobs),
  },
  lever: {
    // Lever hosts some companies on a separate EU instance.
    urls: (id) => [
      `https://api.lever.co/v0/postings/${id}?mode=json`,
      `https://api.eu.lever.co/v0/postings/${id}?mode=json`,
    ],
    countJobs: (body) => lengthOf(body),
  },
  ashby: {
    urls: (id) => [`https://api.ashbyhq.com/posting-api/job-board/${id}`],
    countJobs: (body) => lengthOf((body as { jobs?: unknown }).jobs),
  },
  workable: {
    urls: (id) => [`https://apply.workable.com/api/v1/widget/accounts/${id}`],
    countJobs: (body) => lengthOf((body as { jobs?: unknown }).jobs),
  },
  smartrecruiters: {
    // limit=1: we only need the total, not the postings themselves.
    urls: (id) => [`https://api.smartrecruiters.com/v1/companies/${id}/postings?limit=1`],
    countJobs: (body) => {
      const total = (body as { totalFound?: unknown }).totalFound;
      if (typeof total !== "number") throw new Error("unexpected response shape");
      return total;
    },
  },
};

// Allowed in the database, but their public feeds aren't confirmed yet
// (build plan, check 2). Skipped until then.
const NOT_CHECKABLE_YET = new Set(["personio", "recruitee", "teamtailor"]);

type Result =
  | { status: "ok"; jobCount: number }
  | { status: "zero_jobs"; jobCount: number }
  | { status: "not_found" }
  | { status: "error"; message: string };

async function checkBoard(board: Board, id: string): Promise<Result> {
  try {
    const urls = board.urls(encodeURIComponent(id));
    for (const [i, url] of urls.entries()) {
      if (i > 0) await sleep(DELAY_MS); // e.g. before Lever's EU fallback
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 404) continue;
      if (!res.ok) return { status: "error", message: `HTTP ${res.status}` };
      const jobCount = board.countJobs(await res.json());
      return { status: jobCount > 0 ? "ok" : "zero_jobs", jobCount };
    }
    return { status: "not_found" };
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

async function main() {
  const rows: Row[] = parse(readFileSync(CSV_PATH, "utf8"), {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
  const header = Object.keys(rows[0] ?? {});
  const missing = COLUMNS.filter((column) => !header.includes(column));
  if (missing.length > 0) throw new Error(`${CSV_PATH} is missing columns: ${missing.join(", ")}`);

  // Saved after every board, so stopping halfway (Ctrl-C, crash) keeps
  // the results so far.
  const save = () => writeFileSync(CSV_PATH, stringify(rows, { header: true, columns: [...COLUMNS] }));

  const counts: Record<Result["status"], number> = { ok: 0, zero_jobs: 0, not_found: 0, error: 0 };
  const problems: string[] = [];
  const unknownAts: Row[] = [];
  const notCheckable: Row[] = [];
  const started = Date.now();

  for (const row of rows) {
    if (row.ats === "unknown") {
      unknownAts.push(row);
      continue;
    }
    if (NOT_CHECKABLE_YET.has(row.ats)) {
      notCheckable.push(row);
      continue;
    }
    const board = BOARDS[row.ats];
    if (!board || !row.ats_board_id) {
      counts.error++;
      problems.push(`${row.name}: invalid ats "${row.ats}" or missing ats_board_id`);
      continue;
    }

    const result = await checkBoard(board, row.ats_board_id);
    counts[result.status]++;
    const where = `${row.ats}/${row.ats_board_id}`;

    if (result.status === "ok") {
      row.board_job_count = String(result.jobCount);
      row.board_verified_at = new Date().toISOString();
    } else if (result.status === "zero_jobs") {
      row.board_job_count = "0";
      row.board_verified_at = "";
      problems.push(`${row.name}: 0 jobs on ${where}. Real board with no openings, or wrong ID? Check by hand.`);
    } else if (result.status === "not_found") {
      row.board_job_count = "";
      row.board_verified_at = "";
      problems.push(`${row.name}: ${where} not found (404). Wrong ID or wrong system.`);
    } else {
      // Network trouble or a server error says nothing about the ID,
      // so keep whatever the last successful check recorded.
      problems.push(`${row.name}: ${where} failed (${result.message}). Row left unchanged; rerun later.`);
    }

    const jobs = "jobCount" in result ? ` ${result.jobCount} jobs` : "";
    console.log(`${result.status.padEnd(9)} ${row.name} (${where})${jobs}`);
    save();
    await sleep(DELAY_MS);
  }

  save();

  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`\nChecked ${rows.length - unknownAts.length - notCheckable.length} boards in ${seconds} s`);
  console.log(`  ok         ${counts.ok}`);
  console.log(`  zero_jobs  ${counts.zero_jobs}  (not marked verified)`);
  console.log(`  not_found  ${counts.not_found}`);
  console.log(`  error      ${counts.error}`);

  console.log(`\nUnsupported job-board system (ats=unknown): ${unknownAts.length} of ${rows.length} companies`);
  for (const row of unknownAts) console.log(`  - ${row.name}${row.notes ? `: ${row.notes}` : ""}`);

  if (notCheckable.length > 0) {
    console.log(`\nSkipped, feed not confirmed yet (Personio/Recruitee/Teamtailor): ${notCheckable.length}`);
    for (const row of notCheckable) console.log(`  - ${row.name} (${row.ats})`);
  }

  if (problems.length > 0) {
    console.log(`\nTo fix (${problems.length}):`);
    for (const problem of problems) console.log(`  - ${problem}`);
    process.exitCode = 1;
  }
  console.log(`\nResults written to ${CSV_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
