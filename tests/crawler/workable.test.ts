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
});

describe("workable.listJobs", () => {
  test("asks for the account with details=true", async () => {
    const url = "https://apply.workable.com/api/v1/widget/accounts/degura?details=true";
    const { get, urls } = fakeGet({ [url]: fixture("workable.json") });
    assert.equal((await workable.listJobs("degura", get)).length, 1);
    assert.deepEqual(urls, [url]);
  });
});
