/**
 * Reads one job listing with the model and returns its fields (build plan
 * step 4). The listing goes in as plain text with emails and phone
 * numbers removed (redact.ts); the answer comes back as JSON in the
 * prompt version's shape and is checked again here before anything is
 * stored.
 *
 * An answer that can't be used (not JSON, fails the schema, cut off) is
 * asked for once more; after 2 tries the job gets a failed result, which
 * run.ts stores as an error row. Rate limits, timeouts and server errors
 * are not the job's fault: they're thrown, so the job gets no row and is
 * read again next run (docs/decisions.md, "Which failures get a row").
 */
import { z } from "zod";
import { addUsage, NO_USAGE, type Llm, type LlmReply, type Usage } from "./llm";
import type { Prompt } from "./prompts";
import type { Fields } from "./prompts/v1/schema";
import type { Limiter } from "./rate-limit";
import { redact } from "./redact";

/** What the model is told about a job, from the jobs table. */
export type Listing = {
  title: string;
  company: string;
  location: string | null;
  countries: string[];
  employmentType: string | null;
  department: string | null;
  postedAt: string | null;
  description: string | null;
};

/**
 * Longest description sent, in characters (about 7,500 tokens). 9 in 10
 * descriptions are under 9,700 characters; longer ones are cut, keeping
 * the start, where the role and requirements usually are.
 */
export const MAX_DESCRIPTION_CHARS = 30_000;

/** Tries per job when the answer can't be used. */
const TRIES = 2;

export type Extraction =
  | { ok: true; fields: Fields; usage: Usage; tries: number }
  | { ok: false; error: string; usage: Usage; tries: number };

export async function extractJob(
  listing: Listing,
  deps: { llm: Llm; limiter: Limiter; prompt: Prompt },
): Promise<Extraction> {
  const request = { system: deps.prompt.instructions, user: listingText(listing), jsonSchema: deps.prompt.jsonSchema };
  let usage = NO_USAGE;
  let problem = "";
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const reply = await deps.limiter.call((timeoutMs) => deps.llm.generateJson(request, { timeoutMs }));
    usage = addUsage(usage, reply.usage);
    const result = readReply(reply, deps.prompt.schema);
    if (result.ok) return { ok: true, fields: result.fields, usage, tries: attempt };
    problem = result.problem;
  }
  return { ok: false, error: `no usable answer in ${TRIES} tries: ${problem}`.slice(0, 500), usage, tries: TRIES };
}

/** The listing as the model sees it: a few labelled lines, then the description. */
export function listingText(listing: Listing): string {
  const lines = [`Title: ${listing.title}`, `Company: ${listing.company}`];
  if (listing.location) lines.push(`Location: ${listing.location}`);
  if (listing.countries.length > 0) lines.push(`Countries: ${listing.countries.join(", ")}`);
  if (listing.employmentType) lines.push(`Employment type: ${listing.employmentType}`);
  if (listing.department) lines.push(`Department: ${listing.department}`);
  // The date matters for "from September": the prompt picks the next such month.
  if (listing.postedAt) lines.push(`Posted: ${listing.postedAt.slice(0, 10)}`);

  let description = listing.description?.trim() ?? "";
  if (description.length > MAX_DESCRIPTION_CHARS) {
    description = `${description.slice(0, MAX_DESCRIPTION_CHARS)}\n[description cut here]`;
  }
  lines.push("", "Description:", description ? redact(description) : "(no description)");
  return lines.join("\n");
}

/** Checks one answer: present, JSON, in the schema's shape, and consistent. */
export function readReply(
  reply: LlmReply,
  schema: z.ZodType<Fields>,
): { ok: true; fields: Fields } | { ok: false; problem: string } {
  if (reply.problem) return { ok: false, problem: reply.problem };
  if (!reply.text) return { ok: false, problem: "the answer was empty" };
  let json: unknown;
  try {
    json = JSON.parse(reply.text);
  } catch {
    return { ok: false, problem: "the answer wasn't JSON" };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "answer"}: ${i.message}`);
    return { ok: false, problem: `the answer didn't fit the schema (${issues.join("; ")})` };
  }
  const fields = tidy(parsed.data);
  const inconsistent = checkRanges(fields);
  if (inconsistent) return { ok: false, problem: inconsistent };
  return { ok: true, fields };
}

/** Same spelling every time: trimmed, no blanks or repeats, "de" and "EUR". */
function tidy(fields: Fields): Fields {
  return {
    ...fields,
    cities: unique(fields.cities),
    languages_required: unique(fields.languages_required.map((code) => code.toLowerCase())),
    salary_currency: fields.salary_currency?.toUpperCase() ?? null,
    // Prompt v3 accepts "2027-09-01"; the database stores "2027-09" ("asap" stays).
    start_date: fields.start_date?.slice(0, 7) ?? null,
    // The prompt asks for at most 15, most important first.
    stack: unique(fields.stack).slice(0, 15),
  };
}

/**
 * Trimmed, without blanks, and without repeats that differ only in case.
 * Keeps the first spelling. Also drops NUL characters, which Postgres
 * refuses in text.
 */
function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of values) {
    const value = raw.replaceAll("\0", "").trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    kept.push(value);
  }
  return kept;
}

/** The table's two range checks (min ≤ max), so a bad answer is asked again instead of failing on insert. */
function checkRanges(fields: Fields): string | null {
  const { grad_year_min: gMin, grad_year_max: gMax, salary_min: sMin, salary_max: sMax } = fields;
  if (gMin !== null && gMax !== null && gMin > gMax) return `grad_year_min ${gMin} is after grad_year_max ${gMax}`;
  if (sMin !== null && sMax !== null && sMin > sMax) return `salary_min ${sMin} is above salary_max ${sMax}`;
  return null;
}
