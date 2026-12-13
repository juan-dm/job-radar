// Tests for lib/countries.ts. Run: npm test
// Uses Node's built-in test runner (node:test), so there's no test
// framework to install; tsx lets it run TypeScript directly.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { countriesInText, countryFromCode, orderCountries, type Country } from "../lib/countries";

// Each case: a location text and the countries we expect from it.
const TEXT_CASES: [string, Country[]][] = [
  // Real Greenhouse texts (Monzo, Datadog boards, 13 Dec 2026).
  ["Cardiff, London or Remote (UK)", ["GB"]],
  ["Barcelona; Cardiff, London or Remote (UK)", ["GB", "ES"]],
  ["Remote (UK)", ["GB"]],
  ["UK", ["GB"]],
  ["London; Remote (UK)", ["GB"]],
  ["Paris, France", ["FR"]],
  ["London, United Kingdom", ["GB"]],
  ["Amsterdam, The Netherlands; Dublin, Ireland", ["NL"]],
  ["Dublin, Ireland; London, United Kingdom", ["GB"]],
  ["Dublin", []],
  ["New York, New York, USA", []],
  ["Tokyo, Japan", []],
  ["California, USA, Remote", []],
  // Real Lever and Ashby texts.
  ["North America", []],
  ["Singapore, Singapore", []],
  ["United Kingdom", ["GB"]],
  ["Netherlands", ["NL"]],
  ["Spain", ["ES"]],
  ["Germany", ["DE"]],
  // Accents and local names.
  ["München, Deutschland", ["DE"]],
  ["Köln", ["DE"]],
  ["España (remoto)", ["ES"]],
  ["Den Haag", ["NL"]],
  ["Sophia Antipolis", ["FR"]],
  // Guards against false matches.
  ["Wilmington, DE", []],
  ["Cambridge, Massachusetts, USA", []],
  ["Birmingham, Alabama, USA", []],
  ["Sydney, New South Wales, Australia", []],
  ["Remote - New England", []],
  ["Kyiv, Ukraine", []],
  ["Remote - EMEA", []],
  ["Europe", []],
  ["Belfast, Northern Ireland", ["GB"]],
  // US and Canadian places that share a European city's name.
  ["Paris, TX", []],
  ["Manchester, NH", []],
  ["Valencia, CA", []],
  ["Berlin, New Hampshire, USA", []],
  ["London, Ontario, Canada", []],
  // ...without losing the European parts of the same text.
  ["Austin, US; London, UK", ["GB"]],
  ["Remote - US or UK", ["GB"]],
  ["New York, NY | Amsterdam, Netherlands", ["NL"]],
  ["Berlin, DE", ["DE"]],
];

describe("countriesInText", () => {
  for (const [text, expected] of TEXT_CASES) {
    test(`"${text}" → [${expected.join(", ")}]`, () => {
      assert.deepEqual(countriesInText(text), expected);
    });
  }
});

describe("countryFromCode", () => {
  test("accepts our codes in any case, and UK as GB", () => {
    assert.equal(countryFromCode("gb"), "GB");
    assert.equal(countryFromCode("UK"), "GB");
    assert.equal(countryFromCode("fr"), "FR");
    assert.equal(countryFromCode(" NL "), "NL");
  });
  test("returns null for other or missing codes", () => {
    assert.equal(countryFromCode("US"), null);
    assert.equal(countryFromCode("IE"), null);
    assert.equal(countryFromCode(""), null);
    assert.equal(countryFromCode(undefined), null);
  });
});

describe("orderCountries", () => {
  test("uses the fixed order GB, ES, DE, FR, NL and drops repeats", () => {
    assert.deepEqual(orderCountries(["NL", "GB", "FR", "GB"]), ["GB", "FR", "NL"]);
  });
});
