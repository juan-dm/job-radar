/**
 * SmartRecruiters: https://api.smartrecruiters.com/v1/companies/<board>/postings
 *
 * The list comes in pages of up to 100 postings and has no descriptions.
 * Each description needs its own request (fetchDescription), which the
 * crawler makes only for postings it hasn't seen before.
 */
import { expectList, getOk, required } from "./fetch";
import { placeJob } from "./places";
import { htmlToText, isoDate, textOrNull } from "./text";
import type { FeedJob, Reader } from "./types";

type Label = { label?: string };
type SmartRecruitersPosting = {
  id?: string;
  name?: string;
  company?: { identifier?: string };
  releasedDate?: string;
  location?: { city?: string; country?: string; fullLocation?: string };
  department?: Label;
  function?: Label;
  typeOfEmployment?: Label;
  experienceLevel?: Label;
};
type SmartRecruitersPage = { totalFound?: unknown; content?: unknown };
type SmartRecruitersDetail = { jobAd?: { sections?: Record<string, { title?: string; text?: string }> } };

const PAGE_SIZE = 100;
// A safety stop: 50 pages is 5,000 postings, far above any board we list.
const MAX_PAGES = 50;
// The order the sections appear in on the posting's page.
const SECTIONS = ["companyDescription", "jobDescription", "qualifications", "additionalInformation"];

const api = (boardId: string) => `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(boardId)}/postings`;

/** "Paris, , France" → "Paris, France". */
function cleanLocation(text?: string): string | null {
  return textOrNull((text ?? "").split(",").map((part) => part.trim()).filter((part) => part !== "").join(", "));
}

/** Turns one page of postings into FeedJobs (without descriptions). Throws if it isn't one. */
export function parseSmartRecruitersPage(body: unknown, boardId: string): FeedJob[] {
  const postings = expectList<SmartRecruitersPosting>((body as SmartRecruitersPage).content, "content");
  return postings.map((posting) => {
    const id = required(posting.id, "id");
    const company = posting.company?.identifier || boardId;
    return {
      externalId: id,
      title: required(posting.name, "name"),
      // The public posting page; the list doesn't include its address.
      url: `https://jobs.smartrecruiters.com/${encodeURIComponent(company)}/${encodeURIComponent(id)}`,
      location: cleanLocation(posting.location?.fullLocation),
      department: textOrNull(posting.department?.label) ?? textOrNull(posting.function?.label),
      employmentType: textOrNull(posting.typeOfEmployment?.label),
      seniority: textOrNull(posting.experienceLevel?.label),
      ...placeJob([{ code: posting.location?.country, text: posting.location?.city }]),
      postedAt: isoDate(posting.releasedDate),
      description: null,
    };
  });
}

/** One posting's description: each section's title, then its text. Null if every section is empty. */
export function parseSmartRecruitersDetail(body: unknown): string | null {
  const sections = (body as SmartRecruitersDetail).jobAd?.sections;
  if (!sections || typeof sections !== "object") throw new Error("unexpected response shape: no jobAd.sections");
  const parts: string[] = [];
  for (const key of SECTIONS) {
    const section = sections[key];
    const text = htmlToText(section?.text ?? "");
    if (text !== "") parts.push(`${section?.title ?? ""}\n${text}`.trim());
  }
  return textOrNull(parts.join("\n\n"));
}

export const smartrecruiters: Reader = {
  // Every page is read until we hold `totalFound` postings. Any shortfall
  // throws: returning what we have would close the jobs we didn't read.
  listJobs: async (boardId, get) => {
    const jobs: FeedJob[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      // The next page starts after the postings we already have, so a
      // page shorter than PAGE_SIZE can't make us skip any.
      const url = `${api(boardId)}?limit=${PAGE_SIZE}&offset=${jobs.length}`;
      const body = (await (await getOk(get, url)).json()) as SmartRecruitersPage;
      if (typeof body.totalFound !== "number") throw new Error("unexpected response shape: no totalFound");
      const postings = parseSmartRecruitersPage(body, boardId);
      jobs.push(...postings);
      if (jobs.length >= body.totalFound) return jobs;
      if (postings.length === 0) {
        throw new Error(`smartrecruiters/${boardId} stopped at ${jobs.length} of ${body.totalFound} postings`);
      }
    }
    throw new Error(`more than ${MAX_PAGES * PAGE_SIZE} postings on smartrecruiters/${boardId}`);
  },
  fetchDescription: async (boardId, job, get) => {
    const url = `${api(boardId)}/${encodeURIComponent(job.externalId)}`;
    return parseSmartRecruitersDetail(await (await getOk(get, url)).json());
  },
};
