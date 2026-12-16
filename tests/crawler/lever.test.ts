// Tests for lib/crawler/lever.ts. Run: npm test
// Sample: a real posting from Kaiko's board (EU instance, 16 Dec 2026), cut down.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { lever, parseLever } from "../../lib/crawler/lever";
import { BoardNotFoundError } from "../../lib/crawler/fetch";
import { fakeGet, fixture, jsonFixture } from "./helpers";

describe("parseLever", () => {
  const [job] = parseLever(jsonFixture("lever.json"));

  test("reads the posting's fields", () => {
    assert.equal(job.externalId, "08c1f591-5bcc-4f1e-b2b6-dddf40a8bdf9");
    assert.equal(job.title, "AI Business Operations Intern");
    assert.equal(job.url, "https://jobs.eu.lever.co/kaiko/08c1f591-5bcc-4f1e-b2b6-dddf40a8bdf9");
    assert.equal(job.location, "Paris");
    assert.equal(job.department, "Operations & Corporate Strategy");
    assert.equal(job.employmentType, "Internship");
    assert.deepEqual(job.countries, ["FR"]);
    assert.equal(job.postedAt, "2026-11-10T09:43:03.661Z"); // createdAt is in milliseconds
  });

  test("the description is the main text, then each titled section", () => {
    assert.equal(job.description, "About Kaiko\n\nMissions & Responsibilities\n1. Build agentic productivity\n\nAbout you\nMust have");
  });

  test("the main location's code and every location text both count", () => {
    const [multi] = parseLever([
      {
        id: "x",
        text: "Engineer",
        hostedUrl: "https://jobs.lever.co/example/x",
        country: "US",
        categories: { allLocations: ["New York, NY", "London"] },
      },
    ]);
    assert.deepEqual(multi.countries, ["GB"]);
    assert.equal(multi.elsewhere, true);
    assert.equal(multi.location, "New York, NY; London");
  });
});

describe("lever.listJobs", () => {
  const us = "https://api.lever.co/v0/postings/kaiko?mode=json";
  const eu = "https://api.eu.lever.co/v0/postings/kaiko?mode=json";

  test("tries the EU instance after a 404 on the US one", async () => {
    const { get, urls } = fakeGet({ [eu]: fixture("lever.json") });
    assert.equal((await lever.listJobs("kaiko", get)).length, 1);
    assert.deepEqual(urls, [us, eu]);
  });

  test("not found on either instance is BoardNotFoundError", async () => {
    await assert.rejects(lever.listJobs("kaiko", fakeGet({}).get), BoardNotFoundError);
  });

  test("a server error on the first instance stops there", async () => {
    const { get, urls } = fakeGet({ [us]: 503, [eu]: fixture("lever.json") });
    await assert.rejects(lever.listJobs("kaiko", get), /HTTP 503/);
    assert.deepEqual(urls, [us]);
  });
});
