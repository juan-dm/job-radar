/**
 * Reading a Teamtailor job feed: https://<board>.teamtailor.com/jobs.rss
 *
 * Teamtailor publishes RSS (XML). The channel <title> is the company
 * name. Each <item> is a job, with <tt:locations> holding one
 * <tt:location> per place, each with a <tt:city> and a <tt:country>
 * (a country name, e.g. "France").
 */
import { XMLParser } from "fast-xml-parser";

export type TeamtailorPlace = { name: string; city: string; country: string };
export type TeamtailorJob = { title: string; places: TeamtailorPlace[] };
export type TeamtailorFeed = { company: string; jobs: TeamtailorJob[] };

// The parts of the XML we read, as fast-xml-parser returns them.
// An empty element (e.g. <tt:locations/>) comes back as "".
type RawPlace = { "tt:name"?: string; "tt:city"?: string; "tt:country"?: string };
type RawItem = { title?: string; "tt:locations"?: { "tt:location"?: RawPlace[] } | "" };
type RawChannel = { title?: string; item?: RawItem[] };

const parser = new XMLParser({
  // Keep every value as text.
  parseTagValue: false,
  // These can appear once or many times; always give back a list.
  isArray: (tagName) => ["item", "tt:location"].includes(tagName),
});

/** Turns a Teamtailor RSS feed into the company name and its jobs. Throws if it isn't one. */
export function readTeamtailorFeed(xml: string): TeamtailorFeed {
  const channel: unknown = parser.parse(xml)?.rss?.channel;
  if (channel === undefined || typeof channel !== "object") throw new Error("unexpected response shape");
  const { title, item } = channel as RawChannel;

  return {
    company: (title ?? "").trim(),
    jobs: (item ?? []).map((job) => {
      const locations = job["tt:locations"];
      const places = locations === "" || locations === undefined ? [] : (locations["tt:location"] ?? []);
      return {
        title: (job.title ?? "").trim(),
        places: places.map((place) => ({
          name: (place["tt:name"] ?? "").trim(),
          city: (place["tt:city"] ?? "").trim(),
          country: (place["tt:country"] ?? "").trim(),
        })),
      };
    }),
  };
}
