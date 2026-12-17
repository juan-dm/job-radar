// Tests for lib/crawler/diff.ts. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { descriptionHash, diffBoard, needsDescription, type StoredJob } from "../../lib/crawler/diff";
import type { FeedJob } from "../../lib/crawler/types";

/** A feed job in Germany, with any fields changed. */
const feedJob = (externalId: string, changes: Partial<FeedJob> = {}): FeedJob => ({
  externalId,
  title: `Job ${externalId}`,
  url: `https://jobs.example.com/${externalId}`,
  location: "Berlin",
  department: "Engineering",
  employmentType: "Full-time",
  seniority: null,
  countries: ["DE"],
  elsewhere: false,
  postedAt: "2026-12-01T09:30:00.000Z",
  description: `About job ${externalId}`,
  ...changes,
});

/** The stored row that feedJob(externalId) would have written, with any columns changed. */
const storedJob = (id: number, externalId: string, changes: Partial<StoredJob> = {}): StoredJob => ({
  id,
  external_id: externalId,
  title: `Job ${externalId}`,
  url: `https://jobs.example.com/${externalId}`,
  location: "Berlin",
  department: "Engineering",
  employment_type: "Full-time",
  seniority: null,
  countries: ["DE"],
  posted_at: "2026-12-01T09:30:00+00:00", // how Postgres sends it back
  description_hash: descriptionHash(`About job ${externalId}`),
  closed_at: null,
  ...changes,
});

const options = { emptyCrawlsBefore: 0, listHasDescriptions: true };

describe("diffBoard", () => {
  test("a feed that matches the stored jobs writes nothing", () => {
    const diff = diffBoard([storedJob(1, "a"), storedJob(2, "b")], [feedJob("a"), feedJob("b")], options);
    assert.deepEqual([diff.inserts, diff.updates, diff.reopens, diff.closes], [[], [], [], []]);
    assert.equal(diff.emptyCrawls, 0);
  });

  test("new, changed and missing jobs", () => {
    const stored = [storedJob(1, "same"), storedJob(2, "renamed"), storedJob(3, "gone")];
    const feed = [feedJob("same"), feedJob("renamed", { title: "Working Student" }), feedJob("new")];
    const diff = diffBoard(stored, feed, options);
    assert.deepEqual(diff.inserts.map((job) => job.external_id), ["new"]);
    assert.deepEqual(diff.updates.map((u) => [u.id, u.fields.title]), [[2, "Working Student"]]);
    assert.deepEqual(diff.closes, [3]);
    assert.equal(diff.inserts[0].description, "About job new");
  });

  test("a closed job back in the feed is reopened, even unchanged", () => {
    const diff = diffBoard([storedJob(7, "a", { closed_at: "2026-12-10T00:00:00+00:00" })], [feedJob("a")], options);
    assert.deepEqual(diff.reopens.map((r) => r.id), [7]);
    assert.deepEqual([diff.updates, diff.closes], [[], []]);
  });

  test("a reopened job that also changed carries its new values", () => {
    const stored = [storedJob(7, "a", { closed_at: "2026-12-10T00:00:00+00:00" })];
    const diff = diffBoard(stored, [feedJob("a", { title: "Intern 2027" })], options);
    assert.deepEqual(diff.reopens.map((r) => [r.id, r.fields.title]), [[7, "Intern 2027"]]);
    assert.deepEqual(diff.updates, []);
  });

  test("an already closed job missing from the feed isn't closed again", () => {
    const diff = diffBoard([storedJob(1, "a"), storedJob(2, "old", { closed_at: "2026-12-10T00:00:00+00:00" })], [feedJob("a")], options);
    assert.deepEqual(diff.closes, []);
  });

  test("each compared column counts as a change", () => {
    const changes: Partial<FeedJob>[] = [
      { url: "https://jobs.example.com/other" },
      { location: "Munich" },
      { department: null },
      { employmentType: "Internship" },
      { seniority: "Entry level" },
      { countries: ["DE", "NL"] },
      { postedAt: "2026-12-02T09:30:00.000Z" },
      { description: "New text" },
    ];
    for (const change of changes) {
      const diff = diffBoard([storedJob(1, "a")], [feedJob("a", change)], options);
      assert.equal(diff.updates.length, 1, JSON.stringify(change));
    }
  });

  test("the same moment written two ways isn't a change", () => {
    const stored = [storedJob(1, "a", { posted_at: "2026-12-01T10:30:00+01:00" })];
    const diff = diffBoard(stored, [feedJob("a", { postedAt: "2026-12-01T09:30:00.000Z" })], options);
    assert.deepEqual(diff.updates, []);
  });

  test("countries in another order aren't a change", () => {
    const stored = [storedJob(1, "a", { countries: ["NL", "DE"] })];
    const diff = diffBoard(stored, [feedJob("a", { countries: ["DE", "NL"] })], options);
    assert.deepEqual(diff.updates, []);
  });

  test("jobs clearly elsewhere are stored without a description", () => {
    const austin = feedJob("us", { location: "Austin, TX", countries: [], elsewhere: true });
    const remote = feedJob("remote", { location: "Remote", countries: [], elsewhere: false });
    const diff = diffBoard([], [austin, remote], options);
    assert.deepEqual(
      diff.inserts.map((job) => [job.external_id, job.description]),
      [["us", null], ["remote", "About job remote"]],
    );
  });

  test("a job that moves elsewhere loses its description", () => {
    const moved = feedJob("a", { location: "New York", countries: [], elsewhere: true });
    const diff = diffBoard([storedJob(1, "a")], [moved], options);
    assert.equal(diff.updates[0].fields.description, null);
  });

  test("duplicate IDs in one feed: the first copy is kept, the rest skipped", () => {
    const diff = diffBoard([], [feedJob("a"), feedJob("a", { title: "Copy" }), feedJob("b")], options);
    assert.deepEqual(diff.inserts.map((job) => job.title), ["Job a", "Job b"]);
    assert.equal(diff.skipped, 1);
  });

  test("NUL characters, which Postgres refuses, are removed", () => {
    const diff = diffBoard([], [feedJob("a", { title: "Intern\u0000", description: "x\u0000y" })], options);
    assert.equal(diff.inserts[0].title, "Intern");
    assert.equal(diff.inserts[0].description, "xy");
  });

  test("a title that's empty once cleaned is skipped (the table refuses it)", () => {
    const diff = diffBoard([], [feedJob("a", { title: "\u0000" }), feedJob("b")], options);
    assert.deepEqual(diff.inserts.map((job) => job.external_id), ["b"]);
    assert.equal(diff.skipped, 1);
  });
});

describe("diffBoard with an empty feed", () => {
  const stored = [storedJob(1, "a"), storedJob(2, "b"), storedJob(3, "c", { closed_at: "2026-12-10T00:00:00+00:00" })];

  test("the first empty crawl closes nothing", () => {
    const diff = diffBoard(stored, [], options);
    assert.deepEqual(diff.closes, []);
    assert.equal(diff.emptyCrawls, 1);
  });

  test("the second empty crawl in a row closes the open jobs", () => {
    const diff = diffBoard(stored, [], { ...options, emptyCrawlsBefore: 1 });
    assert.deepEqual(diff.closes, [1, 2]);
    assert.equal(diff.emptyCrawls, 2);
  });

  test("a feed with jobs resets the count", () => {
    const diff = diffBoard(stored, [feedJob("a"), feedJob("b")], { ...options, emptyCrawlsBefore: 1 });
    assert.equal(diff.emptyCrawls, 0);
    assert.deepEqual(diff.closes, []);
  });
});

describe("lists without descriptions", () => {
  const noDescriptions = { emptyCrawlsBefore: 0, listHasDescriptions: false };
  /** A job as such a list gives it: no description unless fetched. */
  const listed = (externalId: string, changes: Partial<FeedJob> = {}) => feedJob(externalId, { description: null, ...changes });
  const elsewhere = { location: "Austin, TX", countries: [], elsewhere: true };

  test("needsDescription: new jobs and stored jobs without one, if we keep descriptions for them", () => {
    const stored = [storedJob(1, "has"), storedJob(2, "lacks", { description_hash: null })];
    const feed = [listed("has"), listed("lacks"), listed("new"), listed("new"), listed("us", elsewhere)];
    assert.deepEqual(needsDescription(stored, feed).map((job) => job.externalId), ["lacks", "new"]);
  });

  test("needsDescription: a job the feed already describes isn't fetched, new or stored", () => {
    const stored = [storedJob(1, "lacks", { description_hash: null })];
    const feed = [listed("lacks", { description: "From the feed" }), listed("new", { description: "From the feed" })];
    assert.deepEqual(needsDescription(stored, feed), []);
  });

  test("a description not fetched this time keeps the stored one, and isn't a change", () => {
    const diff = diffBoard([storedJob(1, "a")], [listed("a")], noDescriptions);
    assert.deepEqual(diff.updates, []);
  });

  test("a new job whose fetch failed is inserted without a description", () => {
    const diff = diffBoard([], [listed("a")], noDescriptions);
    assert.equal(diff.inserts[0].description, null);
  });

  test("a description fetched now for a stored job without one is an update", () => {
    const stored = [storedJob(1, "a", { description_hash: null })];
    const diff = diffBoard(stored, [listed("a", { description: "Fetched" })], noDescriptions);
    assert.deepEqual(diff.updates.map((u) => [u.id, u.fields.description]), [[1, "Fetched"]]);
  });

  test("a job that moves elsewhere loses its description here too", () => {
    const diff = diffBoard([storedJob(1, "a")], [listed("a", elsewhere)], noDescriptions);
    assert.equal(diff.updates[0].fields.description, null);
  });
});

describe("descriptionHash", () => {
  test("is the MD5 of the UTF-8 bytes, like Postgres md5() on text", () => {
    // Value from Python's hashlib on the same UTF-8 bytes. The first crawl
    // checks it against Postgres: a second run must find 0 changed jobs.
    assert.equal(descriptionHash("Prácticas – Köln"), "86faadd529cd7ce33f2f7c493e11e125");
    assert.equal(descriptionHash(null), null);
  });
});
