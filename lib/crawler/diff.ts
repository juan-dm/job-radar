/**
 * Compares one board's feed with the jobs we already stored for that
 * company and works out what to write: new jobs, changed jobs, reopened
 * jobs and jobs to close. No database here: the crawler (crawl.ts) reads
 * the stored jobs, calls diffBoard, then writes the result (store.ts).
 *
 * Only call it with a complete feed. A reader throws instead of returning
 * part of a board, so a job missing from the feed really has closed.
 */
import { createHash } from "node:crypto";
import { keepDescription } from "./places";
import { textOrNull } from "./text";
import type { FeedJob } from "./types";

/** A stored job: the jobs columns the crawler compares (never the description itself). */
export type StoredJob = {
  id: number;
  external_id: string;
  title: string;
  url: string;
  location: string | null;
  department: string | null;
  employment_type: string | null;
  seniority: string | null;
  countries: string[];
  posted_at: string | null;
  description_hash: string | null;
  closed_at: string | null;
};

/**
 * The columns the crawler writes for one job, named as in the table.
 * `description` left out (undefined) means: keep what's stored. That's how
 * jobs from a list without descriptions keep the one fetched earlier.
 */
export type JobFields = {
  external_id: string;
  title: string;
  url: string;
  location: string | null;
  department: string | null;
  employment_type: string | null;
  seniority: string | null;
  countries: string[];
  posted_at: string | null;
  description?: string | null;
};

export type BoardDiff = {
  inserts: JobFields[];
  updates: { id: number; fields: JobFields }[];
  reopens: { id: number; fields: JobFields }[];
  closes: number[];
  /** The new value for crawl_state.empty_crawls: empty feeds in a row. */
  emptyCrawls: number;
  /**
   * Feed jobs left out: a later copy of an ID already seen in this feed
   * (the first copy is kept), or a title that's empty once cleaned.
   */
  skipped: number;
};

/** An empty feed must come back this many times in a row before its jobs close. */
export const EMPTY_CRAWLS_TO_CLOSE = 2;

export type DiffOptions = {
  /** crawl_state.empty_crawls before this crawl. */
  emptyCrawlsBefore: number;
  /**
   * False for systems whose job list can leave descriptions out (they have
   * fetchDescription). For those, a null description means "unknown": the
   * stored one stays, unless the feed or a fetch this time gave one.
   */
  listHasDescriptions: boolean;
};

/**
 * Text ready for Postgres, which can't store the NUL character: one in a
 * feed would fail the whole board's insert. Null if nothing is left.
 */
export function cleanText(text: string | null): string | null {
  return text === null ? null : textOrNull(text.replaceAll("\u0000", ""));
}

/** Same as Postgres md5(description), which fills jobs.description_hash. */
export function descriptionHash(description: string | null): string | null {
  return description === null ? null : createHash("md5").update(description, "utf8").digest("hex");
}

/**
 * A feed job as table columns, or null if its title is empty once cleaned
 * (the table refuses an empty title). The description is kept only for
 * jobs in our countries or not placed.
 */
function toFields(job: FeedJob, listHasDescriptions: boolean): JobFields | null {
  const title = cleanText(job.title);
  if (title === null) return null;
  const fields: JobFields = {
    external_id: job.externalId,
    title,
    url: job.url,
    location: cleanText(job.location),
    department: cleanText(job.department),
    employment_type: cleanText(job.employmentType),
    seniority: cleanText(job.seniority),
    // Sorted, so the same countries always compare equal.
    countries: [...job.countries].sort(),
    posted_at: job.postedAt,
  };
  if (!keepDescription(job)) {
    fields.description = null;
  } else if (listHasDescriptions || job.description !== null) {
    fields.description = cleanText(job.description);
  }
  // Otherwise (a list without descriptions, none fetched this time) the
  // description is left out, so the stored one stays.
  return fields;
}

/** Two timestamps name the same moment ("…+00:00" from Postgres vs "….000Z" from a reader). */
function sameTime(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  return Date.parse(a) === Date.parse(b);
}

/** True if any compared column differs between the stored job and the feed's version. */
function hasChanged(stored: StoredJob, fields: JobFields): boolean {
  return (
    stored.title !== fields.title ||
    stored.url !== fields.url ||
    stored.location !== fields.location ||
    stored.department !== fields.department ||
    stored.employment_type !== fields.employment_type ||
    stored.seniority !== fields.seniority ||
    [...stored.countries].sort().join() !== fields.countries.join() ||
    !sameTime(stored.posted_at, fields.posted_at) ||
    (fields.description !== undefined && stored.description_hash !== descriptionHash(fields.description))
  );
}

export function diffBoard(stored: StoredJob[], feed: FeedJob[], options: DiffOptions): BoardDiff {
  const diff: BoardDiff = {
    inserts: [],
    updates: [],
    reopens: [],
    closes: [],
    emptyCrawls: 0,
    skipped: 0,
  };
  const open = stored.filter((job) => job.closed_at === null);

  // An empty feed: maybe the board really has no jobs, maybe the system
  // had a bad moment. Close its jobs only on the second empty crawl in a row.
  if (feed.length === 0) {
    diff.emptyCrawls = options.emptyCrawlsBefore + 1;
    if (diff.emptyCrawls >= EMPTY_CRAWLS_TO_CLOSE) diff.closes = open.map((job) => job.id);
    return diff;
  }

  const storedById = new Map(stored.map((job) => [job.external_id, job]));
  const seen = new Set<string>();

  for (const job of feed) {
    const fields = seen.has(job.externalId) ? null : toFields(job, options.listHasDescriptions);
    if (fields === null) {
      diff.skipped++;
      continue;
    }
    seen.add(job.externalId);

    const before = storedById.get(job.externalId);
    if (!before) {
      // A new job has no stored description to keep.
      diff.inserts.push({ ...fields, description: fields.description ?? null });
    } else if (before.closed_at !== null) {
      diff.reopens.push({ id: before.id, fields });
    } else if (hasChanged(before, fields)) {
      diff.updates.push({ id: before.id, fields });
    }
  }

  diff.closes = open.filter((job) => !seen.has(job.external_id)).map((job) => job.id);
  return diff;
}

/**
 * For systems with fetchDescription: the feed jobs whose description the
 * crawler should fetch before calling diffBoard. These are jobs the feed
 * gave no description for, whose description we keep, and that have none
 * stored yet: new ones, and stored ones without one. A job the feed does
 * describe is never fetched: Personio's feed describes most jobs, and
 * fetching those would swap the feed's text for the page's. A fetch that
 * fails leaves it null, so it's simply tried again on the board's next crawl.
 */
export function needsDescription(stored: StoredJob[], feed: FeedJob[]): FeedJob[] {
  const storedById = new Map(stored.map((job) => [job.external_id, job]));
  const seen = new Set<string>();
  return feed.filter((job) => {
    if (seen.has(job.externalId)) return false;
    seen.add(job.externalId);
    const before = storedById.get(job.externalId);
    return job.description === null && keepDescription(job) && (!before || before.description_hash === null);
  });
}
