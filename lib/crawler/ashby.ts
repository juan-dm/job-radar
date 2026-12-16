/**
 * Ashby: https://api.ashbyhq.com/posting-api/job-board/<board>
 *
 * One request lists every job with its description. Each place (the
 * main one plus `secondaryLocations`) has a free-text name and usually
 * an address with a country name ("Germany"). Jobs marked not listed
 * are hidden on the company's own page, so they're skipped here too.
 */
import { expectList, getOk, required, webUrl } from "./fetch";
import { placeJob, type Place } from "./places";
import { htmlToText, isoDate, joinTexts, textOrNull } from "./text";
import type { FeedJob, Reader } from "./types";

type AshbyPlace = { location?: string; address?: { postalAddress?: { addressCountry?: string } } };
type AshbyJob = AshbyPlace & {
  id?: string;
  title?: string;
  jobUrl?: string;
  department?: string;
  team?: string;
  // e.g. "FullTime", "Intern".
  employmentType?: string;
  publishedAt?: string;
  isListed?: boolean;
  secondaryLocations?: AshbyPlace[];
  descriptionHtml?: string;
  descriptionPlain?: string;
};

/** Turns the job-board endpoint's answer into FeedJobs. Throws if it isn't one. */
export function parseAshby(body: unknown): FeedJob[] {
  const jobs = expectList<AshbyJob>((body as { jobs?: unknown }).jobs, "jobs");
  return jobs
    .filter((job) => job.isListed !== false)
    .map((job) => {
      const places = [job, ...(job.secondaryLocations ?? [])];
      return {
        externalId: required(job.id, "id"),
        title: required(job.title, "title"),
        url: webUrl(job.jobUrl, "url"),
        location: joinTexts(places.map((place) => place.location)),
        department: textOrNull(job.department) ?? textOrNull(job.team),
        employmentType: textOrNull(job.employmentType),
        seniority: null,
        ...placeJob(
          places.map((place): Place => ({ country: place.address?.postalAddress?.addressCountry, text: place.location })),
        ),
        postedAt: isoDate(job.publishedAt),
        // Our own conversion, so every system's text looks alike; Ashby's plain version is the fallback.
        description: textOrNull(htmlToText(job.descriptionHtml ?? "")) ?? textOrNull(job.descriptionPlain),
      };
    });
}

export const ashby: Reader = {
  listJobs: async (boardId, get) => {
    const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardId)}`;
    return parseAshby(await (await getOk(get, url)).json());
  },
};
