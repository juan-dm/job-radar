/**
 * Does a job look early-career? Keyword matching only, no AI: the cheap
 * screen that decides which jobs the AI extraction reads
 * (lib/extract/candidates.ts), and a baseline to compare the AI with
 * (build plan steps 4 and 5).
 *
 * Four word lists: early-career words in titles, senior words in titles,
 * early-career phrases in descriptions, and the seniority some boards
 * state themselves. Text is lowercased and accents removed first
 * ("Prácticas" → "practicas"). German words often sit inside compounds
 * ("Pflichtpraktikum", "Werkstudentin"), so those match anywhere in a
 * word; the rest match whole words or phrases.
 */

/** [name shown in reports, pattern] */
type Term = [string, RegExp];

/** Early-career words in a job title. */
export const EARLY_CAREER_TERMS: Term[] = [
  // English
  ["intern / internship", /\bintern(s|ship|ships)?\b/],
  ["graduate", /\bgraduate\b/],
  ["new grad", /\bnew grads?\b/],
  ["junior", /\bjunior\b/],
  ["jr", /\bjr\b/],
  ["entry level", /\bentry[- ]level\b/],
  ["trainee", /\btrainees?\b/],
  ["working student", /\bworking students?\b/],
  // An early-career programme whose title has "manager" in it.
  ["associate product manager", /\bassociate product managers?\b/],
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

/**
 * Senior words in a job title. A senior job's description often mentions
 * the interns or working students the person will manage, so these jobs
 * are skipped before their description is checked.
 */
export const SENIOR_TERMS: Term[] = [
  ["senior", /\b(senior|sr)\b/],
  ["staff / principal", /\b(staff|principal)\b/],
  ["lead", /\bleads?\b/],
  ["head", /\bhead\b/],
  ["manager", /\bmanagers?\b/],
  ["director", /\b(director|directora|directeur|directrice)\b/],
  ["vp / chief", /\b(vp|vice president|chief)\b/],
  ["architect", /\barchitects?\b/],
  // German: Teamleiter, Abteilungsleiterin, Bereichsleitung. Also matches
  // a few words that aren't senior (Anleitung, Weiterleitung, Begleiter);
  // none seen in a job title on 17 Dec 2026, so accepted.
  ["Leiter / Leitung", /leiter(in)?\b|leitung/],
  // French and Spanish
  ["responsable / jefe", /\b(responsable|jefe|jefa)\b/],
];

/**
 * Early-career phrases in a job description. Narrower than the title
 * words, because descriptions say much more: "graduate" alone also
 * appears in "graduated in computer science", and "prácticas" in
 * "buenas prácticas" (best practices), so those need a longer phrase.
 */
export const DESCRIPTION_TERMS: Term[] = [
  // English
  ["internship", /\binternships?\b/],
  ["new grad", /\bnew grads?\b/],
  ["recent graduate", /\brecent(ly)? graduat(e|es|ed)\b/],
  ["graduate programme", /\bgraduate (programme|program|scheme)s?\b/],
  ["entry level", /\bentry[- ]level\b/],
  ["early career", /\bearly[- ]career\b/],
  ["working student", /\bworking students?\b/],
  // "0-2 years", "0–1 Jahre", "0-2 ans", "0-2 años", "0-2 jaar"
  ["0–2 years", /\b0 ?[-–] ?[12] (years|yrs|jahre|ans|anos|jaar)\b/],
  // German
  ["Praktikum", /praktikum/],
  ["Werkstudent", /werkstudent/],
  ["Berufseinsteiger", /berufseinsteiger/],
  ["Absolvent", /absolvent/],
  // French
  ["stagiaire", /\bstagiaires?\b/],
  ["convention de stage", /\bconvention de stage\b/],
  ["stage de fin d'études", /\bstage de fin d.etudes\b/],
  ["jeune diplômé", /\bjeunes? diplome/],
  ["alternance", /\b(alternance|alternant|alternante)\b/],
  // Spanish
  ["en prácticas", /\b(en practicas|practicas (profesionales|curriculares|extracurriculares)|convenio de practicas)\b/],
  ["becario", /\b(becario|becaria|becarios|becarias)\b/],
  ["recién graduado", /\brecien (graduad|titulad|licenciad)/],
  // Dutch ("starter" alone also matches "self-starter")
  ["stagiair", /\bstagiair/],
  ["stageplaats", /\b(stageplaats|afstudeerstage|meewerkstage)/],
  ["starter role", /\bstarters(functie|positie|baan)/],
];

/** Lowercase, accents removed: "Prácticas" → "practicas". */
function plain(text: string): string {
  return text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** The names of the terms in `terms` that `text` matches; empty if none. */
function matching(terms: Term[], text: string): string[] {
  const clean = plain(text);
  return terms.filter(([, pattern]) => pattern.test(clean)).map(([name]) => name);
}

/** The early-career words a title matches; empty if none. */
export function earlyCareerTerms(title: string): string[] {
  return matching(EARLY_CAREER_TERMS, title);
}

/** True if the title matches any early-career word. */
export function looksEarlyCareer(title: string): boolean {
  return earlyCareerTerms(title).length > 0;
}

/** The senior words a title matches; empty if none. */
export function seniorTerms(title: string): string[] {
  return matching(SENIOR_TERMS, title);
}

/** The early-career phrases a description matches; empty if none. */
export function descriptionTerms(description: string): string[] {
  return matching(DESCRIPTION_TERMS, description);
}

/**
 * True if the board itself tags the job as early-career (jobs.seniority).
 * Values seen on 17 Dec 2026: "Entry Level", "entry-level", "entry_level",
 * "Internship", "student". Others ("Mid-Senior level", "experienced",
 * "Associate") say nothing either way.
 */
export function boardSaysEarlyCareer(seniority: string | null): boolean {
  if (!seniority) return false;
  return /\b(entry[ _-]?level|internship|intern|student|graduate|junior)\b/.test(plain(seniority));
}
