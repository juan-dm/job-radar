/**
 * Comparing company names, to check that a job board really belongs to
 * the company we listed it under. Used by scripts/check-boards.ts.
 *
 * The match is strict on purpose: "Wise" must not match the board of
 * "Wise Worksite Field Sales", a different company.
 */

// Legal-form words dropped from the end of a name: "Zalando SE" → "zalando".
const LEGAL_FORMS = new Set([
  "gmbh", "ag", "se", "ltd", "limited", "inc", "llc", "plc",
  "sa", "sas", "sl", "bv", "nv", "group",
]);

/**
 * A name as plain words: lowercase, no accents, "&" as "and", punctuation
 * removed, legal forms at the end dropped.
 * "Trade Republic Bank GmbH" → ["trade", "republic", "bank"].
 */
function nameWords(name: string): string[] {
  const words = plainWords(name);
  while (words.length > 1 && LEGAL_FORMS.has(words[words.length - 1])) words.pop();
  return words;
}

/** Any text as plain words, with the same cleaning as names. */
function plainWords(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((word) => word !== "");
}

/** "Hugging Face" and "HuggingFace" → "huggingface". */
export function normaliseCompanyName(name: string): string {
  return nameWords(name).join("");
}

/** True when two names are the same company after normalising. No partial matches. */
export function sameCompany(ours: string, theirs: string): boolean {
  const a = normaliseCompanyName(ours);
  return a !== "" && a === normaliseCompanyName(theirs);
}

/**
 * True when a text (e.g. a job description) mentions the company as whole
 * words: "Alan is hiring" mentions Alan, "work-life balance" doesn't.
 * Accepts the name with or without spaces ("Back Market" or "BackMarket").
 */
export function mentionsCompany(text: string, name: string): boolean {
  const words = nameWords(name);
  if (words.length === 0) return false;
  // Spaces around both sides make includes() match whole words only.
  const clean = ` ${plainWords(text).join(" ")} `;
  return clean.includes(` ${words.join(" ")} `) || clean.includes(` ${words.join("")} `);
}
