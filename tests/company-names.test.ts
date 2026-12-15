// Tests for lib/company-names.ts. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { mentionsCompany, normaliseCompanyName, sameCompany } from "../lib/company-names";

describe("normaliseCompanyName", () => {
  test("drops case, accents, punctuation, spaces and legal forms", () => {
    assert.equal(normaliseCompanyName("Hugging Face"), "huggingface");
    assert.equal(normaliseCompanyName("Société Générale"), "societegenerale");
    assert.equal(normaliseCompanyName("Trade Republic Bank GmbH"), "traderepublicbank");
    assert.equal(normaliseCompanyName("Procter & Gamble"), "procterandgamble");
  });
  test("keeps a name that is only a legal-form word", () => {
    assert.equal(normaliseCompanyName("SE"), "se");
  });
});

describe("sameCompany", () => {
  // [our name, the board's name, expected]
  const cases: [string, string, boolean][] = [
    // Real board names (13–15 Dec 2026).
    ["Deliveroo", "Deliveroo ", true],
    ["Hugging Face", "Hugging Face", true],
    ["Wise", "Wise Worksite Field Sales", false],
    ["Intercom", "Fin", false],
    // Spelling and legal-form variants.
    ["Hugging Face", "HuggingFace", true],
    ["Trade Republic", "Trade Republic GmbH", true],
    ["Zalando", "Zalando SE", true],
    ["Bosch", "Bosch Group", true],
    ["Doctolib", "Doctolib SAS", true],
    ["Procter & Gamble", "Procter and Gamble", true],
    // Different words are a mismatch, even when one name contains the other.
    ["Trade Republic", "Trade Republic Bank", false],
    ["Mistral AI", "Mistral", false],
    ["", "", false],
  ];
  for (const [ours, theirs, expected] of cases) {
    test(`"${ours}" vs "${theirs}" → ${expected}`, () => {
      assert.equal(sameCompany(ours, theirs), expected);
    });
  }
});

describe("mentionsCompany", () => {
  // [text, our name, expected]
  const cases: [string, string, boolean][] = [
    ["Alan is a health insurer for companies", "Alan", true],
    ["We value work-life balance", "Alan", false],
    ["Otherwise, likewise", "Wise", false],
    ["At Back Market, we refurbish phones", "Back Market", true],
    ["Join BackMarket's team", "Back Market", true],
    ["Über ElevenLabs: Wir bauen Sprach-KI", "ElevenLabs", true],
    ["Mistral AI builds open models", "Mistral AI", true],
    ["We use Mistral models", "Mistral AI", false],
    ["Anything at all", "", false],
  ];
  for (const [text, name, expected] of cases) {
    test(`"${name}" in "${text}" → ${expected}`, () => {
      assert.equal(mentionsCompany(text, name), expected);
    });
  }
});
