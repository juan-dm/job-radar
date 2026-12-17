// Tests for the keyword screen in lib/extract/candidates.ts. Run: npm test
// findCandidates itself reads Supabase, so it's checked with
// `npm run extract -- --dry-run` instead.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { screenJob, screenWithoutDescription } from "../../lib/extract/candidates";

describe("screenJob", () => {
  test("rule 1: an early-career word in the title passes, even next to a senior word", () => {
    const result = screenJob({ title: "Lead Generation Intern", seniority: null, description: null });
    assert.deepEqual(result, { pass: true, reason: "title", terms: ["intern / internship"] });
  });

  test("rule 2: the board's own entry-level tag passes", () => {
    const result = screenJob({ title: "Sales Development Representative", seniority: "Entry Level", description: null });
    assert.deepEqual(result, { pass: true, reason: "board", terms: ["Entry Level"] });
  });

  test("rule 2 comes before rule 3: a board-tagged 'Manager' still passes", () => {
    const result = screenJob({ title: "Strategic Project Manager", seniority: "Entry level", description: null });
    assert.equal(result.pass, true);
    assert.equal(result.reason, "board");
  });

  test("rule 3: a senior title is skipped, even if the description mentions working students", () => {
    const result = screenJob({
      title: "Senior Data Scientist",
      seniority: null,
      description: "You will mentor two working students.",
    });
    assert.deepEqual(result, { pass: false, reason: "senior title", terms: ["senior"] });
  });

  test("rule 4: an early-career phrase in the description passes", () => {
    const result = screenJob({
      title: "Associate Solution Consultant - Orbit Program",
      seniority: "Associate",
      description: "Orbit is our programme for recent graduates.",
    });
    assert.deepEqual(result, { pass: true, reason: "description", terms: ["recent graduate"] });
  });

  test("rule 5: no early-career words anywhere is skipped", () => {
    const result = screenJob({ title: "Software Engineer", seniority: null, description: "Build our payments API." });
    assert.deepEqual(result, { pass: false, reason: "no early-career words", terms: [] });
  });

  test("a job with no description and no title word is skipped", () => {
    const result = screenJob({ title: "Software Engineer", seniority: null, description: null });
    assert.equal(result.pass, false);
  });
});

describe("screenWithoutDescription", () => {
  test("returns null when only the description can decide", () => {
    assert.equal(screenWithoutDescription({ title: "Software Engineer", seniority: "Mid-Senior level" }), null);
  });
});
