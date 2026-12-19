// Tests for the public pages' plain functions (lib/public/jobs.ts). Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  applyFilters,
  citiesOf,
  earlyCareer,
  formatDate,
  formatPay,
  formatStart,
  inCity,
  NO_FILTERS,
  notExpired,
  parseFilters,
  roleBySlug,
  safeHttpUrl,
  slugify,
  sortJobs,
  statsOf,
  type Filters,
  type PublicJob,
} from "../../lib/public/jobs";

let nextId = 1;
/** A valid job; tests change the fields they care about. */
function job(changes: Partial<PublicJob> = {}): PublicJob {
  const id = nextId++;
  return {
    id,
    title: `Job ${id}`,
    url: `https://example.com/jobs/${id}`,
    location: null,
    countries: ["GB"],
    posted_at: null,
    first_seen_at: `2026-12-${String(10 + (id % 9)).padStart(2, "0")}T10:00:00Z`,
    company_id: 1,
    company_name: "Acme",
    company_slug: "acme",
    company_category: null,
    level: "intern",
    role_family: "swe",
    cities: ["London"],
    work_mode: "not_stated",
    grad_year_min: null,
    grad_year_max: null,
    languages_required: [],
    duration_months: null,
    start_date: null,
    visa_sponsorship: "not_stated",
    student_agreement: "not_stated",
    deadline: null,
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    salary_period: null,
    stack: [],
    ...changes,
  };
}

const TODAY = "2026-12-19";
const ids = (jobs: PublicJob[]) => jobs.map((j) => j.id);
const filters = (changes: Partial<Filters>): Filters => ({ ...NO_FILTERS, ...changes });

describe("slugify", () => {
  test("lowercase, no accents, hyphens", () => {
    assert.equal(slugify("Zürich"), "zurich");
    assert.equal(slugify("Frankfurt am Main"), "frankfurt-am-main");
    assert.equal(slugify("  Saint-Denis! "), "saint-denis");
    assert.equal(slugify("Málaga"), "malaga");
  });
  test("a name with no letters or digits gives an empty slug", () => {
    assert.equal(slugify("!!!"), "");
  });
});

describe("roles and levels", () => {
  test("a role is found by its slug", () => {
    assert.equal(roleBySlug("software-engineering")?.family, "swe");
    assert.equal(roleBySlug("nope"), undefined);
  });
  test("only intern, graduate and junior count as early career", () => {
    const jobs = [job({ level: "intern" }), job({ level: "graduate" }), job({ level: "junior" }), job({ level: "other" })];
    assert.deepEqual(earlyCareer(jobs).map((j) => j.level), ["intern", "graduate", "junior"]);
  });
});

describe("cities", () => {
  test("counted, most jobs first, a job in two cities counts for both", () => {
    const jobs = [job({ cities: ["Berlin"] }), job({ cities: ["Berlin", "Munich"] }), job({ cities: ["Munich"] }), job({ cities: ["Berlin"] })];
    assert.deepEqual(citiesOf(jobs), [
      { slug: "berlin", name: "Berlin", count: 3 },
      { slug: "munich", name: "Munich", count: 2 },
    ]);
  });
  test("the same city spelt two ways is one city, named by its commonest spelling", () => {
    const jobs = [job({ cities: ["Zürich"] }), job({ cities: ["Zurich"] }), job({ cities: ["Zurich"] })];
    assert.deepEqual(citiesOf(jobs), [{ slug: "zurich", name: "Zurich", count: 3 }]);
  });
  test("a city listed twice in one job counts once; jobs with no city add nothing", () => {
    assert.deepEqual(citiesOf([job({ cities: ["Paris", "Paris"] }), job({ cities: [] })]), [{ slug: "paris", name: "Paris", count: 1 }]);
  });
  test("inCity picks the jobs in a city by slug", () => {
    const jobs = [job({ cities: ["Köln"] }), job({ cities: ["Berlin"] })];
    assert.deepEqual(ids(inCity(jobs, "koln")), [jobs[0].id]);
  });
});

describe("parseFilters", () => {
  test("nothing in the address means no filters, sorted by deadline", () => {
    assert.deepEqual(parseFilters({}), NO_FILTERS);
  });
  test("reads one value or several, and the year", () => {
    const parsed = parseFilters({ level: ["intern", "junior"], year: "2027", lang: "de", visa: "1", mode: "remote", sort: "newest" });
    assert.deepEqual(parsed, { levels: ["intern", "junior"], gradYear: 2027, languages: ["de"], needsVisa: true, modes: ["remote"], sort: "newest" });
  });
  test("unknown or broken values are ignored, never an error", () => {
    const parsed = parseFilters({ level: ["senior", "intern"], year: "abc", lang: ["xx", "en"], visa: "yes", mode: "moon", sort: "random" });
    assert.deepEqual(parsed, { levels: ["intern"], gradYear: null, languages: ["en"], needsVisa: false, modes: [], sort: "deadline" });
  });
  test("a year outside 2000–2100 is ignored", () => {
    assert.equal(parseFilters({ year: "1999" }).gradYear, null);
    assert.equal(parseFilters({ year: "2101" }).gradYear, null);
  });
});

describe("applyFilters", () => {
  test("with no filters, every early-career job stays", () => {
    const jobs = [job(), job({ level: "graduate" }), job({ level: "junior" })];
    assert.equal(applyFilters(jobs, NO_FILTERS, TODAY).length, 3);
  });
  test("a level filter keeps only those levels", () => {
    const jobs = [job({ level: "intern" }), job({ level: "graduate" })];
    assert.deepEqual(applyFilters(jobs, filters({ levels: ["graduate"] }), TODAY).map((j) => j.level), ["graduate"]);
  });
  test("the 'other' level never shows, even with no level filter", () => {
    assert.equal(applyFilters([job({ level: "other" })], NO_FILTERS, TODAY).length, 0);
  });
  test("a job whose deadline has passed is left out; today's deadline stays", () => {
    const jobs = [job({ deadline: "2026-12-18" }), job({ deadline: "2026-12-19" }), job({ deadline: "2027-01-05" })];
    assert.deepEqual(applyFilters(jobs, NO_FILTERS, TODAY).map((j) => j.deadline), ["2026-12-19", "2027-01-05"]);
  });
  test("graduation year: a stated window must include it; a job that states none stays", () => {
    const inside = job({ grad_year_min: 2026, grad_year_max: 2028 });
    const outside = job({ grad_year_min: 2025, grad_year_max: 2025 });
    const none = job();
    assert.deepEqual(ids(applyFilters([inside, outside, none], filters({ gradYear: 2027 }), TODAY)).sort(), [inside.id, none.id].sort());
  });
  test("graduation year: a window with only one end is checked against that end", () => {
    const from2027 = job({ grad_year_min: 2027, grad_year_max: null });
    const until2026 = job({ grad_year_min: null, grad_year_max: 2026 });
    assert.deepEqual(ids(applyFilters([from2027, until2026], filters({ gradYear: 2028 }), TODAY)), [from2027.id]);
    assert.deepEqual(ids(applyFilters([from2027, until2026], filters({ gradYear: 2025 }), TODAY)), [until2026.id]);
  });
  test("languages: every required language must be one you speak; none required stays", () => {
    const english = job({ languages_required: ["en"] });
    const both = job({ languages_required: ["en", "de"] });
    const none = job();
    const kept = applyFilters([english, both, none], filters({ languages: ["en"] }), TODAY);
    assert.deepEqual(ids(kept).sort(), [english.id, none.id].sort());
  });
  test("visa: 'I need sponsorship' keeps only jobs that say they sponsor", () => {
    const yes = job({ visa_sponsorship: "yes" });
    const kept = applyFilters([yes, job({ visa_sponsorship: "no" }), job()], filters({ needsVisa: true }), TODAY);
    assert.deepEqual(ids(kept), [yes.id]);
  });
  test("work mode: keeps only the chosen ways of working, not 'not stated'", () => {
    const remote = job({ work_mode: "remote" });
    const kept = applyFilters([remote, job({ work_mode: "onsite" }), job()], filters({ modes: ["remote", "hybrid"] }), TODAY);
    assert.deepEqual(ids(kept), [remote.id]);
  });
  test("filters combine", () => {
    const match = job({ level: "intern", languages_required: ["en"], visa_sponsorship: "yes" });
    const wrongLevel = job({ level: "junior", languages_required: ["en"], visa_sponsorship: "yes" });
    const wrongVisa = job({ level: "intern", languages_required: ["en"] });
    const kept = applyFilters([match, wrongLevel, wrongVisa], filters({ levels: ["intern"], languages: ["en"], needsVisa: true }), TODAY);
    assert.deepEqual(ids(kept), [match.id]);
  });
});

describe("sortJobs", () => {
  test("deadline: soonest first, then jobs with none, newest first", () => {
    const late = job({ deadline: "2027-02-01" });
    const soon = job({ deadline: "2026-12-30" });
    const olderNone = job({ first_seen_at: "2026-12-01T00:00:00Z" });
    const newerNone = job({ first_seen_at: "2026-12-15T00:00:00Z" });
    assert.deepEqual(ids(sortJobs([late, olderNone, newerNone, soon], "deadline")), [soon.id, late.id, newerNone.id, olderNone.id]);
  });
  test("newest: by first seen, ignoring deadlines", () => {
    const old = job({ deadline: "2026-12-30", first_seen_at: "2026-12-01T00:00:00Z" });
    const fresh = job({ first_seen_at: "2026-12-15T00:00:00Z" });
    assert.deepEqual(ids(sortJobs([old, fresh], "newest")), [fresh.id, old.id]);
  });
  test("doesn't change the list it is given", () => {
    const list = [job({ deadline: "2027-01-01" }), job({ deadline: "2026-12-25" })];
    const before = ids(list);
    sortJobs(list, "deadline");
    assert.deepEqual(ids(list), before);
  });
});

describe("statsOf", () => {
  test("counts roles, companies and levels", () => {
    const stats = statsOf([job({ company_id: 1 }), job({ company_id: 1, level: "graduate" }), job({ company_id: 2, level: "junior" })]);
    assert.deepEqual([stats.open, stats.companies, stats.byLevel], [3, 2, { intern: 1, graduate: 1, junior: 1 }]);
  });
  test("top stack: by number of jobs, one count per job, same tool in any case is one", () => {
    const stats = statsOf([job({ stack: ["Python", "SQL"] }), job({ stack: ["python", "python"] }), job({ stack: ["Go"] })], 2);
    assert.deepEqual(stats.topStack, [
      { name: "Python", count: 2 },
      { name: "Go", count: 1 },
    ]);
  });
  test("pay: the commonest currency and period, with the lowest and highest figure", () => {
    const gbp = (min: number, max: number) => job({ salary_min: min, salary_max: max, salary_currency: "GBP", salary_period: "year" });
    const stats = statsOf([gbp(30000, 40000), gbp(35000, 45000), job({ salary_min: 2000, salary_max: 2500, salary_currency: "EUR", salary_period: "month" }), job()]);
    assert.deepEqual(stats.pay, { count: 2, min: 30000, max: 45000, currency: "GBP", period: "year" });
  });
  test("no job states pay: null; an empty list is all zeros", () => {
    assert.equal(statsOf([job()]).pay, null);
    assert.deepEqual(statsOf([]), { open: 0, companies: 0, byLevel: { intern: 0, graduate: 0, junior: 0 }, topStack: [], pay: null });
  });
  test("one stated figure counts as min and max", () => {
    const stats = statsOf([job({ salary_min: 1800, salary_max: null, salary_currency: "EUR", salary_period: "month" })]);
    assert.deepEqual(stats.pay, { count: 1, min: 1800, max: 1800, currency: "EUR", period: "month" });
  });
});

describe("formatting", () => {
  test("pay", () => {
    assert.equal(formatPay({ min: 30000, max: 45000, currency: "GBP", period: "year" }), "£30k–£45k a year");
    assert.equal(formatPay({ min: 1800, max: 1800, currency: "EUR", period: "month" }), "€1,800 a month");
    assert.equal(formatPay({ min: 20, max: 25, currency: "CHF", period: "hour" }), "CHF 20–CHF 25 a hour");
  });
  test("start and deadline dates, without time-zone slips", () => {
    assert.equal(formatStart("2027-09"), "Sep 2027");
    assert.equal(formatStart("asap"), "As soon as possible");
    assert.equal(formatDate("2026-12-31"), "31 Dec 2026");
    assert.equal(formatDate("2027-01-01"), "1 Jan 2027");
  });
});

describe("safeHttpUrl", () => {
  test("keeps http and https addresses", () => {
    assert.equal(safeHttpUrl("https://example.com/jobs/1?x=1"), "https://example.com/jobs/1?x=1");
    assert.equal(safeHttpUrl("http://example.com"), "http://example.com/");
  });
  test("refuses javascript:, data:, mailto:, relative and broken addresses", () => {
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>1</script>", "mailto:a@b.c", "/jobs/1", "not a url", "", null, undefined]) {
      assert.equal(safeHttpUrl(bad), null, String(bad));
    }
  });
});

describe("notExpired", () => {
  test("drops jobs whose deadline has passed; keeps today's and undated ones", () => {
    const jobs = [job({ deadline: "2026-12-18" }), job({ deadline: "2026-12-19" }), job()];
    assert.deepEqual(notExpired(jobs, TODAY).length, 2);
  });
});
