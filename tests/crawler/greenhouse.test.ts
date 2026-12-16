// Tests for lib/crawler/greenhouse.ts. Run: npm test
// Sample: a real job from charles's board (16 Dec 2026), cut down, plus
// a made-up US intern job that uses custom fields.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { greenhouse, parseGreenhouse } from "../../lib/crawler/greenhouse";
import { BoardNotFoundError } from "../../lib/crawler/fetch";
import { fakeGet, fixture, jsonFixture } from "./helpers";

describe("parseGreenhouse", () => {
  const [real, madeUp] = parseGreenhouse(jsonFixture("greenhouse.json"));

  test("reads a real job's fields", () => {
    assert.equal(real.externalId, "4982651101");
    assert.equal(real.title, "Business Development Representative (German Speaker) (m/f/d)");
    assert.equal(real.url, "https://job-boards.eu.greenhouse.io/charles/jobs/4982651101");
    assert.equal(real.location, "Berlin, hybrid");
    assert.equal(real.department, "Sales");
    assert.deepEqual(real.countries, ["DE"]);
    assert.equal(real.elsewhere, false);
    assert.equal(real.postedAt, "2026-09-22T11:39:25.000Z"); // first_published, in UTC
  });

  test("unescapes the description twice: once to HTML, then to text", () => {
    assert.ok(real.description?.startsWith("Business Development Representative (m/w/d)\n\nPermanent employee"));
    assert.equal(madeUp.description, "Made-up job & test.");
  });

  test("reads location and employment type from custom fields", () => {
    assert.equal(madeUp.location, "Hybrid; San Francisco, CA");
    assert.equal(madeUp.employmentType, "Intern");
    assert.deepEqual(madeUp.countries, []);
    assert.equal(madeUp.elsewhere, true);
    assert.equal(madeUp.postedAt, null); // no first_published, and updated_at isn't a posting date
  });

  test("throws if the answer has no jobs list", () => {
    assert.throws(() => parseGreenhouse({ error: "x" }), /jobs is not a list/);
  });

  test("a job whose link isn't a web address makes the whole list fail", () => {
    assert.throws(
      () => parseGreenhouse({ jobs: [{ id: 1, title: "X", absolute_url: "javascript:alert(1)" }] }),
      /isn't a web address/,
    );
  });
});

describe("greenhouse.listJobs", () => {
  const url = "https://boards-api.greenhouse.io/v1/boards/charles/jobs?content=true";

  test("asks for the board with content=true", async () => {
    const { get, urls } = fakeGet({ [url]: fixture("greenhouse.json") });
    assert.equal((await greenhouse.listJobs("charles", get)).length, 2);
    assert.deepEqual(urls, [url]);
  });

  test("a missing board is BoardNotFoundError; a server error throws too", async () => {
    await assert.rejects(greenhouse.listJobs("charles", fakeGet({}).get), BoardNotFoundError);
    await assert.rejects(greenhouse.listJobs("charles", fakeGet({ [url]: 500 }).get), /HTTP 500/);
  });
});
