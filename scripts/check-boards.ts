/**
 * Checks every company's job-board ID against the board's public feed,
 * then writes the results back into data/companies.csv.
 *
 * Run: npx tsx scripts/check-boards.ts
 *      npx tsx scripts/check-boards.ts --force   (ignores the 24 h rule below)
 *
 * For each company on a supported job-board system (ats), it reads the
 * board's open jobs from that system's public API, then sets:
 * - board_job_count: open jobs found (blank if the board doesn't exist)
 * - board_verified_at: time of the check, only when the board had jobs
 * - countries: our countries (GB/ES/DE/FR/NL) among the jobs' locations
 *
 * A board with 0 jobs is never marked verified: some systems answer
 * "200 OK, 0 jobs" for missing or abandoned boards, so 0 can't tell a
 * real board from a wrong ID. Those rows are listed for a manual check.
 *
 * A board must also be the company's own (lib/company-names.ts):
 * - Greenhouse, SmartRecruiters, Workable, Recruitee and Teamtailor report
 *   a company name, which must equal ours after normalising.
 * - Lever and Ashby don't, so at least one job description must mention
 *   our company name. Personio only gives a legal entity ("ottonova
 *   Krankenversicherung AG - 9698"), so it's searched with the descriptions.
 * If not, the row isn't marked verified and is listed. When a mismatch
 * is fine (e.g. a rename), add "board name: <name>" to the row's notes.
 * When the feed can't prove it at all (VMRay's names no company), and a
 * person has checked the board, "board verified manually" in notes skips
 * the ownership check for that row.
 *
 * When countries can't come from a feed (ats=unknown, 0 jobs, board not
 * found, or no jobs in our countries right now), the current value stays
 * and notes gets "countries guessed".
 *
 * Boards verified in the last 24 h are skipped. So are systems whose
 * robots.txt keeps our bot out (BLOCKED_BY_ROBOTS in lib/crawler/readers.ts):
 * their rows are left as they are and listed.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { BLOCKED_BY_ROBOTS } from "../lib/crawler/readers";
import { COMPANIES_CSV, readCompanies, writeCompanies, type CompanyRow } from "../lib/company-csv";
import {
  COUNTRIES,
  countriesInText,
  countryFromCode,
  orderCountries,
  type Country,
} from "../lib/countries";
import { mentionsCompany, sameCompany } from "../lib/company-names";
import { readPersonioFeed, type PersonioPosition } from "../lib/crawler/personio";
import { readTeamtailorFeed, type TeamtailorFeed, type TeamtailorJob } from "../lib/crawler/teamtailor";

// Tells board owners who is calling and where to find out more.
const USER_AGENT = "RoleSnipeBot/0.1 (+https://github.com/juan-dm/rolesnipe)";
// Smallest gap between any two requests.
const DELAY_MS = 1000;
// Bigger gaps for systems that need them: Workable answered
// 429 Too Many Requests when called about once a second.
const MIN_GAP_MS: Record<string, number> = { workable: 5000 };
const TIMEOUT_MS = 15_000;
const RECHECK_AFTER_MS = 24 * 60 * 60 * 1000;
// --force checks every board, even those verified in the last 24 h,
// e.g. after a change to how locations are read.
const FORCE = process.argv.includes("--force");
const GUESSED = "countries guessed";

type Row = CompanyRow;

// ---------- Polite requests ----------

let lastRequestAt = 0;
const lastRequestBySystem = new Map<string, number>();

/** fetch, but first waits so requests stay DELAY_MS apart, and MIN_GAP_MS apart per system. */
async function politeFetch(system: string, url: string): Promise<Response> {
  const readyAt = Math.max(
    lastRequestAt + DELAY_MS,
    (lastRequestBySystem.get(system) ?? 0) + (MIN_GAP_MS[system] ?? DELAY_MS),
  );
  const wait = readyAt - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  lastRequestBySystem.set(system, lastRequestAt);
  return fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

// ---------- Reading each system's answer ----------

// Throws if the API answered with something other than a list,
// so a changed API shows up as an error instead of wrong data.
function listOf<T>(list: unknown): T[] {
  if (!Array.isArray(list)) throw new Error("unexpected response shape");
  return list as T[];
}

function totalFound(body: unknown): number {
  const total = (body as { totalFound?: unknown }).totalFound;
  if (typeof total !== "number") throw new Error("unexpected response shape");
  return total;
}

// Location texts that named none of our countries: how often each
// appeared, and on which boards. Printed at the end, to spot cities
// missing from lib/countries.ts.
const unmatchedTexts = new Map<string, { count: number; boards: Set<string> }>();

/** countriesInText, but also remembers texts that matched nothing, and the board they came from. */
function countriesInFreeText(text: string, board: string): Country[] {
  const found = countriesInText(text);
  if (found.length === 0 && text.trim() !== "") {
    const entry = unmatchedTexts.get(text) ?? { count: 0, boards: new Set<string>() };
    entry.count++;
    entry.boards.add(board);
    unmatchedTexts.set(text, entry);
  }
  return found;
}

// The parts of each system's job data that we read.
type GreenhouseJob = {
  company_name?: string;
  location?: { name?: string };
  metadata?: { name?: string; value?: unknown }[] | null;
};
type LeverPosting = {
  country?: string;
  categories?: { location?: string; allLocations?: string[] };
  openingPlain?: string;
  descriptionPlain?: string;
  descriptionBodyPlain?: string;
  additionalPlain?: string;
};
type AshbyPlace = { location?: string; address?: { postalAddress?: { addressCountry?: string } } };
type AshbyJob = AshbyPlace & { secondaryLocations?: AshbyPlace[]; descriptionPlain?: string };
type WorkableJob = { country?: string; locations?: { countryCode?: string }[] };
type RecruiteeOffer = { company_name?: string; country_code?: string; locations?: { country_code?: string }[] };

// Whether the board is the company's own, and what the board said,
// for the report.
type Identity = { matches: boolean; boardSays: string };

/** For systems that report a company name: it must equal one of ours. */
function byCompanyName(boardNames: string[], ourNames: string[]): Identity {
  const names = [...new Set(boardNames.map((name) => name.trim()).filter((name) => name !== ""))];
  const matches = names.some((board) => ourNames.some((ours) => sameCompany(ours, board)));
  return { matches, boardSays: names.length > 0 ? `name "${names.join('" / "')}"` : "no company name" };
}

/** For systems without a company name: some job description must mention ours. */
function byDescriptions(descriptions: string[], ourNames: string[]): Identity {
  const matches = descriptions.some((text) => ourNames.some((ours) => mentionsCompany(text, ours)));
  return { matches, boardSays: `none of ${descriptions.length} job descriptions mention "${ourNames.join('" or "')}"` };
}

type Board = {
  // Public URLs that list a board's jobs, tried in order until one isn't a 404.
  urls: (id: string) => string[];
  // Turns the answer's text into data. Most systems send JSON, so that's
  // the default; Personio sends XML.
  parse?: (text: string) => unknown;
  // Reads the number of open jobs out of the answer.
  countJobs: (body: unknown) => number;
  // Checks the board is the company's own, from the same JSON answer.
  identify: (body: unknown, ourNames: string[]) => Identity;
  // Our countries among the jobs' locations, from the same JSON answer.
  // (SmartRecruiters makes extra requests instead; see below.)
  // `where` (e.g. "greenhouse/stripe") labels unmatched texts in the report.
  findCountries: (body: unknown, id: string, where: string) => Promise<Country[]>;
};

const BOARDS: Record<string, Board> = {
  greenhouse: {
    urls: (id) => [`https://boards-api.greenhouse.io/v1/boards/${id}/jobs`],
    countJobs: (body) => listOf((body as { jobs?: unknown }).jobs).length,
    // Every job carries company_name.
    identify: (body, ourNames) =>
      byCompanyName(
        listOf<GreenhouseJob>((body as { jobs?: unknown }).jobs).map((job) => job.company_name ?? ""),
        ourNames,
      ),
    // Free text only, e.g. "Cardiff, London or Remote (UK)". Some
    // companies put the work style there ("Hybrid") and the place in a
    // custom field (Cloudflare: "Job Posting Location"), so we also read
    // any custom field with "location" in its name.
    findCountries: async (body, _id, where) => {
      const found: Country[] = [];
      for (const job of listOf<GreenhouseJob>((body as { jobs?: unknown }).jobs)) {
        found.push(...countriesInFreeText(job.location?.name ?? "", where));
        for (const field of job.metadata ?? []) {
          if (!field.name?.toLowerCase().includes("location")) continue;
          const values = Array.isArray(field.value) ? field.value : [field.value];
          for (const value of values) {
            if (typeof value === "string") found.push(...countriesInFreeText(value, where));
          }
        }
      }
      return orderCountries(found);
    },
  },
  lever: {
    // Lever hosts some companies on a separate EU instance.
    urls: (id) => [
      `https://api.lever.co/v0/postings/${id}?mode=json`,
      `https://api.eu.lever.co/v0/postings/${id}?mode=json`,
    ],
    countJobs: (body) => listOf(body).length,
    // No company name in the data, so we look for it in the descriptions.
    // (Not the URLs: they contain the board ID, which proves nothing.)
    identify: (body, ourNames) =>
      byDescriptions(
        listOf<LeverPosting>(body).map((posting) =>
          [posting.openingPlain, posting.descriptionPlain, posting.descriptionBodyPlain, posting.additionalPlain]
            .filter((part) => part)
            .join("\n"),
        ),
        ourNames,
      ),
    // country is a code for the main location only; allLocations (text)
    // lists every location, so we read both.
    findCountries: async (body, _id, where) => {
      const found: Country[] = [];
      for (const posting of listOf<LeverPosting>(body)) {
        const main = countryFromCode(posting.country);
        if (main) found.push(main);
        const all = posting.categories?.allLocations ?? [];
        const texts = all.length > 0 ? all : [posting.categories?.location ?? ""];
        for (const text of texts) found.push(...countriesInFreeText(text, where));
      }
      return orderCountries(found);
    },
  },
  ashby: {
    urls: (id) => [`https://api.ashbyhq.com/posting-api/job-board/${id}`],
    countJobs: (body) => listOf((body as { jobs?: unknown }).jobs).length,
    // No company name in the data, so we look for it in the descriptions.
    identify: (body, ourNames) =>
      byDescriptions(
        listOf<AshbyJob>((body as { jobs?: unknown }).jobs).map((job) => job.descriptionPlain ?? ""),
        ourNames,
      ),
    // Each place (main + secondaryLocations) has a country name such as
    // "United Kingdom"; its free-text name is the fallback.
    findCountries: async (body, _id, where) => {
      const found: Country[] = [];
      for (const job of listOf<AshbyJob>((body as { jobs?: unknown }).jobs)) {
        for (const place of [job, ...(job.secondaryLocations ?? [])]) {
          const countryName = place.address?.postalAddress?.addressCountry;
          found.push(...(countryName ? countriesInText(countryName) : countriesInFreeText(place.location ?? "", where)));
        }
      }
      return orderCountries(found);
    },
  },
  workable: {
    urls: (id) => [`https://apply.workable.com/api/v1/widget/accounts/${id}`],
    countJobs: (body) => listOf((body as { jobs?: unknown }).jobs).length,
    // The account's name.
    identify: (body, ourNames) => byCompanyName([String((body as { name?: unknown }).name ?? "")], ourNames),
    // locations[].countryCode is a 2-letter code; the job's country name
    // is the fallback.
    findCountries: async (body) => {
      const found: Country[] = [];
      for (const job of listOf<WorkableJob>((body as { jobs?: unknown }).jobs)) {
        const locations = job.locations ?? [];
        for (const location of locations) {
          const country = countryFromCode(location.countryCode);
          if (country) found.push(country);
        }
        if (locations.length === 0) found.push(...countriesInText(job.country ?? ""));
      }
      return orderCountries(found);
    },
  },
  smartrecruiters: {
    // limit=1: we only need the total, not the postings themselves.
    urls: (id) => [`https://api.smartrecruiters.com/v1/companies/${id}/postings?limit=1`],
    countJobs: totalFound,
    // Each posting carries company.name; we have the first one.
    identify: (body, ourNames) => {
      const postings = listOf<{ company?: { name?: string } }>((body as { content?: unknown }).content);
      return byCompanyName([postings[0]?.company?.name ?? ""], ourNames);
    },
    // Jobs come in pages of 100, so instead of reading every page we ask
    // for each of our countries with the country filter: 5 requests.
    findCountries: async (_body, id) => {
      const found: Country[] = [];
      for (const country of COUNTRIES) {
        const res = await politeFetch(
          "smartrecruiters",
          `https://api.smartrecruiters.com/v1/companies/${id}/postings?limit=1&country=${country.toLowerCase()}`,
        );
        if (!res.ok) throw new Error(`HTTP ${res.status} on the ${country} filter`);
        if (totalFound(await res.json()) > 0) found.push(country);
      }
      return found;
    },
  },
  recruitee: {
    // Lists published offers only.
    urls: (id) => [`https://${id}.recruitee.com/api/offers/`],
    countJobs: (body) => listOf((body as { offers?: unknown }).offers).length,
    // Every offer carries company_name.
    identify: (body, ourNames) =>
      byCompanyName(
        listOf<RecruiteeOffer>((body as { offers?: unknown }).offers).map((offer) => offer.company_name ?? ""),
        ourNames,
      ),
    // Each of an offer's locations has a 2-letter country_code; the
    // offer's own country_code is the fallback.
    findCountries: async (body) => {
      const found: Country[] = [];
      for (const offer of listOf<RecruiteeOffer>((body as { offers?: unknown }).offers)) {
        const codes = (offer.locations ?? []).map((location) => location.country_code);
        for (const code of codes.length > 0 ? codes : [offer.country_code]) {
          const country = countryFromCode(code);
          if (country) found.push(country);
        }
      }
      return orderCountries(found);
    },
  },
  personio: {
    // .de and .com serve the same board, so one address is enough. A
    // company can switch its feed off: then it's 404, though its careers
    // page still works (Getsafe, 16 Dec 2026).
    urls: (id) => [`https://${id}.jobs.personio.de/xml`],
    parse: readPersonioFeed,
    countJobs: (body) => listOf(body).length,
    // No clean company name: search the legal entity and the descriptions.
    identify: (body, ourNames) =>
      byDescriptions(
        listOf<PersonioPosition>(body).map((position) => `${position.subcompany}\n${position.description}`),
        ourNames,
      ),
    // Offices are city names in the local language ("München", "Köln").
    findCountries: async (body, _id, where) => {
      const found: Country[] = [];
      for (const position of listOf<PersonioPosition>(body)) {
        for (const office of position.offices) found.push(...countriesInFreeText(office, where));
      }
      return orderCountries(found);
    },
  },
  teamtailor: {
    // The feed's first page only: job count and countries stop at 100 jobs.
    // Enough to check the board exists and is the company's own.
    urls: (id) => [`https://${id}.teamtailor.com/jobs.rss`],
    parse: readTeamtailorFeed,
    countJobs: (body) => listOf((body as TeamtailorFeed).jobs).length,
    // The feed's title is the company name.
    identify: (body, ourNames) => byCompanyName([(body as TeamtailorFeed).company], ourNames),
    // Each place has a country name ("France"); its city or name is the fallback.
    findCountries: async (body, _id, where) => {
      const found: Country[] = [];
      for (const job of listOf<TeamtailorJob>((body as TeamtailorFeed).jobs)) {
        for (const place of job.places) {
          found.push(...(place.country ? countriesInText(place.country) : countriesInFreeText(place.city || place.name, where)));
        }
      }
      return orderCountries(found);
    },
  },
};

// ---------- Checking one board ----------

type Result =
  | { status: "ok"; jobCount: number; countries: Country[] }
  | { status: "zero_jobs"; jobCount: number }
  | { status: "name_mismatch"; jobCount: number; boardSays: string }
  | { status: "not_found" }
  | { status: "error"; message: string };

// ownerChecked: a person has confirmed the board is the company's, so
// the ownership check is skipped (see "board verified manually" below).
// Keep it rare: a wrong board ID with this flag would never be caught.
async function checkBoard(
  system: string,
  board: Board,
  id: string,
  ourNames: string[],
  ownerChecked: boolean,
): Promise<Result> {
  try {
    const safeId = encodeURIComponent(id);
    for (const url of board.urls(safeId)) {
      const res = await politeFetch(system, url);
      if (res.status === 404) continue;
      if (!res.ok) return { status: "error", message: `HTTP ${res.status}` };
      const body: unknown = board.parse ? board.parse(await res.text()) : await res.json();
      const jobCount = board.countJobs(body);
      if (jobCount === 0) return { status: "zero_jobs", jobCount };
      const identity = board.identify(body, ourNames);
      if (!identity.matches && !ownerChecked) return { status: "name_mismatch", jobCount, boardSays: identity.boardSays };
      return { status: "ok", jobCount, countries: await board.findCountries(body, safeId, `${system}/${id}`) };
    }
    return { status: "not_found" };
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

// ---------- The "countries guessed" marker in notes ----------

function noteParts(row: Row): string[] {
  return row.notes.split(";").map((part) => part.trim()).filter((part) => part !== "");
}

function isGuessed(row: Row): boolean {
  return noteParts(row).includes(GUESSED);
}

/** Adds or removes the marker, keeping the rest of the notes as they are. */
function markGuessed(row: Row, guessed: boolean) {
  const parts = noteParts(row).filter((part) => part !== GUESSED);
  if (guessed) parts.push(GUESSED);
  row.notes = parts.join("; ");
}

// ---------- Names a board may use for this company ----------

const BOARD_NAME = "board name:";
const VERIFIED_MANUALLY = "board verified manually";

/** Our name, plus any "board name: X" accepted by hand in notes (e.g. after a rename). */
function acceptedNames(row: Row): string[] {
  const extra = noteParts(row)
    .filter((part) => part.toLowerCase().startsWith(BOARD_NAME))
    .map((part) => part.slice(BOARD_NAME.length).trim());
  return [row.name, ...extra];
}

/** True if notes say a person confirmed the board, e.g. "board verified manually: live job link". */
function checkedByHand(row: Row): boolean {
  return noteParts(row).some((part) => part.toLowerCase().startsWith(VERIFIED_MANUALLY));
}

// ---------- Main ----------

async function main() {
  const rows = readCompanies();

  // Saved after every board, so stopping halfway (Ctrl-C, crash) keeps
  // the results so far.
  const save = () => writeCompanies(rows);

  const counts: Record<Result["status"], number> = {
    ok: 0,
    zero_jobs: 0,
    name_mismatch: 0,
    not_found: 0,
    error: 0,
  };
  const problems: string[] = [];
  const nameMismatches: string[] = [];
  const countryChanges: string[] = [];
  const noLocalJobs: Row[] = [];
  const unknownAts: Row[] = [];
  const blocked: Row[] = [];
  let skippedRecent = 0;
  const started = Date.now();

  for (const row of rows) {
    if (row.ats === "unknown") {
      markGuessed(row, true);
      unknownAts.push(row);
      continue;
    }
    if (Object.hasOwn(BLOCKED_BY_ROBOTS, row.ats)) {
      blocked.push(row);
      continue;
    }
    const board = BOARDS[row.ats];
    if (!board || !row.ats_board_id) {
      counts.error++;
      problems.push(`${row.name}: invalid ats "${row.ats}" or missing ats_board_id`);
      continue;
    }
    const checkedAgo = Date.now() - Date.parse(row.board_verified_at);
    if (!FORCE && row.board_verified_at !== "" && checkedAgo < RECHECK_AFTER_MS) {
      skippedRecent++;
      continue;
    }

    const byHand = checkedByHand(row);
    const result = await checkBoard(row.ats, board, row.ats_board_id, acceptedNames(row), byHand);
    counts[result.status]++;
    const where = `${row.ats}/${row.ats_board_id}`;

    if (result.status === "ok") {
      row.board_job_count = String(result.jobCount);
      row.board_verified_at = new Date().toISOString();
      if (result.countries.length > 0) {
        const countries = result.countries.join("|");
        if (countries !== row.countries) countryChanges.push(`${row.name}: ${row.countries} → ${countries}`);
        row.countries = countries;
        markGuessed(row, false);
      } else {
        // The table needs at least one country, so keep the old value.
        markGuessed(row, true);
        noLocalJobs.push(row);
      }
    } else if (result.status === "zero_jobs") {
      row.board_job_count = "0";
      row.board_verified_at = "";
      markGuessed(row, true);
      problems.push(`${row.name}: 0 jobs on ${where}. Real board with no openings, or wrong ID? Check by hand.`);
    } else if (result.status === "name_mismatch") {
      // The board has jobs, but maybe not this company's: record the
      // count, but don't verify it or take countries from it.
      row.board_job_count = String(result.jobCount);
      row.board_verified_at = "";
      markGuessed(row, true);
      nameMismatches.push(
        `${row.name} (${where}, ${result.jobCount} jobs): ${result.boardSays}. ` +
          `If it's the right board, add "board name: <name>" to notes; otherwise fix the board ID.`,
      );
    } else if (result.status === "not_found") {
      row.board_job_count = "";
      row.board_verified_at = "";
      markGuessed(row, true);
      problems.push(`${row.name}: ${where} not found (404). Wrong ID or wrong system.`);
    } else {
      // Network trouble or a server error says nothing about the board,
      // so keep whatever the last successful check recorded.
      problems.push(`${row.name}: ${where} failed (${result.message}). Row left unchanged; rerun later.`);
    }

    const details =
      result.status === "ok"
        ? ` ${result.jobCount} jobs, ${result.countries.join("|") || "none of our countries"}${byHand ? " (owner checked by hand)" : ""}`
        : "";
    console.log(`${result.status.padEnd(9)} ${row.name} (${where})${details}`);
    save();
  }

  save();

  const checked = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`\nChecked ${checked} boards in ${seconds} s (skipped ${skippedRecent} verified in the last 24 h)`);
  console.log(`  ok             ${counts.ok}`);
  console.log(`  zero_jobs      ${counts.zero_jobs}  (not marked verified)`);
  console.log(`  name_mismatch  ${counts.name_mismatch}  (not marked verified)`);
  console.log(`  not_found      ${counts.not_found}`);
  console.log(`  error          ${counts.error}`);

  if (nameMismatches.length > 0) {
    console.log(`\nBoard name doesn't match ours (${nameMismatches.length}):`);
    for (const mismatch of nameMismatches) console.log(`  - ${mismatch}`);
    process.exitCode = 1;
  }

  if (countryChanges.length > 0) {
    console.log(`\nCountries changed (${countryChanges.length}):`);
    for (const change of countryChanges) console.log(`  - ${change}`);
  }

  if (noLocalJobs.length > 0) {
    console.log(`\nNo open jobs in our countries right now, countries kept (${noLocalJobs.length}):`);
    for (const row of noLocalJobs) console.log(`  - ${row.name}`);
  }

  if (blocked.length > 0) {
    console.log(`\nNot checked, robots.txt keeps our bot out (${blocked.length}):`);
    for (const row of blocked) console.log(`  - ${row.name} (${row.ats}: ${BLOCKED_BY_ROBOTS[row.ats]})`);
  }
  console.log(`\nUnsupported job-board system (ats=unknown): ${unknownAts.length} of ${rows.length} companies`);
  for (const row of unknownAts) console.log(`  - ${row.name} (${row.category})`);

  console.log(`\nCountries still guessed: ${rows.filter(isGuessed).length} of ${rows.length} companies`);

  if (unmatchedTexts.size > 0) {
    const top = [...unmatchedTexts].sort((a, b) => b[1].count - a[1].count).slice(0, 20);
    console.log(`\nLocation texts with none of our countries (top ${top.length} of ${unmatchedTexts.size}):`);
    for (const [text, { count, boards }] of top) {
      const names = [...boards];
      const shown = names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3} more` : "");
      console.log(`  ${String(count).padStart(4)}× ${text}  (${shown})`);
    }
  }

  if (problems.length > 0) {
    console.log(`\nTo fix (${problems.length}):`);
    for (const problem of problems) console.log(`  - ${problem}`);
    process.exitCode = 1;
  }
  console.log(`\nResults written to ${COMPANIES_CSV}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
