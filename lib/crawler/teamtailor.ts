/**
 * Teamtailor: https://<board>.teamtailor.com/jobs.rss
 *
 * Teamtailor publishes RSS (XML). The channel <title> is the company
 * name. Each <item> is a job, with <tt:locations> holding one
 * <tt:location> per place, each with a <tt:city> and a <tt:country>
 * (a country name, e.g. "France"). The description is HTML.
 * The feed shows 100 jobs at a time; `offset` and `per_page` reach the
 * rest (Teamtailor's help centre, checked on a live feed 16 Dec 2026).
 *
 * readTeamtailorFeed gives the feed as Teamtailor describes it;
 * scripts/check-boards.ts uses it to check who owns a board.
 * parseTeamtailor turns the jobs into FeedJobs for the crawler.
 */
import { XMLParser } from "fast-xml-parser";
import { boardSubdomain, getOk, required, webUrl } from "./fetch";
import { placeJob } from "./places";
import { htmlToText, isoDate, joinTexts, textOrNull } from "./text";
import type { FeedJob, Reader } from "./types";

export type TeamtailorPlace = { name: string; city: string; country: string };
export type TeamtailorJob = {
  // The item's <guid>, a fixed ID per job.
  id: string;
  title: string;
  url: string;
  department: string;
  // As the feed writes it, e.g. "Mon, 07 Sep 2026 14:27:25 +0200".
  pubDate: string;
  // The description's HTML.
  descriptionHtml: string;
  places: TeamtailorPlace[];
};
export type TeamtailorFeed = { company: string; jobs: TeamtailorJob[] };

// The parts of the XML we read, as fast-xml-parser returns them.
// An empty element (e.g. <tt:locations/>) comes back as "".
type RawPlace = { "tt:name"?: string; "tt:city"?: string; "tt:country"?: string };
type RawItem = {
  title?: string;
  guid?: string;
  link?: string;
  pubDate?: string;
  description?: string;
  "tt:department"?: string;
  "tt:locations"?: { "tt:location"?: RawPlace[] } | "";
};
type RawChannel = { title?: string; item?: RawItem[] };

const parser = new XMLParser({
  // Keep every value as text.
  parseTagValue: false,
  // These can appear once or many times; always give back a list.
  isArray: (tagName) => ["item", "tt:location"].includes(tagName),
});

const trimmed = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Turns a Teamtailor RSS feed into the company name and its jobs. Throws if it isn't one. */
export function readTeamtailorFeed(xml: string): TeamtailorFeed {
  const channel: unknown = parser.parse(xml)?.rss?.channel;
  if (channel === undefined || typeof channel !== "object") throw new Error("unexpected response shape");
  const { title, item } = channel as RawChannel;

  return {
    company: trimmed(title),
    jobs: (item ?? []).map((job) => {
      const locations = job["tt:locations"];
      const places = locations === "" || locations === undefined ? [] : (locations["tt:location"] ?? []);
      return {
        id: trimmed(job.guid),
        title: trimmed(job.title),
        url: trimmed(job.link),
        department: trimmed(job["tt:department"]),
        pubDate: trimmed(job.pubDate),
        descriptionHtml: trimmed(job.description),
        places: places.map((place) => ({
          name: trimmed(place["tt:name"]),
          city: trimmed(place["tt:city"]),
          country: trimmed(place["tt:country"]),
        })),
      };
    }),
  };
}

/** Turns a Teamtailor RSS feed into FeedJobs. Throws if it isn't one. */
export function parseTeamtailor(xml: string): FeedJob[] {
  return readTeamtailorFeed(xml).jobs.map((job) => ({
    externalId: required(job.id || job.url, "guid"),
    title: required(job.title, "title"),
    url: webUrl(job.url, "link"),
    location: joinTexts(job.places.map((place) => joinTexts([place.city || place.name, place.country], ", "))),
    department: textOrNull(job.department),
    employmentType: null,
    seniority: null,
    ...placeJob(job.places.map((place) => ({ country: place.country, text: place.city || place.name }))),
    postedAt: isoDate(job.pubDate),
    description: textOrNull(htmlToText(job.descriptionHtml)),
  }));
}

const PER_PAGE = 100;
// A safety stop: 50 pages is 5,000 jobs, far above any board we list.
const MAX_PAGES = 50;

export const teamtailor: Reader = {
  // Reads pages of 100 until one comes back empty. (Stopping at a short
  // page would save a request, but if Teamtailor ever sent fewer than 100
  // per page, the first page would look like the last and jobs would be
  // missed.) If a job closes between two requests, the next job shifts
  // into the gap and is missed for this run; the crawler reopens it on
  // the next one.
  listJobs: async (boardId, get) => {
    const feed = `https://${boardSubdomain(boardId)}.teamtailor.com/jobs.rss`;
    const jobs: FeedJob[] = [];
    const seen = new Set<string>();
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = `${feed}?per_page=${PER_PAGE}&offset=${jobs.length}`;
      const batch = parseTeamtailor(await (await getOk(get, url)).text());
      for (const job of batch) {
        // If the feed ignored offset, the same jobs would come back again.
        if (seen.has(job.externalId)) throw new Error(`teamtailor/${boardId}: job ${job.externalId} came twice; paging failed`);
        seen.add(job.externalId);
        jobs.push(job);
      }
      if (batch.length === 0) return jobs;
    }
    throw new Error(`more than ${MAX_PAGES * PER_PAGE} jobs on teamtailor/${boardId}`);
  },
};
