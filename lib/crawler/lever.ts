/**
 * Lever: https://api.lever.co/v0/postings/<board>?mode=json
 *
 * One request lists every open posting with its description. Lever hosts
 * some companies on a separate EU instance (api.eu.lever.co), so a 404
 * on the first address means: try the second.
 * `country` is a code for the main location only; `allLocations` lists
 * every location as text, so both are read.
 */
import { BoardNotFoundError, expectList, getOk, required, webUrl } from "./fetch";
import { placeJob } from "./places";
import { htmlToText, isoDate, joinTexts, textOrNull } from "./text";
import type { FeedJob, Reader } from "./types";

type LeverPosting = {
  id?: string;
  text?: string;
  hostedUrl?: string;
  country?: string | null;
  categories?: {
    commitment?: string;
    department?: string;
    team?: string;
    location?: string;
    allLocations?: string[];
  };
  createdAt?: number;
  // The opening and main body as HTML.
  description?: string;
  // Titled sections: "Requirements", "What we offer"...
  lists?: { text?: string; content?: string }[];
  // Closing text as HTML.
  additional?: string;
};

const HOSTS = ["api.lever.co", "api.eu.lever.co"];

/** The posting's text: main description, each titled section, then the closing text. */
function postingText(posting: LeverPosting): string | null {
  const sections = (posting.lists ?? []).map((list) => `${list.text ?? ""}\n${htmlToText(list.content ?? "")}`.trim());
  const parts = [htmlToText(posting.description ?? ""), ...sections, htmlToText(posting.additional ?? "")];
  return textOrNull(parts.filter((part) => part !== "").join("\n\n"));
}

/** Turns the postings endpoint's answer into FeedJobs. Throws if it isn't one. */
export function parseLever(body: unknown): FeedJob[] {
  return expectList<LeverPosting>(body, "postings").map((posting) => {
    const all = posting.categories?.allLocations ?? [];
    const texts = all.length > 0 ? all : [posting.categories?.location];
    return {
      externalId: required(posting.id, "id"),
      title: required(posting.text, "title"),
      url: webUrl(posting.hostedUrl, "url"),
      location: joinTexts(texts),
      department: textOrNull(posting.categories?.department) ?? textOrNull(posting.categories?.team),
      employmentType: textOrNull(posting.categories?.commitment),
      seniority: null,
      ...placeJob([{ code: posting.country }, ...texts.map((text) => ({ text }))]),
      postedAt: isoDate(posting.createdAt),
      description: postingText(posting),
    };
  });
}

export const lever: Reader = {
  listJobs: async (boardId, get) => {
    for (const host of HOSTS) {
      const url = `https://${host}/v0/postings/${encodeURIComponent(boardId)}?mode=json`;
      try {
        return parseLever(await (await getOk(get, url)).json());
      } catch (err) {
        // Not on this instance: try the next one. Any other error stops here.
        if (!(err instanceof BoardNotFoundError)) throw err;
      }
    }
    throw new BoardNotFoundError(`lever/${boardId} on ${HOSTS.join(" or ")}`);
  },
};
