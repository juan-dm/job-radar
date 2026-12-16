// Tests for lib/crawler/recruitee.ts. Run: npm test
// Sample: a real offer from Container xChange's board (16 Dec 2026), cut down.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { parseRecruitee, recruitee } from "../../lib/crawler/recruitee";
import { fakeGet, fixture, jsonFixture } from "./helpers";

describe("parseRecruitee", () => {
  test("reads the offer's fields", () => {
    const [job] = parseRecruitee(jsonFixture("recruitee.json"));
    assert.equal(job.externalId, "2380638");
    assert.equal(job.title, "Sales Executive - US Market");
    assert.equal(job.url, "https://xchange.career/o/sales-executive-us-market");
    assert.equal(job.location, "São Paulo, Brazil");
    assert.equal(job.department, "Sales");
    assert.equal(job.employmentType, "fulltime_permanent");
    assert.equal(job.seniority, "mid_level");
    assert.deepEqual(job.countries, []);
    assert.equal(job.elsewhere, true); // country code BR
    assert.equal(job.postedAt, "2025-12-11T10:13:47.000Z");
    assert.equal(job.description, "✨A little about us\n\nGet to know who we are and what drives our mission.\n\n🚀 Your Impact");
  });

  test("without locations, the offer's own country code is used", () => {
    const [job] = parseRecruitee({
      offers: [{ id: 1, title: "Intern", careers_url: "https://example.recruitee.com/o/intern", country_code: "NL", location: "Amsterdam" }],
    });
    assert.deepEqual(job.countries, ["NL"]);
    assert.equal(job.location, "Amsterdam");
  });
});

describe("recruitee.listJobs", () => {
  test("asks the board's own subdomain", async () => {
    const url = "https://xchange.recruitee.com/api/offers/";
    const { get, urls } = fakeGet({ [url]: fixture("recruitee.json") });
    assert.equal((await recruitee.listJobs("xchange", get)).length, 1);
    assert.deepEqual(urls, [url]);
  });

  test("refuses a board ID that isn't a plain subdomain", async () => {
    const { get, urls } = fakeGet({});
    await assert.rejects(recruitee.listJobs("evil.com/x", get), /can't be part of a web address/);
    assert.deepEqual(urls, []);
  });
});
