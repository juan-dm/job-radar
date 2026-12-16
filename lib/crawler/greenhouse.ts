/**
 * Greenhouse: https://boards-api.greenhouse.io/v1/boards/<board>/jobs?content=true
 *
 * One request lists every open job with its description (content=true).
 * The location is free text ("Berlin, hybrid"). Some companies keep the
 * place, the employment type or the seniority in custom fields
 * ("metadata"), so those are read too.
 */
import { expectList, getOk, required, webUrl } from "./fetch";
import { placeJob } from "./places";
import { decodeEntities, htmlToText, isoDate, joinTexts, textOrNull } from "./text";
import type { FeedJob, Reader } from "./types";

// The parts of each job that we read.
type GreenhouseJob = {
  id?: number;
  title?: string;
  absolute_url?: string;
  location?: { name?: string };
  metadata?: { name?: string; value?: unknown }[] | null;
  departments?: { name?: string }[];
  offices?: { name?: string; location?: string | null }[];
  // When the job was first posted. Older jobs may not have it; updated_at
  // (the last edit) isn't used instead, or old jobs would look new.
  first_published?: string | null;
  // The description's HTML, escaped once more ("&lt;p&gt;").
  content?: string;
};

/** Text values of the custom fields whose name matches, e.g. /location/ finds "Job Posting Location". */
function fieldValues(job: GreenhouseJob, name: RegExp): string[] {
  const values: string[] = [];
  for (const field of job.metadata ?? []) {
    if (!field.name || !name.test(field.name)) continue;
    for (const value of Array.isArray(field.value) ? field.value : [field.value]) {
      if (typeof value === "string" && value.trim() !== "") values.push(value.trim());
    }
  }
  return values;
}

/** Turns the answer of the jobs endpoint into FeedJobs. Throws if it isn't one. */
export function parseGreenhouse(body: unknown): FeedJob[] {
  const jobs = expectList<GreenhouseJob>((body as { jobs?: unknown }).jobs, "jobs");
  return jobs.map((job) => {
    const locations = [job.location?.name, ...fieldValues(job, /location/i)];
    const offices = (job.offices ?? []).map((office) => office.location || office.name);
    return {
      externalId: required(job.id, "id"),
      title: required(job.title, "title"),
      url: webUrl(job.absolute_url, "url"),
      location: joinTexts(locations),
      department: joinTexts((job.departments ?? []).map((department) => department.name)),
      employmentType: fieldValues(job, /employment|commitment|contract type/i)[0] ?? null,
      seniority: fieldValues(job, /seniority|experience level/i)[0] ?? null,
      ...placeJob([...locations, ...offices].map((text) => ({ text }))),
      postedAt: isoDate(job.first_published),
      // Unescape once to get the HTML, then turn the HTML into text.
      description: textOrNull(htmlToText(decodeEntities(job.content ?? ""))),
    };
  });
}

export const greenhouse: Reader = {
  listJobs: async (boardId, get) => {
    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardId)}/jobs?content=true`;
    return parseGreenhouse(await (await getOk(get, url)).json());
  },
};
