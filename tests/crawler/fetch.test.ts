// Tests for lib/crawler/fetch.ts. Run: npm test
// No network: `get` is a stand-in that returns a ready-made response.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { BoardNotFoundError, expectList, getOk, required, webUrl } from "../../lib/crawler/fetch";

const answer = (status: number) => async () => new Response("{}", { status });

describe("getOk", () => {
  test("returns 2xx responses", async () => {
    const res = await getOk(answer(200), "https://example.com/feed");
    assert.equal(res.status, 200);
  });
  test("throws BoardNotFoundError on 404", async () => {
    await assert.rejects(getOk(answer(404), "https://example.com/feed"), BoardNotFoundError);
  });
  test("throws with the status on other errors", async () => {
    await assert.rejects(getOk(answer(429), "https://example.com/feed"), /HTTP 429/);
  });
});

describe("expectList and required", () => {
  test("expectList accepts lists only", () => {
    assert.deepEqual(expectList([1, 2], "jobs"), [1, 2]);
    assert.throws(() => expectList({ jobs: [] }, "jobs"), /jobs is not a list/);
  });
  test("required accepts non-empty text or numbers", () => {
    assert.equal(required(4982651101, "id"), "4982651101");
    assert.equal(required(" abc ", "id"), "abc");
    assert.throws(() => required("", "id"), /a job has no id/);
    assert.throws(() => required(undefined, "url"), /a job has no url/);
  });
});

describe("webUrl", () => {
  test("accepts http and https links", () => {
    assert.equal(webUrl("https://jobs.lever.co/x/1", "url"), "https://jobs.lever.co/x/1");
    assert.equal(webUrl("HTTP://example.com", "url"), "HTTP://example.com");
  });
  test("refuses other schemes and missing links", () => {
    assert.throws(() => webUrl("javascript:alert(1)", "url"), /isn't a web address/);
    assert.throws(() => webUrl("/jobs/1", "url"), /isn't a web address/);
    assert.throws(() => webUrl("", "url"), /a job has no url/);
  });
});
