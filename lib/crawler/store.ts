/**
 * The crawler's reads and writes in Supabase. The client must be made
 * with the secret key: crawl_state, crawl_runs and jobs.description_hash
 * are closed to the public key.
 *
 * A board's writes are several requests, not one transaction. If one
 * fails halfway, crawl.ts doesn't mark the board as crawled, so it's read
 * again later; the diff then starts from what really got stored.
 */
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { BoardDiff, StoredJob } from "./diff";
import type { Company, CrawlState } from "./due";

/** Rows per insert or close request, to keep each request small. */
const CHUNK = 200;

/** The jobs columns the diff compares. Never the description: its hash is enough. */
const STORED_COLUMNS =
  "id, external_id, title, url, location, department, employment_type, seniority, countries, posted_at, description_hash, closed_at";

/** Throws with what we were doing and Supabase's message, if the request failed. */
export function throwIf(error: PostgrestError | null, doing: string): void {
  if (error) throw new Error(`${doing}: ${error.message}${error.details ? ` (${error.details})` : ""}`);
}

/**
 * Reads every row of a query, page by page. Supabase sends at most 1,000
 * rows per request (a project setting), so a single request could
 * silently miss rows. Each page starts after the rows we already have;
 * an empty page means there are no more. The query must be ordered.
 */
export async function readAll<T>(
  doing: string,
  readPage: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: PostgrestError | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await readPage(rows.length, rows.length + 999);
    throwIf(error, doing);
    if (!data || data.length === 0) return rows;
    rows.push(...(data as T[]));
  }
}

/** Splits a list into pieces of at most `size`. */
export function chunks<T>(list: T[], size = CHUNK): T[][] {
  const pieces: T[][] = [];
  for (let i = 0; i < list.length; i += size) pieces.push(list.slice(i, i + size));
  return pieces;
}

/** Every company and every crawl_state row; due.ts picks the boards to read. */
export async function loadBoards(db: SupabaseClient): Promise<{ companies: Company[]; states: CrawlState[] }> {
  const companies = await readAll<Company>("reading companies", (from, to) =>
    db.from("companies").select("id, slug, name, ats, ats_board_id, board_verified_at").order("id").range(from, to),
  );
  const states = await readAll<CrawlState>("reading crawl_state", (from, to) =>
    db
      .from("crawl_state")
      .select("company_id, crawled_at, attempted_at, error, empty_crawls")
      .order("company_id")
      .range(from, to),
  );
  return { companies, states };
}

/**
 * Logs the start of a run in crawl_runs and returns its id. Returns null
 * if a run with this execution ID is already logged: the scheduler can
 * deliver the same run twice, and the second one must do nothing.
 */
export async function startRun(
  db: SupabaseClient,
  trigger: "schedule" | "manual",
  executionId: string | null,
): Promise<number | null> {
  const { data, error } = await db
    .from("crawl_runs")
    .insert({ trigger, execution_id: executionId })
    .select("id")
    .single();
  // 23505 is Postgres's "unique violation": execution_id is unique.
  if (error?.code === "23505") return null;
  throwIf(error, "logging the start of the run");
  return (data as { id: number }).id;
}

export type RunCounts = {
  boards_done: number;
  boards_failed: number;
  jobs_new: number;
  jobs_updated: number;
  jobs_reopened: number;
  jobs_closed: number;
};

/** Logs the end of a run: its counts, and the error that stopped it, if any. */
export async function finishRun(db: SupabaseClient, runId: number, counts: RunCounts, error: string | null) {
  const { error: writeError } = await db
    .from("crawl_runs")
    .update({ ...counts, error, finished_at: new Date().toISOString() })
    .eq("id", runId);
  throwIf(writeError, "logging the end of the run");
}

/**
 * Marks a board as being tried now (crawl_state.attempted_at), before any
 * request to it, so a run that starts later doesn't pick the same board
 * (due.ts skips boards tried in the last 2 hours). Not a lock: two runs
 * that start at the same moment pick their boards before either claims
 * one. Creates the board's crawl_state row on its first crawl.
 */
export async function claimBoard(db: SupabaseClient, companyId: number) {
  const { error } = await db
    .from("crawl_state")
    .upsert({ company_id: companyId, attempted_at: new Date().toISOString() }, { onConflict: "company_id" });
  throwIf(error, "claiming the board");
}

/** Every job stored for a company, open or closed. */
export async function loadStoredJobs(db: SupabaseClient, companyId: number): Promise<StoredJob[]> {
  return readAll<StoredJob>("reading stored jobs", (from, to) =>
    db.from("jobs").select(STORED_COLUMNS).eq("company_id", companyId).order("id").range(from, to),
  );
}

/** Writes a board's diff: new jobs, changed jobs, reopened jobs, closed jobs. */
export async function applyDiff(db: SupabaseClient, companyId: number, diff: BoardDiff) {
  const now = new Date().toISOString();

  for (const piece of chunks(diff.inserts)) {
    const rows = piece.map((fields) => ({
      ...fields,
      company_id: companyId,
      first_seen_at: now,
      updated_at: now,
    }));
    const { error } = await db.from("jobs").insert(rows);
    throwIf(error, "inserting new jobs");
  }

  // One request per job: each has its own new values. A field left out
  // (a description from a list without descriptions) keeps its stored value.
  for (const { id, fields } of diff.updates) {
    const { error } = await db.from("jobs").update({ ...fields, updated_at: now }).eq("id", id);
    throwIf(error, `updating job ${id}`);
  }
  for (const { id, fields } of diff.reopens) {
    const { error } = await db.from("jobs").update({ ...fields, closed_at: null, updated_at: now }).eq("id", id);
    throwIf(error, `reopening job ${id}`);
  }

  for (const piece of chunks(diff.closes)) {
    const { error } = await db.from("jobs").update({ closed_at: now, updated_at: now }).in("id", piece);
    throwIf(error, "closing jobs");
  }
}

/** Marks a board as read successfully: time, no error, and its empty-feed count. */
export async function finishBoard(db: SupabaseClient, companyId: number, emptyCrawls: number) {
  const { error } = await db
    .from("crawl_state")
    .update({ crawled_at: new Date().toISOString(), error: null, empty_crawls: emptyCrawls })
    .eq("company_id", companyId);
  throwIf(error, "marking the board as crawled");
}

/** Records why a board failed (a short message, see crawl.ts). Its jobs and crawled_at stay as they were. */
export async function failBoard(db: SupabaseClient, companyId: number, message: string) {
  const { error } = await db
    .from("crawl_state")
    .update({ error: message })
    .eq("company_id", companyId);
  throwIf(error, "recording the board's error");
}
