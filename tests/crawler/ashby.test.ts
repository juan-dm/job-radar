// Tests for lib/crawler/ashby.ts. Run: npm test
// Sample: a real job from trawa's board (16 Dec 2026), cut down, plus a
// made-up unlisted job that must be skipped.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ashby, parseAshby } from "../../lib/crawler/ashby";
import { fakeGet, fixture, jsonFixture } from "./helpers";

describe("parseAshby", () => {
  const jobs = parseAshby(jsonFixture("ashby.json"));

  test("skips jobs that aren't listed", () => {
    assert.deepEqual(jobs.map((job) => job.externalId), ["2fd49ff1-1efd-4e64-b06b-1b370345e2a6"]);
  });

  test("reads the job's fields", () => {
    const [job] = jobs;
    assert.equal(job.title, "Customer Success Manager - Renewable Supply");
    assert.equal(job.url, "https://jobs.ashbyhq.com/trawa/2fd49ff1-1efd-4e64-b06b-1b370345e2a6");
    assert.equal(job.location, "Berlin HQ");
    assert.equal(job.department, "Business Operations");
    assert.equal(job.employmentType, "FullTime");
    assert.deepEqual(job.countries, ["DE"]); // from the address's country, not "Berlin HQ"
    assert.equal(job.postedAt, "2026-10-09T11:17:42.483Z");
    assert.ok(job.description?.startsWith("Customer Success Manager - Renewable Supply\n\nFestanstellung"));
  });

  test("reads secondary locations too", () => {
    const [job] = parseAshby({
      jobs: [
        {
          id: "y",
          title: "Engineer",
          jobUrl: "https://jobs.ashbyhq.com/example/y",
          location: "Paris",
          address: { postalAddress: { addressCountry: "France" } },
          secondaryLocations: [{ location: "Remote (Spain)" }],
        },
      ],
    });
    assert.deepEqual(job.countries, ["ES", "FR"]);
    assert.equal(job.location, "Paris; Remote (Spain)");
  });
});

describe("ashby.listJobs", () => {
  test("asks for the board's job list", async () => {
    const url = "https://api.ashbyhq.com/posting-api/job-board/trawa";
    const { get, urls } = fakeGet({ [url]: fixture("ashby.json") });
    assert.equal((await ashby.listJobs("trawa", get)).length, 1);
    assert.deepEqual(urls, [url]);
  });
});
