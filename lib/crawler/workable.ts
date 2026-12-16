/**
 * Workable: https://apply.workable.com/api/v1/widget/accounts/<board>?details=true
 *
 * One request lists every job; `details=true` adds each description.
 * A job offered in several places is listed once per place, each copy
 * with the same shortcode and description, so the copies are merged into
 * one job with every place. Each copy's `locations` have a 2-letter
 * country code; the copy's own country name is the fallback. Workable
 * answers 429 Too Many Requests when called too often, so fetch.ts keeps
 * 5 s between its requests.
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

/** A copy's places: its `locations`, or else its own country and city. */
function locationsOf(job: WorkableJob): WorkableLocation[] {
  const locations = job.locations ?? [];
  return locations.length > 0 ? locations : [{ country: job.country, city: job.city }];
}

/** Turns the account endpoint's answer into FeedJobs. Throws if it isn't one. */
export function parseWorkable(body: unknown): FeedJob[] {
  const items = expectList<WorkableJob>((body as { jobs?: unknown }).jobs, "jobs");

  // Group the copies of each job by shortcode, in the order they first appear.
  const copiesByCode = new Map<string, WorkableJob[]>();
  for (const item of items) {
    const code = required(item.shortcode, "shortcode");
    copiesByCode.set(code, [...(copiesByCode.get(code) ?? []), item]);
  }

  return [...copiesByCode].map(([code, copies]) => {
    const job = copies[0]; // the copies differ only in their place
    const locations = copies.flatMap(locationsOf);
    const places: Place[] = locations.map((location) => ({
      code: location.countryCode,
      country: location.country,
      text: location.city,
    }));
    const sections = [job.description, job.requirements, job.benefits].map((html) => htmlToText(html ?? ""));
    return {
      externalId: code,
      title: required(job.title, "title"),
      url: webUrl(job.url ?? job.shortlink, "url"),
      location: joinTexts(locations.map((location) => joinTexts([location.city, location.country], ", "))),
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
