/**
 * Does a job title look early-career? Keyword matching only, no AI: a
 * cheap first signal and a baseline to compare the AI extraction with
 * (build plan steps 4 and 5).
 *
 * Titles are lowercased and accents removed first ("Prácticas" →
 * "practicas"). German words often sit inside compounds
 * ("Pflichtpraktikum", "Werkstudentin"), so those match anywhere in a
 * word; the rest match whole words or phrases.
 */

// [name shown in reports, pattern]
export const EARLY_CAREER_TERMS: [string, RegExp][] = [
  // English
  ["intern / internship", /\bintern(s|ship|ships)?\b/],
  ["graduate", /\bgraduate\b/],
  ["new grad", /\bnew grads?\b/],
  ["junior", /\bjunior\b/],
  ["entry level", /\bentry[- ]level\b/],
  ["trainee", /\btrainees?\b/],
  ["working student", /\bworking students?\b/],
  // German
  ["Praktikum", /praktikum/],
  ["Praktikant", /praktikant/],
  ["Werkstudent", /werkstudent/],
  // French (and Dutch "stage")
  ["stage", /\bstage\b/],
  ["stagiaire", /\bstagiaire\b/],
  ["alternance", /\b(alternance|alternant|alternante)\b/],
  // Spanish
  ["prácticas", /\bpracticas\b/],
  ["becario / beca", /\b(becario|becaria|becarios|beca)\b/],
];

/** Lowercase, accents removed: "Prácticas" → "practicas". */
function plain(title: string): string {
  return title.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** The names of the terms a title matches; empty if none. */
export function earlyCareerTerms(title: string): string[] {
  const text = plain(title);
  return EARLY_CAREER_TERMS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

/** True if the title matches any early-career term. */
export function looksEarlyCareer(title: string): boolean {
  return earlyCareerTerms(title).length > 0;
}
