// Tests for lib/crawler/due.ts. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { dueBoards, isCrawlable, type Company, type CrawlState } from "../../lib/crawler/due";

const NOW = Date.parse("2026-12-16T12:00:00Z");
const hoursAgo = (hours: number) => new Date(NOW - hours * 60 * 60 * 1000).toISOString();
const hasReader = (ats: string) => ats !== "smartrecruiters" && ats !== "unknown";

const company = (id: number, changes: Partial<Company> = {}): Company => ({
  id,
  slug: `company-${id}`,
  name: `Company ${id}`,
  ats: "greenhouse",
  ats_board_id: `board${id}`,
  board_verified_at: "2026-12-15T10:00:00Z",
  ...changes,
});

const state = (companyId: number, changes: Partial<CrawlState> = {}): CrawlState => ({
  company_id: companyId,
  crawled_at: null,
  attempted_at: null,
  error: null,
  empty_crawls: 0,
  ...changes,
});

describe("isCrawlable", () => {
  test("needs a reader, a board ID and a verified board", () => {
    assert.equal(isCrawlable(company(1), hasReader), true);
    assert.equal(isCrawlable(company(1, { ats: "smartrecruiters" }), hasReader), false);
    assert.equal(isCrawlable(company(1, { ats_board_id: null }), hasReader), false);
    assert.equal(isCrawlable(company(1, { ats_board_id: "" }), hasReader), false);
    assert.equal(isCrawlable(company(1, { board_verified_at: null }), hasReader), false);
  });
});

describe("dueBoards", () => {
  test("never-read boards are due", () => {
    assert.deepEqual(dueBoards([company(1)], [], hasReader, NOW).map((c) => c.id), [1]);
  });

  test("a board read under 20 hours ago isn't due; over 20 hours is", () => {
    const states = [
      state(1, { crawled_at: hoursAgo(19), attempted_at: hoursAgo(19) }),
      state(2, { crawled_at: hoursAgo(21), attempted_at: hoursAgo(21) }),
    ];
    assert.deepEqual(dueBoards([company(1), company(2)], states, hasReader, NOW).map((c) => c.id), [2]);
  });

  test("a board that failed waits 2 hours before the next try", () => {
    const states = [
      state(1, { crawled_at: hoursAgo(30), attempted_at: hoursAgo(1), error: "HTTP 500" }),
      state(2, { attempted_at: hoursAgo(3), error: "HTTP 500" }),
    ];
    assert.deepEqual(dueBoards([company(1), company(2)], states, hasReader, NOW).map((c) => c.id), [2]);
  });

  test("never-read boards first, then the oldest read", () => {
    const companies = [company(1), company(2), company(3), company(4)];
    const states = [
      state(1, { crawled_at: hoursAgo(25), attempted_at: hoursAgo(25) }),
      state(3, { crawled_at: hoursAgo(40), attempted_at: hoursAgo(40) }),
    ];
    assert.deepEqual(dueBoards(companies, states, hasReader, NOW).map((c) => c.id), [2, 4, 3, 1]);
  });

  test("boards that can't be crawled are left out", () => {
    const companies = [company(1, { ats: "unknown" }), company(2, { board_verified_at: null }), company(3)];
    assert.deepEqual(dueBoards(companies, [], hasReader, NOW).map((c) => c.id), [3]);
  });
});
