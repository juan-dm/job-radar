// Tests for lib/crawler/smartrecruiters.ts. Run: npm test
// Samples: Epsor's real posting list and one posting's detail
// (16 Dec 2026), cut down; the team lead's name was removed from the text.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  parseSmartRecruitersDetail,
  parseSmartRecruitersPage,
  smartrecruiters,
} from "../../lib/crawler/smartrecruiters";
import { fakeGet, fixture, jsonFixture } from "./helpers";

const api = "https://api.smartrecruiters.com/v1/companies/Epsor/postings";

describe("parseSmartRecruitersPage", () => {
  const [job] = parseSmartRecruitersPage(jsonFixture("smartrecruiters-list.json"), "Epsor");

  test("reads the posting's fields, without a description", () => {
    assert.equal(job.externalId, "743999824530634");
    assert.equal(job.title, "Sales Development Representative F/H");
    assert.equal(job.url, "https://jobs.smartrecruiters.com/Epsor/743999824530634");
    assert.equal(job.location, "Paris, France"); // from "Paris, , France"
    assert.equal(job.department, "Sales"); // department is empty: function instead
    assert.equal(job.employmentType, "Full-time");
    assert.equal(job.seniority, "Entry Level");
    assert.deepEqual(job.countries, ["FR"]);
    assert.equal(job.description, null);
  });
});

describe("parseSmartRecruitersDetail", () => {
  test("each section's title, then its text", () => {
    const text = parseSmartRecruitersDetail(jsonFixture("smartrecruiters-detail.json")) ?? "";
    assert.ok(text.startsWith("Description de l'entreprise\nUne solution d'épargne salariale"));
    assert.ok(text.includes("\n\nDescription du poste\nAu sein du pôle \"Sales Development Representative\""));
    assert.ok(text.includes("\n- Générer des opportunités commerciales 🚀"));
  });
  test("throws without sections, and is null when every section is empty", () => {
    assert.throws(() => parseSmartRecruitersDetail({}), /no jobAd.sections/);
    assert.equal(parseSmartRecruitersDetail({ jobAd: { sections: { jobDescription: { title: "x", text: "<p> </p>" } } } }), null);
  });
});

describe("smartrecruiters.listJobs", () => {
  test("reads one page when it holds every posting", async () => {
    const { get, urls } = fakeGet({ [`${api}?limit=100&offset=0`]: fixture("smartrecruiters-list.json") });
    assert.equal((await smartrecruiters.listJobs("Epsor", get)).length, 2);
    assert.deepEqual(urls, [`${api}?limit=100&offset=0`]);
  });

  test("reads further pages until totalFound is reached", async () => {
    const page = (ids: string[], totalFound: number) =>
      JSON.stringify({ totalFound, content: ids.map((id) => ({ id, name: `Job ${id}`, location: { country: "de" } })) });
    const first = Array.from({ length: 100 }, (_, i) => `a${i}`);
    const { get, urls } = fakeGet({
      [`${api}?limit=100&offset=0`]: page(first, 101),
      [`${api}?limit=100&offset=100`]: page(["b0"], 101),
    });
    const jobs = await smartrecruiters.listJobs("Epsor", get);
    assert.equal(jobs.length, 101);
    assert.equal(urls.length, 2);
  });

  test("pages shorter than the limit don't make it skip postings", async () => {
    const page = (from: number, count: number) =>
      JSON.stringify({
        totalFound: 120,
        content: Array.from({ length: count }, (_, i) => ({ id: `p${from + i}`, name: "Job", location: {} })),
      });
    const { get, urls } = fakeGet({
      [`${api}?limit=100&offset=0`]: page(0, 50),
      [`${api}?limit=100&offset=50`]: page(50, 50),
      [`${api}?limit=100&offset=100`]: page(100, 20),
    });
    const jobs = await smartrecruiters.listJobs("Epsor", get);
    assert.equal(new Set(jobs.map((job) => job.externalId)).size, 120);
    assert.equal(urls.length, 3);
  });

  test("an empty page before the total is reached fails the whole list", async () => {
    const { get } = fakeGet({
      [`${api}?limit=100&offset=0`]: JSON.stringify({ totalFound: 5, content: [{ id: "a", name: "Job" }] }),
      [`${api}?limit=100&offset=1`]: JSON.stringify({ totalFound: 5, content: [] }),
    });
    await assert.rejects(smartrecruiters.listJobs("Epsor", get), /stopped at 1 of 5 postings/);
  });

  test("a failing second page fails the whole list", async () => {
    const first = JSON.stringify({
      totalFound: 150,
      content: Array.from({ length: 100 }, (_, i) => ({ id: `a${i}`, name: "Job" })),
    });
    const { get } = fakeGet({ [`${api}?limit=100&offset=0`]: first, [`${api}?limit=100&offset=100`]: 500 });
    await assert.rejects(smartrecruiters.listJobs("Epsor", get), /HTTP 500/);
  });
});

describe("smartrecruiters.fetchDescription", () => {
  test("asks for the one posting", async () => {
    const url = `${api}/743999824530634`;
    const { get, urls } = fakeGet({ [url]: fixture("smartrecruiters-detail.json") });
    const [job] = parseSmartRecruitersPage(jsonFixture("smartrecruiters-list.json"), "Epsor");
    const text = await smartrecruiters.fetchDescription!("Epsor", job, get);
    assert.ok(text?.startsWith("Description de l'entreprise"));
    assert.deepEqual(urls, [url]);
  });
});
