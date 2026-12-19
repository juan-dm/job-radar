// Tests for lib/public/paths.ts (addresses, sitemap, canonical). Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PublicJob } from "../../lib/public/jobs";
import { absoluteUrl, canonicalPath, companySlugsOf, pathExists, roleCityParamsOf, shownJobs, sitemapPaths } from "../../lib/public/paths";

function job(changes: Partial<PublicJob>): PublicJob {
  return {
    id: 1, title: "t", url: "https://x.test", location: null, countries: [], posted_at: null, first_seen_at: "2026-01-01",
    company_id: 1, company_name: "Acme", company_slug: "acme", company_category: null, level: "intern", role_family: "swe",
    cities: ["London"], work_mode: "not_stated", grad_year_min: null, grad_year_max: null, languages_required: [],
    duration_months: null, start_date: null, visa_sponsorship: "not_stated", student_agreement: "not_stated", deadline: null,
    salary_min: null, salary_max: null, salary_currency: null, salary_period: null, stack: [], ...changes,
  };
}
const jobs = [
  job({ id: 1 }),
  job({ id: 2, role_family: "data", cities: ["Berlin", "München"], company_slug: "beta" }),
];

describe("canonicalPath / absoluteUrl", () => {
  test("drops query, fragment and trailing slash", () => {
    assert.equal(canonicalPath("/jobs/data/berlin?level=intern&year=2027"), "/jobs/data/berlin");
    assert.equal(canonicalPath("/jobs/data/"), "/jobs/data");
    assert.equal(canonicalPath("/#top"), "/");
    assert.equal(canonicalPath(""), "/");
  });
  test("builds absolute addresses without doubled slashes", () => {
    assert.equal(absoluteUrl("https://a.test/", "/jobs?x=1"), "https://a.test/jobs");
    assert.equal(absoluteUrl("https://a.test", "/"), "https://a.test/");
  });
});

describe("page lists", () => {
  test("role × city pages and companies come from the jobs", () => {
    assert.deepEqual(roleCityParamsOf(jobs), [
      { role: "software-engineering", city: "london" },
      { role: "data", city: "berlin" },
      { role: "data", city: "munchen" },
    ]);
    assert.deepEqual(companySlugsOf(jobs), ["acme", "beta"]);
  });
  test("sitemap lists the fixed pages, all six roles, role × city and companies, once each", () => {
    const paths = sitemapPaths(jobs);
    assert.equal(paths.length, 2 + 6 + 3 + 2);
    assert.equal(new Set(paths).size, paths.length);
    assert.ok(paths.includes("/jobs/data/berlin") && paths.includes("/companies/beta") && paths.includes("/jobs/product"));
    assert.ok(paths.every((p) => !p.includes("?")));
  });
  test("shownJobs drops other levels and passed deadlines", () => {
    const shown = shownJobs([job({ id: 1 }), job({ id: 2, level: "other" }), job({ id: 3, deadline: "2026-01-01" })], "2026-06-01");
    assert.deepEqual(shown.map((j) => j.id), [1]);
  });
});

describe("pathExists", () => {
  test("known and unknown addresses", () => {
    assert.equal(pathExists("/jobs/data", jobs), true);
    assert.equal(pathExists("/jobs/nope", jobs), false);
    assert.equal(pathExists("/jobs/data/berlin", jobs), true);
    assert.equal(pathExists("/jobs/data/london", jobs), false); // London has only swe jobs
    assert.equal(pathExists("/jobs/nope/london", jobs), false);
    assert.equal(pathExists("/companies/beta", jobs), true);
    assert.equal(pathExists("/companies/ghost", jobs), false);
  });
});
