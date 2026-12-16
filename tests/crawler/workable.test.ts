// Tests for lib/crawler/workable.ts. Run: npm test
// Sample: a real job from Degura's account (16 Dec 2026), cut down.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { parseWorkable, workable } from "../../lib/crawler/workable";
import { fakeGet, fixture, jsonFixture } from "./helpers";

describe("parseWorkable", () => {
  test("reads the job's fields", () => {
    const [job] = parseWorkable(jsonFixture("workable.json"));
    assert.equal(job.externalId, "E254CFE6A1");
    assert.equal(job.title, "B2B Sales Manager (m/w/d)");
    assert.equal(job.url, "https://apply.workable.com/j/E254CFE6A1");
    assert.equal(job.location, "Berlin, Germany");
    assert.equal(job.department, "Sales");
    assert.equal(job.employmentType, "Full-time");
    assert.equal(job.seniority, null); // "experience" is empty
    assert.deepEqual(job.countries, ["DE"]);
    assert.equal(job.postedAt, "2026-12-11T00:00:00.000Z");
    assert.ok(job.description?.startsWith("Degura ist ein Insurance Tech"));
  });

  test("without locations, the job's own country and city are used", () => {
    const [job] = parseWorkable({
      jobs: [{ shortcode: "Z", title: "Intern", url: "https://apply.workable.com/j/Z", country: "Netherlands", city: "Utrecht" }],
    });
    assert.deepEqual(job.countries, ["NL"]);
    assert.equal(job.location, "Utrecht, Netherlands");
  });

  test("a job listed once per place becomes one job with every place", () => {
    // How Deblock's account lists one job offered in four countries.
    const copy = (country: string, countryCode: string, city = "") => ({
      shortcode: "394C743104",
      title: "Finance Manager",
      url: "https://apply.workable.com/j/394C743104",
      description: "<p>Same text in every copy</p>",
      country,
      city,
      locations: [{ country, countryCode, city }],
    });
    const jobs = parseWorkable({
      jobs: [copy("Spain", "ES"), copy("Poland", "PL"), copy("France", "FR"), copy("United Kingdom", "GB", "London")],
    });
    assert.equal(jobs.length, 1);
    assert.deepEqual(jobs[0].countries, ["GB", "ES", "FR"]);
    assert.equal(jobs[0].elsewhere, true); // Poland
    assert.equal(jobs[0].location, "Spain; Poland; France; London, United Kingdom");
    assert.equal(jobs[0].description, "Same text in every copy");
  });
});

describe("workable.listJobs", () => {
  test("asks for the account with details=true", async () => {
    const url = "https://apply.workable.com/api/v1/widget/accounts/degura?details=true";
    const { get, urls } = fakeGet({ [url]: fixture("workable.json") });
    assert.equal((await workable.listJobs("degura", get)).length, 1);
    assert.deepEqual(urls, [url]);
  });
});
