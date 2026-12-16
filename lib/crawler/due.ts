/**
 * Which boards a crawl run should read, and in what order. No database
 * here: store.ts loads the companies and their crawl_state rows, this
 * file picks from them.
 */

/** A company row: the columns the crawler needs. */
export type Company = {
  id: number;
  slug: string;
  name: string;
  ats: string;
  ats_board_id: string | null;
  board_verified_at: string | null;
};

/** A crawl_state row: what happened the last time we read the board. */
export type CrawlState = {
  company_id: number;
  crawled_at: string | null;
  attempted_at: string | null;
  error: string | null;
  empty_crawls: number;
};

const HOUR = 60 * 60 * 1000;
/** A board read successfully is read again after this long. */
export const RECRAWL_AFTER_MS = 20 * HOUR;
/** A board whose last try failed is tried again after this long. */
export const RETRY_AFTER_MS = 2 * HOUR;

/**
 * A board we can crawl at all: its system has a reader (`hasReader`),
 * it has a board ID, and check-boards verified it (board_verified_at).
 */
export function isCrawlable(company: Company, hasReader: (ats: string) => boolean): boolean {
  return hasReader(company.ats) && Boolean(company.ats_board_id) && company.board_verified_at !== null;
}

/** How long ago a timestamp was, in ms; Infinity for never (null). Postgres always sends valid timestamps. */
function ago(time: string | null, now: number): number {
  return time === null ? Infinity : now - Date.parse(time);
}

/**
 * The crawlable boards that are due: not read successfully in the last
 * 20 hours, and not tried in the last 2 hours (so a failing board isn't
 * called every run). Never-read boards come first, then the oldest.
 */
export function dueBoards(
  companies: Company[],
  states: CrawlState[],
  hasReader: (ats: string) => boolean,
  now: number,
): Company[] {
  const stateOf = new Map(states.map((state) => [state.company_id, state]));
  const lastCrawled = (company: Company) => ago(stateOf.get(company.id)?.crawled_at ?? null, now);

  return companies
    .filter((company) => {
      if (!isCrawlable(company, hasReader)) return false;
      const state = stateOf.get(company.id);
      return (
        ago(state?.crawled_at ?? null, now) >= RECRAWL_AFTER_MS &&
        ago(state?.attempted_at ?? null, now) >= RETRY_AFTER_MS
      );
    })
    .sort((a, b) => {
      const [agoA, agoB] = [lastCrawled(a), lastCrawled(b)];
      // Equal (including two never-read boards): lowest id first, so the order is stable.
      if (agoA === agoB) return a.id - b.id;
      // Longest ago first; never (Infinity) is the longest.
      return agoA > agoB ? -1 : 1;
    });
}
