// Tests for the prompt versions (lib/extract/prompts/) and the cost
// sums (lib/extract/cost.ts). Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { costUsd, listCostUsd } from "../../lib/extract/cost";
import { fingerprint, loadPrompt, readFrozen } from "../../lib/extract/prompts";

describe("prompt versions", () => {
  test("every frozen version still matches its fingerprint: change a used prompt in a new folder instead", () => {
    for (const [version, frozen] of Object.entries(readFrozen())) {
      assert.deepEqual(fingerprint(version), frozen, `prompt ${version} changed after it was used`);
    }
  });

  for (const version of ["v1", "v2"]) {
    test(`${version} loads, and the model's schema has only keywords Gemini accepts`, () => {
      const prompt = loadPrompt(version);
      assert.match(prompt.instructions, /only what the listing states/);
      const schema = JSON.stringify(prompt.jsonSchema);
      assert.doesNotMatch(schema, /"pattern"|"\$schema"/);
      assert.equal((prompt.jsonSchema.required as string[]).length, 17);
    });
  }

  test("v2 counts only an internship agreement as required, not being a student", () => {
    const { instructions } = loadPrompt("v2");
    assert.match(instructions, /`"required"` only when the listing asks for one/);
    assert.match(instructions, /Being a student is not enough/);
  });

  test("v2 takes work_mode only from the job's own arrangement, not from words about the team", () => {
    const { instructions } = loadPrompt("v2");
    assert.match(instructions, /"collaborate with a distributed and hybrid team"[^\n]*alone → `"not_stated"`/);
  });

  test("an unknown version is refused", () => {
    assert.throws(() => loadPrompt("v99"), /no prompt version "v99"/);
  });
});

describe("cost", () => {
  const usage = { inputTokens: 2_000_000, outputTokens: 100_000, thinkingTokens: 300_000 };
  const prices = { inputPerMTok: 0.3, outputPerMTok: 2.5 };

  test("list cost bills thinking at the output price", () => {
    // 2 M × $0.30 + 0.4 M × $2.50 = $0.60 + $1.00
    assert.equal(listCostUsd(usage, prices), 1.6);
  });

  test("the free tier costs nothing", () => {
    assert.equal(costUsd(usage, prices, true), 0);
    assert.equal(costUsd(usage, prices, false), 1.6);
  });
});
