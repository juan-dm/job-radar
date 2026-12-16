/**
 * Workable: https://apply.workable.com/api/v1/widget/accounts/<board>?details=true
 *
 * One request lists every job; `details=true` adds each description.
 * Each job's `locations` have a 2-letter country code; the job's own
 * country name is the fallback. Workable answers 429 Too Many Requests
 * when called too often, so fetch.ts keeps 5 s between its requests.
 */
import { expectList, getOk, required, webUrl } from "./fetch";
import { placeJob, type Place } from "./places";
import { htmlToText, isoDate, joinTexts, textOrNull } from "./text";
import type { FeedJob, Reader } from "./types";

type WorkableLocation = { country?: string; countryCode?: string; city?: string };
type WorkableJob = {
  shortcode?: string;
  title?: string;
  url?: string;
  shortlink?: string;
  department?: string;
  employment_type?: string;
  experience?: string;
  published_on?: string;
  created_at?: string;
  country?: string;
  city?: string;
  locations?: WorkableLocation[];
  // HTML sections; requirements and benefits are often empty.
  description?: string;
  requirements?: string;
  benefits?: string;
};

/** Turns the account endpoint's answer into FeedJobs. Throws if it isn't one. */
export function parseWorkable(body: unknown): FeedJob[] {
  const jobs = expectList<WorkableJob>((body as { jobs?: unknown }).jobs, "jobs");
  return jobs.map((job) => {
    const locations = job.locations ?? [];
    const places: Place[] =
      locations.length > 0
        ? locations.map((location) => ({ code: location.countryCode, country: location.country, text: location.city }))
        : [{ country: job.country, text: job.city }];
    const sections = [job.description, job.requirements, job.benefits].map((html) => htmlToText(html ?? ""));
    return {
      externalId: required(job.shortcode, "shortcode"),
      title: required(job.title, "title"),
      url: webUrl(job.url ?? job.shortlink, "url"),
      location: joinTexts(
        locations.length > 0
          ? locations.map((location) => joinTexts([location.city, location.country], ", "))
          : [joinTexts([job.city, job.country], ", ")],
      ),
      department: textOrNull(job.department),
      employmentType: textOrNull(job.employment_type),
      seniority: textOrNull(job.experience),
      ...placeJob(places),
      postedAt: isoDate(job.published_on ?? job.created_at),
      description: textOrNull(sections.filter((section) => section !== "").join("\n\n")),
    };
  });
}

export const workable: Reader = {
  listJobs: async (boardId, get) => {
    const url = `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(boardId)}?details=true`;
    return parseWorkable(await (await getOk(get, url)).json());
  },
};
