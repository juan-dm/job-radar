// Tests for lib/countries.ts. Run: npm test
// Uses Node's built-in test runner (node:test), so there's no test
// framework to install; tsx lets it run TypeScript directly.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  countriesInText,
  countryFromCode,
  elsewhereInText,
  isOtherCountryCode,
  orderCountries,
  type Country,
} from "../lib/countries";

// Each case: a location text and the countries we expect from it.
const TEXT_CASES: [string, Country[]][] = [
  ["London, New York", ["GB"]], // a US state name doesn't hide the UK
  ["Anywhere in France, Belgium, Spain", ["ES", "FR"]],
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

// Each case: a location text, and whether it's clearly outside our countries.
const ELSEWHERE_CASES: [string, boolean][] = [
  ["Zurich, Switzerland", true],
  ["Dublin, Ireland", true],
  ["São Paulo, Brazil", true],
  ["Polen", true], // German for Poland
  ["Suisse", true], // French for Switzerland
  ["Remote - US", true],
  ["Austin, TX", true],
  ["Paris, France; New York, NY", true], // one part is elsewhere
  ["Istanbul, Turkey", true], // Node's own name is "Türkiye"
  ["Dubai, UAE", true],
  ["San Francisco, California", true], // a US state by name
  ["Seattle, Washington", true],
  ["Remote - Texas", true],
  ["Dublin, IE", true], // another country's code after a comma
  ["Zürich, CH", true],
  ["Tokyo", true], // a big tech city outside our countries
  ["Dublin", true],
  // Not clearly elsewhere: ours, vague, or a city Node can't name.
  ["Berlin", false],
  ["London, United Kingdom", false],
  ["Amsterdam, Netherlands", false],
  ["Tenerife, Canary Islands", false], // part of Spain
  ["Belfast, Northern Ireland", false], // part of the UK
  ["Remote (Europe)", false],
  ["EMEA", false],
  ["Braunschweig", false], // a city in no list: unplaced, not elsewhere
  ["Berlin, AI Lab", false], // "AI" (Anguilla) doesn't end the part
  ["Angers, Maine-et-Loire", false], // Maine, the US state, is left out on purpose
  ["Paris, FR", false],
  ["", false],
];

describe("elsewhereInText", () => {
  for (const [text, expected] of ELSEWHERE_CASES) {
    test(`"${text}" → ${expected}`, () => {
      assert.equal(elsewhereInText(text), expected);
    });
  }
});

describe("isOtherCountryCode", () => {
  test("is true for other countries' codes, any case", () => {
    assert.equal(isOtherCountryCode("US"), true);
    assert.equal(isOtherCountryCode(" ch "), true);
  });
  test("is false for ours, their old codes, groups and nonsense", () => {
    for (const code of ["DE", "UK", "DD", "FX", "IC", "EU", "ZZ", "QQ", "", undefined]) {
      assert.equal(isOtherCountryCode(code), false, String(code));
    }
  });
});
