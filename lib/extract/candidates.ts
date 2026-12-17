/**
 * Which jobs the AI extraction reads (build plan step 4): open jobs in
 * our 5 countries that pass a cheap keyword screen and haven't already
 * been read with this description, prompt version and model.
 *
 * The screen, in order (word lists in lib/early-career.ts):
 *   1. an early-career word in the title          → read
 *   2. the board tags the job as entry level      → read
 *   3. a senior word in the title                 → skip
 *   4. an early-career phrase in the description  → read
 *   5. none of these                              → skip
 * Rules 1–3 need only the title, so descriptions are downloaded only for
 * the jobs those rules can't decide.
 *
 * The screen's result isn't stored: it's quick to work out again, and
 * the word lists may change. Decision: docs/decisions.md, "Which jobs
 * the AI reads".
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { chunks, readAll, throwIf } from "../crawler/store";
import { boardSaysEarlyCareer, descriptionTerms, earlyCareerTerms, seniorTerms } from "../early-career";

export type PassReason = "title" | "board" | "description";
export type SkipReason = "senior title" | "no early-career words";

/** The screen's answer for one job, and the words that decided it. */
export type Screened =
  | { pass: true; reason: PassReason; terms: string[] }
  | { pass: false; reason: SkipReason; terms: string[] };

/** Rules 1–3, from the title and the board's own seniority. Null: rule 4 needs the description. */
export function screenWithoutDescription(job: { title: string; seniority: string | null }): Screened | null {
  const early = earlyCareerTerms(job.title);
  if (early.length > 0) return { pass: true, reason: "title", terms: early };
  if (job.seniority !== null && boardSaysEarlyCareer(job.seniority)) {
    return { pass: true, reason: "board", terms: [job.seniority] };
  }
  const senior = seniorTerms(job.title);
  if (senior.length > 0) return { pass: false, reason: "senior title", terms: senior };
  return null;
}

/** Rules 4–5. A job without a description is skipped. */
export function screenDescription(description: string | null): Screened {
  const terms = description ? descriptionTerms(description) : [];
  if (terms.length > 0) return { pass: true, reason: "description", terms };
  return { pass: false, reason: "no early-career words", terms };
}

/** All five rules on one job. */
export function screenJob(job: { title: string; seniority: string | null; description: string | null }): Screened {
  return screenWithoutDescription(job) ?? screenDescription(job.description);
}

/** A job as the screen sees it, without its description (only its hash). */
export type JobRow = {
  id: number;
  title: string;
  seniority: string | null;
  countries: string[];
  description_hash: string | null;
};

/** A job the extraction should read, and why it passed the screen. */
export type Candidate = JobRow & { reason: PassReason; terms: string[] };

export type CandidateReport = {
  /** Open jobs in our 5 countries. */
  open: number;
  /** Already read with this prompt version, model and description (an answer or a failure). */
  alreadyRead: number;
  /** Jobs to read, in id order. */
  candidates: Candidate[];
  /** Jobs the screen skipped, by reason. */
  skipped: Record<SkipReason, number>;
};

/** What does the reading: from lib/extract/config.ts. */
export type Reader = { promptVersion: string; provider: string; model: string };

/**
 * Loads the open jobs in our 5 countries and screens the ones this
 * reader hasn't read yet. Needs the secret key: job_extractions and
 * jobs.description are closed to the public key.
 */
export async function findCandidates(db: SupabaseClient, reader: Reader): Promise<CandidateReport> {
  const jobs = await readAll<JobRow>("reading open jobs", (from, to) =>
    db
      .from("jobs")
      .select("id, title, seniority, countries, description_hash")
      .is("closed_at", null)
      .neq("countries", "{}")
      .order("id")
      .range(from, to),
  );
  const read = await readAll<{ job_id: number; description_hash: string | null }>("reading job_extractions", (from, to) =>
    db
      .from("job_extractions")
      .select("job_id, description_hash")
      .eq("prompt_version", reader.promptVersion)
      .eq("provider", reader.provider)
      .eq("model", reader.model)
      .order("job_id")
      .range(from, to),
  );
  const readHash = new Map(read.map((row) => [row.job_id, row.description_hash]));

  const report: CandidateReport = {
    open: jobs.length,
    alreadyRead: 0,
    candidates: [],
    skipped: { "senior title": 0, "no early-career words": 0 },
  };
  const record = (job: JobRow, screened: Screened) => {
    if (screened.pass) report.candidates.push({ ...job, reason: screened.reason, terms: screened.terms });
    else report.skipped[screened.reason]++;
  };

  const needDescription: JobRow[] = [];
  for (const job of jobs) {
    // A job read before is read again only if its description changed.
    if (readHash.has(job.id) && readHash.get(job.id) === job.description_hash) {
      report.alreadyRead++;
      continue;
    }
    const screened = screenWithoutDescription(job);
    if (screened) record(job, screened);
    else needDescription.push(job);
  }

  // Rule 4: download the descriptions it needs, a chunk of jobs at a time.
  for (const piece of chunks(needDescription)) {
    const { data, error } = await db
      .from("jobs")
      .select("id, description")
      .in(
        "id",
        piece.map((job) => job.id),
      );
    throwIf(error, "reading descriptions");
    const descriptionOf = new Map((data ?? []).map((row) => [row.id as number, row.description as string | null]));
    for (const job of piece) record(job, screenDescription(descriptionOf.get(job.id) ?? null));
  }

  report.candidates.sort((a, b) => a.id - b.id);
  return report;
}
