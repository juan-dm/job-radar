/**
 * The shapes every job-board reader shares. Each system (Greenhouse,
 * Lever, ...) has its own file in lib/crawler/ that turns the board's
 * feed into a list of FeedJob, so the rest of the crawler never needs
 * to know which system a job came from.
 */
import type { Country } from "../countries";

/** One open job, as a board's feed describes it. Matches the `jobs` table. */
export type FeedJob = {
  // The job's ID on the board, e.g. Greenhouse's job number.
  externalId: string;
  title: string;
  // The posting on the company's own board, where people apply.
  url: string;
  // The location as the board writes it; several places joined with "; ".
  location: string | null;
  department: string | null;
  // e.g. "Intern", "working_student", "Full-time". Not every board has it.
  employmentType: string | null;
  // e.g. "Entry Level", "student". Only some boards have it.
  seniority: string | null;
  // Our countries among the job's places.
  countries: Country[];
  // True if some place is clearly outside our countries (see places.ts).
  elsewhere: boolean;
  // When the board says the job was posted, as an ISO date. Null if it doesn't say.
  postedAt: string | null;
  // Plain text of the posting. Null when the feed's list doesn't include
  // it: then the reader's fetchDescription can get it (SmartRecruiters
  // always, Personio for some companies).
  description: string | null;
};

/** Fetches a URL for one board system, keeping our request gaps (see fetch.ts). */
export type Get = (url: string) => Promise<Response>;

/** What each system's file exports. */
export type Reader = {
  /**
   * Every open job on a board. Throws on any problem (board not found,
   * HTTP error, unexpected answer): a partial list must never be taken
   * as the full one, or jobs would close by mistake.
   */
  listJobs: (boardId: string, get: Get) => Promise<FeedJob[]>;
  /**
   * For systems whose list can leave descriptions out: one job's
   * description (null if the posting has none). The crawler calls it only
   * for jobs the list gave no description for and that have none stored
   * (needsDescription in diff.ts).
   */
  fetchDescription?: (boardId: string, job: FeedJob, get: Get) => Promise<string | null>;
};
