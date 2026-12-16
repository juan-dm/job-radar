// Tests for lib/early-career.ts. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { earlyCareerTerms, looksEarlyCareer } from "../lib/early-career";

describe("looksEarlyCareer", () => {
  // [title, expected]. Most are real titles from our boards (16 Dec 2026).
  const cases: [string, boolean][] = [
    // English
    ["Software Engineering Intern (Summer 2027)", true],
    ["Data Science Internship", true],
    ["Graduate Software Engineer", true],
    ["New Grad Backend Engineer", true],
    ["(Junior) Customer Support Agent", true],
    ["Entry-level Data Analyst", true],
    ["Sales Trainee", true],
    ["Working Student Data", true],
    // German
    ["Pflichtpraktikum Marketing (m/w/d)", true],
    ["Praktikant*in Brand & Product Marketing", true],
    ["Werkstudentin Finance (m/w/d)", true],
    // French
    ["Stage - 6 mois - Level Designer (F/H/NB)", true],
    ["Stagiaire Data Analyst", true],
    ["Alternance - Business Developer", true],
    ["Alternant·e Product Owner", true],
    // Spanish
    ["Prácticas en Marketing Digital", true],
    ["Becario/a de Finanzas", true],
    ["Beca Ingeniería de Software", true],
    // Not early-career
    ["Senior Software Engineer", false],
    ["Internal Audit Manager", false],
    ["International Sales Lead", false],
    ["Postgraduate Research Fellow", false],
    ["Backstage Engineer", false],
  ];
  for (const [title, expected] of cases) {
    test(`${expected ? "matches" : "doesn't match"} "${title}"`, () => {
      assert.equal(looksEarlyCareer(title), expected);
    });
  }
});

describe("earlyCareerTerms", () => {
  test("names every term a title matches", () => {
    assert.deepEqual(earlyCareerTerms("Junior Trainee (Werkstudent)"), ["junior", "trainee", "Werkstudent"]);
  });
  test("is empty for a title with no term", () => {
    assert.deepEqual(earlyCareerTerms("Staff Engineer"), []);
  });
});
