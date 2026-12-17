// Tests for lib/early-career.ts. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  boardSaysEarlyCareer,
  descriptionTerms,
  earlyCareerTerms,
  looksEarlyCareer,
  seniorTerms,
} from "../lib/early-career";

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
    ["Jr. Marketing Development Representative (MDR)", true],
    ["Associate Product Manager", true],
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

describe("seniorTerms", () => {
  // [title, expected names]. Most are real titles from our boards (17 Dec 2026).
  const cases: [string, string[]][] = [
    ["Senior Software Engineer", ["senior"]],
    ["Sr. Recruiter", ["senior"]],
    ["Staff Software Engineer - Money Movement", ["staff / principal"]],
    ["Team Lead, Platforms Account Management", ["lead"]],
    ["Head of Global Alliance Partnerships", ["head"]],
    ["Growth Marketing Director", ["director"]],
    ["VP of Sales - Public Sector", ["vp / chief"]],
    ["Teamleiter Vertrieb (m/w/d)", ["Leiter / Leitung"]],
    ["Bereichsleitung Finance", ["Leiter / Leitung"]],
    ["Union Relations Lead / Directeur(rice) du Paritarisme", ["lead", "director"]],
    ["Responsable Marketing", ["responsable / jefe"]],
    // Not senior
    ["Software Engineer", []],
    ["Leiterplattendesigner (m/w/d)", []],
    ["Customer Success Representative (x/f/m)", []],
  ];
  for (const [title, expected] of cases) {
    test(`"${title}" → [${expected.join(", ")}]`, () => {
      assert.deepEqual(seniorTerms(title), expected);
    });
  }
});

describe("descriptionTerms", () => {
  const cases: [string, string[]][] = [
    // English
    ["Our Orbit Program is built for recent graduates.", ["recent graduate"]],
    ["Join our graduate programme in September.", ["graduate programme"]],
    ["You have 0-2 years of experience.", ["0–2 years"]],
    ["A 6-month internship in our London office.", ["internship"]],
    // German
    ["Ideal für Berufseinsteiger:innen und Absolventen.", ["Berufseinsteiger", "Absolvent"]],
    ["0–1 Jahre Berufserfahrung", ["0–2 years"]],
    // French
    ["Vous êtes jeune diplômée d'une école d'ingénieur.", ["jeune diplômé"]],
    ["Stage de fin d'études de 6 mois.", ["stage de fin d'études"]],
    // Spanish
    ["Contrato en prácticas con convenio de prácticas.", ["en prácticas"]],
    ["Buscamos recién graduados en informática.", ["recién graduado"]],
    // Dutch
    ["Een startersfunctie voor afgestudeerden.", ["starter role"]],
    ["Stagiair gezocht voor een afstudeerstage.", ["stagiair", "stageplaats"]],
    // Not early-career: phrases that only look like it
    ["You graduated in computer science.", []],
    ["Seguimos buenas prácticas de desarrollo.", []],
    ["We want a self-starter with 5+ years of experience.", []],
    ["You have 10-2 years", []],
  ];
  for (const [text, expected] of cases) {
    test(`"${text}" → [${expected.join(", ")}]`, () => {
      assert.deepEqual(descriptionTerms(text), expected);
    });
  }
});

describe("boardSaysEarlyCareer", () => {
  // Values the boards really send (jobs.seniority, 17 Dec 2026).
  for (const value of ["Entry Level", "entry-level", "entry_level", "Entry level", "Internship", "student"]) {
    test(`"${value}" is early-career`, () => assert.equal(boardSaysEarlyCareer(value), true));
  }
  for (const value of ["Mid-Senior level", "experienced", "Associate", "mid_level", "Director", "N/A"]) {
    test(`"${value}" isn't`, () => assert.equal(boardSaysEarlyCareer(value), false));
  }
  test("null (the board doesn't say) isn't", () => assert.equal(boardSaysEarlyCareer(null), false));
});
