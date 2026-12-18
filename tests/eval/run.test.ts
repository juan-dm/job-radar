// Tests for the pure parts of lib/eval/run.ts. Run: npm test
// The Supabase and model side is checked with
// `npm run eval -- run --prompt <version> --split dev --dry-run` instead.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { mergeAnswers, toRead } from "../../lib/eval/run";

describe("toRead", () => {
  const listings = [
    { jobId: 1, descriptionHash: "a" },
    { jobId: 2, descriptionHash: "b" },
    { jobId: 3, descriptionHash: "c" },
  ];

  test("listings with no answer yet are read", () => {
    assert.deepEqual(toRead(listings, new Map()), listings);
  });

  test("an answer on the frozen text means done, a failed read included", () => {
    assert.deepEqual(toRead(listings, new Map([[1, "a"], [3, "c"]])), [listings[1]]);
  });

  test("an answer that read other text is read again", () => {
    assert.deepEqual(toRead(listings, new Map([[1, "old"], [2, "b"], [3, "c"]])), [listings[0]]);
  });
});

describe("mergeAnswers", () => {
  const frozen = new Map([
    [1, "a"],
    [2, "b"],
    [3, "c"],
    [4, "d"],
  ]);
  const row = (job_id: number, description_hash: string | null, level: string) => ({ job_id, description_hash, level });

  test("an eval run's answer beats production's for the same listing", () => {
    const { kept } = mergeAnswers(frozen, [row(1, "a", "eval")], [row(1, "a", "production")]);
    assert.deepEqual(kept, [{ row: row(1, "a", "eval"), from: "eval" }]);
  });

  test("production fills in listings with no eval answer (prompt v2's case)", () => {
    const { kept } = mergeAnswers(frozen, [row(2, "b", "eval")], [row(1, "a", "production"), row(2, "b", "production")]);
    assert.deepEqual(
      kept.map(({ row: r, from }) => [r.job_id, from]),
      [
        [1, "production"],
        [2, "eval"],
      ],
    );
  });

  test("answers on other text are left out and counted; listings with no row are counted", () => {
    const result = mergeAnswers(frozen, [row(3, "old", "eval")], [row(1, "a", "production"), row(2, "changed", "production")]);
    assert.deepEqual(result.kept.map(({ row: r }) => r.job_id), [1]);
    assert.equal(result.otherText, 2); // jobs 2 and 3
    assert.equal(result.noAnswer, 1); // job 4
  });

  test("a stale eval answer doesn't hide production's answer on the frozen text", () => {
    const { kept, otherText } = mergeAnswers(frozen, [row(1, "old", "eval")], [row(1, "a", "production")]);
    assert.deepEqual(kept, [{ row: row(1, "a", "production"), from: "production" }]);
    assert.equal(otherText, 0);
  });

  test("sorted by job id", () => {
    const { kept } = mergeAnswers(frozen, [row(4, "d", "x"), row(2, "b", "x")], [row(3, "c", "x")]);
    assert.deepEqual(kept.map(({ row: r }) => r.job_id), [2, 3, 4]);
  });
});
