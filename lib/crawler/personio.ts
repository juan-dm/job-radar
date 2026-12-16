/**
 * Personio: https://<board>.jobs.personio.de/xml
 *
 * Personio publishes XML, not JSON, and has no country field. Each
 * <position> has an <office> (a city in the local language, e.g.
 * "München"), maybe <additionalOffices>, a <subcompany> (the legal
 * entity, e.g. "ottonova Krankenversicherung AG - 9698") and
 * <jobDescriptions>: titled sections whose values are HTML.
 * A company can switch its feed off: then it's 404, though its careers
 * page still works (Getsafe, 16 Dec 2026).
 *
 * readPersonioFeed gives the positions as Personio describes them;
 * scripts/check-boards.ts uses it to check who owns a board.
 * parsePersonio turns them into FeedJobs for the crawler.
 */
import { XMLParser } from "fast-xml-parser";
import { boardSubdomain, getOk, required, webUrl } from "./fetch";
import { placeJob } from "./places";
import { htmlToText, isoDate, joinTexts, textOrNull } from "./text";
import type { FeedJob, Reader } from "./types";

export type PersonioPosition = {
  id: string;
  title: string;
  // Main office first, then any additional offices.
  offices: string[];
  subcompany: string;
  department: string;
  // e.g. "permanent", "intern", "working_student".
  employmentType: string;
  // e.g. "entry-level", "experienced", "student".
  seniority: string;
  createdAt: string;
  // The posting on the company's Personio page. Not in every feed.
  applyUrl: string;
  // Every description section's title, then its text (see htmlToText).
  description: string;
};

// The parts of the XML we read, as fast-xml-parser returns them.
// An empty element (e.g. <additionalOffices/>) comes back as "".
type RawDescription = { name?: string; value?: string };
type RawPosition = {
  id?: string;
  name?: string;
  office?: string[];
  additionalOffices?: { office?: string[] } | "";
  subcompany?: string;
  department?: string;
  employmentType?: string;
  seniority?: string;
  createdAt?: string;
  applyUrl?: string;
  jobDescriptions?: { jobDescription?: RawDescription[] } | "";
};

const parser = new XMLParser({
  // Keep every value as text, so an office called "2026" stays a string.
  parseTagValue: false,
  // These can appear once or many times; always give back a list.
  isArray: (tagName) => ["position", "office", "jobDescription"].includes(tagName),
});

const trimmed = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Turns a Personio XML feed into a list of positions. Throws if it isn't one. */
export function readPersonioFeed(xml: string): PersonioPosition[] {
  const root: unknown = parser.parse(xml)["workzag-jobs"];
  if (root === undefined) throw new Error("unexpected response shape");
  // A feed with no open jobs is just <workzag-jobs></workzag-jobs>.
  if (root === "") return [];
  const positions = (root as { position?: RawPosition[] }).position ?? [];

  return positions.map((position) => {
    const extra = position.additionalOffices === "" ? [] : (position.additionalOffices?.office ?? []);
    const sections = position.jobDescriptions === "" ? [] : (position.jobDescriptions?.jobDescription ?? []);
    return {
      id: trimmed(position.id),
      title: trimmed(position.name),
      offices: [...(position.office ?? []), ...extra].map(trimmed).filter((office) => office !== ""),
      subcompany: trimmed(position.subcompany),
      department: trimmed(position.department),
      employmentType: trimmed(position.employmentType),
      seniority: trimmed(position.seniority),
      createdAt: trimmed(position.createdAt),
      applyUrl: trimmed(position.applyUrl),
      description: sections
        .map((section) => `${trimmed(section.name)}\n${htmlToText(section.value ?? "")}`.trim())
        .filter((section) => section !== "")
        .join("\n\n"),
    };
  });
}

/** Turns a Personio XML feed into FeedJobs. Throws if it isn't one. */
export function parsePersonio(xml: string, boardId: string): FeedJob[] {
  return readPersonioFeed(xml).map((position) => {
    const id = required(position.id, "id");
    // The feed's own link when it has one; otherwise the usual Personio address.
    const url = position.applyUrl || `https://${boardSubdomain(boardId)}.jobs.personio.de/job/${encodeURIComponent(id)}`;
    return {
      externalId: id,
      title: required(position.title, "title"),
      url: webUrl(url, "link"),
      location: joinTexts(position.offices),
      department: textOrNull(position.department),
      employmentType: textOrNull(position.employmentType),
      seniority: textOrNull(position.seniority),
      ...placeJob(position.offices.map((office) => ({ text: office }))),
      postedAt: isoDate(position.createdAt),
      description: textOrNull(position.description),
    };
  });
}

export const personio: Reader = {
  listJobs: async (boardId, get) => {
    // .de and .com serve the same board, so one address is enough.
    const url = `https://${boardSubdomain(boardId)}.jobs.personio.de/xml`;
    return parsePersonio(await (await getOk(get, url)).text(), boardId);
  },
};
