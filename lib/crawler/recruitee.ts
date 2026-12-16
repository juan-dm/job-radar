/**
 * Recruitee: https://<board>.recruitee.com/api/offers/
 *
 * One request lists every published offer with its description. Each of
 * an offer's `locations` has a 2-letter country code; the offer's own
 * country code is the fallback.
 */
import { boardSubdomain, expectList, getOk, required, webUrl } from "./fetch";
import { placeJob, type Place } from "./places";
import { htmlToText, isoDate, joinTexts, textOrNull } from "./text";
import type { FeedJob, Reader } from "./types";

type RecruiteeLocation = { name?: string; city?: string; country?: string; country_code?: string };
type RecruiteeOffer = {
  id?: number;
  title?: string;
  careers_url?: string;
  department?: string;
  // e.g. "fulltime_permanent", "internship".
  employment_type_code?: string;
  // e.g. "entry_level", "student".
  experience_code?: string;
  published_at?: string;
  created_at?: string;
  // A display text such as "Remote job" or "Amsterdam".
  location?: string;
  city?: string;
  country_code?: string;
  locations?: RecruiteeLocation[];
  description?: string;
  requirements?: string;
};

/** Turns the offers endpoint's answer into FeedJobs. Throws if it isn't one. */
export function parseRecruitee(body: unknown): FeedJob[] {
  const offers = expectList<RecruiteeOffer>((body as { offers?: unknown }).offers, "offers");
  return offers.map((offer) => {
    const locations = offer.locations ?? [];
    const places: Place[] =
      locations.length > 0
        ? locations.map((location) => ({ code: location.country_code, country: location.country, text: location.city }))
        : [{ code: offer.country_code, text: offer.city || offer.location }];
    const sections = [offer.description, offer.requirements].map((html) => htmlToText(html ?? ""));
    return {
      externalId: required(offer.id, "id"),
      title: required(offer.title, "title"),
      url: webUrl(offer.careers_url, "careers_url"),
      location: joinTexts(
        locations.length > 0
          ? locations.map((location) => joinTexts([location.city || location.name, location.country], ", "))
          : [offer.location],
      ),
      department: textOrNull(offer.department),
      employmentType: textOrNull(offer.employment_type_code),
      seniority: textOrNull(offer.experience_code),
      ...placeJob(places),
      postedAt: isoDate(offer.published_at ?? offer.created_at),
      description: textOrNull(sections.filter((section) => section !== "").join("\n\n")),
    };
  });
}

export const recruitee: Reader = {
  listJobs: async (boardId, get) => {
    const url = `https://${boardSubdomain(boardId)}.recruitee.com/api/offers/`;
    return parseRecruitee(await (await getOk(get, url)).json());
  },
};
