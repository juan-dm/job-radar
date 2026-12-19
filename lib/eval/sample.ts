/**
 * Which listings the evals use (build plan step 5), and a guess at the
 * language each one is written in. Pure functions: scripts/eval.ts reads
 * Supabase and stores the result in eval_listings. Decision:
 * docs/decisions.md, "Evals".
 *
 * The plan (18 Dec 2026), about 175 listings now, 250 later:
 *   - A job in two countries counts for the one with fewer listings.
 *   - Listings with the same text at the same company (one role posted
 *     for several regions) count once, so one answer isn't scored twice.
 *   - No company has more than 5 listings in a country, so one company
 *     can't decide a country's score (Palantir had 12 of GB's 35). Over
 *     the cap, listings in the country's own language are kept first.
 *   - Then, after the cap: GB, ES and NL every listing (each has fewer
 *     than 50); DE 50, 25 of them written in German; FR 50, with every
 *     one written in French.
 * Companies are told apart by id (scripts/eval.ts), not by name.
 *
 * Within a group the pick is random but fixed: each job's place in line
 * is a hash of a seed and its id, so the same jobs give the same sample
 * on any machine. Then 10 per country go to the dev set, shared between
 * the languages in proportion; the rest are the test set.
 */
import { createHash } from "node:crypto";

export const COUNTRIES = ["GB", "ES", "DE", "FR", "NL"] as const;
export type Country = (typeof COUNTRIES)[number];

export const LANGUAGES = ["en", "de", "fr", "es", "nl"] as const;
export type Language = (typeof LANGUAGES)[number];

export type Split = "dev" | "dev2" | "test";

/** Fewest listings first: a job in two countries counts for the scarcer one. */
export const COUNTRY_ORDER: Country[] = ["NL", "ES", "GB", "FR", "DE"];

/** The language each country's own listings would be written in. */
const OWN_LANGUAGE: Record<Country, Language> = { GB: "en", ES: "es", DE: "de", FR: "fr", NL: "nl" };

/**
 * How many listings to take in a country, and how many of them in its
 * own language. "all" takes every one there is.
 */
export type CountryPlan = { total: number | "all"; ownLanguage: number | "all" };

export const PLAN: Record<Country, CountryPlan> = {
  GB: { total: "all", ownLanguage: "all" },
  ES: { total: "all", ownLanguage: "all" },
  NL: { total: "all", ownLanguage: "all" },
  DE: { total: 50, ownLanguage: 25 },
  FR: { total: 50, ownLanguage: "all" },
};

/** Most listings one company can have in one country. */
export const PER_COMPANY = 5;

/** Dev listings per country; the rest of the country's listings are test. */
export const DEV_PER_COUNTRY = 10;

/** Changing the seed gives a different random pick. Fixed so the sample can be made again. */
export const SEED = "eval-2026-12-18";

/**
 * A listing that can be picked: read by the current prompt and model, on
 * the text it has now. sameTextKey is equal for listings with the same
 * company and description (scripts/eval.ts uses both, with the hash).
 */
export type PoolJob = { id: number; countries: string[]; language: Language; company: string; sameTextKey: string };

export type Picked = { id: number; country: Country; language: Language; split: Split };

/**
 * Common short words that belong to one language only. Words shared by
 * two of them are left out: "en" (Dutch, Spanish, French), "que"
 * (Spanish, French), "des" (French, German), "je" (Dutch, French),
 * "tu" (Spanish, French).
 */
const COMMON_WORDS: Record<Language, Set<string>> = {
  en: new Set(["the", "and", "you", "with", "our", "for", "are", "will", "your", "we", "to", "of"]),
  de: new Set(["und", "der", "die", "das", "wir", "für", "mit", "eine", "oder", "nicht", "sie", "ist"]),
  fr: new Set(["et", "les", "nous", "vous", "avec", "pour", "une", "dans", "sur", "aux", "est", "notre"]),
  es: new Set(["y", "los", "las", "para", "con", "una", "nuestro", "nuestra", "del", "como", "somos", "equipo"]),
  nl: new Set(["het", "een", "wij", "voor", "met", "onze", "zijn", "jouw", "naar", "ook", "bij", "jij"]),
};

/**
 * The language a text is most likely written in: the one whose common
 * words it uses most. Ties and texts with none of the words count as
 * English. A guess for picking the sample; the labels record the real one.
 */
export function guessLanguage(text: string): Language {
  const counts = new Map<Language, number>(LANGUAGES.map((language) => [language, 0]));
  for (const word of text.toLowerCase().split(/[^\p{L}]+/u)) {
    for (const language of LANGUAGES) {
      if (COMMON_WORDS[language].has(word)) counts.set(language, (counts.get(language) ?? 0) + 1);
    }
  }
  let best: Language = "en";
  for (const language of LANGUAGES) {
    if ((counts.get(language) ?? 0) > (counts.get(best) ?? 0)) best = language;
  }
  return best;
}

/** A job's fixed place in a random-looking line: the hash of the seed and its id. */
export function rank(seed: string, id: number): string {
  return createHash("sha256").update(`${seed}:${id}`).digest("hex");
}

function inRandomOrder<T extends { id: number }>(items: T[], seed: string): T[] {
  return [...items].sort((a, b) => (rank(seed, a.id) < rank(seed, b.id) ? -1 : 1));
}

/**
 * Shares `total` places between groups in proportion to their sizes,
 * in whole numbers: each group gets the whole part of its exact share,
 * and the places left over go to the largest leftover fractions
 * (the "largest remainder" method). No group gets more than its size.
 */
export function shareOut(sizes: number[], total: number): number[] {
  const sum = sizes.reduce((a, b) => a + b, 0);
  if (sum === 0) return sizes.map(() => 0);
  const target = Math.min(total, sum);
  const exact = sizes.map((size) => (target * size) / sum);
  const shares = exact.map(Math.floor);
  let left = target - shares.reduce((a, b) => a + b, 0);
  const byFraction = exact
    .map((share, i) => ({ i, fraction: share - Math.floor(share) }))
    .sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  for (const { i } of byFraction) {
    if (left === 0) break;
    shares[i]++;
    left--;
  }
  return shares;
}

/** The country a job counts for: the first of COUNTRY_ORDER it's in, or none. */
function countryOf(job: PoolJob): Country | undefined {
  return COUNTRY_ORDER.find((country) => job.countries.includes(country));
}

/**
 * One listing per sameTextKey: the one in the scarcest country (by
 * COUNTRY_ORDER), then the lowest id. Jobs outside our countries are dropped.
 */
export function withoutRepeats(pool: PoolJob[]): PoolJob[] {
  const place = (job: PoolJob) => COUNTRY_ORDER.indexOf(countryOf(job) as Country);
  const kept = new Map<string, PoolJob>();
  for (const job of pool) {
    if (!countryOf(job)) continue;
    const current = kept.get(job.sameTextKey);
    if (!current || place(job) < place(current) || (place(job) === place(current) && job.id < current.id)) {
      kept.set(job.sameTextKey, job);
    }
  }
  const keep = new Set([...kept.values()].map((job) => job.id));
  return pool.filter((job) => keep.has(job.id));
}

/**
 * At most `perCompany` listings per company: those in the country's own
 * language first (so FR keeps its French listings), then in random order.
 */
export function capPerCompany(jobs: PoolJob[], country: Country, perCompany: number, seed: string): PoolJob[] {
  const byCompany = new Map<string, PoolJob[]>();
  for (const job of jobs) byCompany.set(job.company, [...(byCompany.get(job.company) ?? []), job]);
  const keep = new Set<number>();
  for (const listings of byCompany.values()) {
    const line = inRandomOrder(listings, `${seed}:company`);
    const ownFirst = [
      ...line.filter((job) => job.language === OWN_LANGUAGE[country]),
      ...line.filter((job) => job.language !== OWN_LANGUAGE[country]),
    ];
    for (const job of ownFirst.slice(0, perCompany)) keep.add(job.id);
  }
  return jobs.filter((job) => keep.has(job.id));
}

/** The plan's pick from one country's listings (already capped per company), before the dev/test split. */
function pickCountry(jobs: PoolJob[], country: Country, plan: CountryPlan, seed: string): PoolJob[] {
  if (plan.total === "all") return jobs;
  const line = inRandomOrder(jobs, `${seed}:pick`);
  const own = line.filter((job) => job.language === OWN_LANGUAGE[country]);
  const others = line.filter((job) => job.language !== OWN_LANGUAGE[country]);
  const takeOwn = (plan.ownLanguage === "all" ? own : own.slice(0, plan.ownLanguage)).slice(0, plan.total);
  return [...takeOwn, ...others.slice(0, plan.total - takeOwn.length)];
}

/** Marks `devCount` of one country's listings as dev, shared between its languages in proportion. */
function splitCountry(jobs: PoolJob[], devCount: number, seed: string): Set<number> {
  const byLanguage = LANGUAGES.map((language) => jobs.filter((job) => job.language === language));
  const shares = shareOut(
    byLanguage.map((group) => group.length),
    devCount,
  );
  const dev = new Set<number>();
  byLanguage.forEach((group, i) => {
    for (const job of inRandomOrder(group, `${seed}:dev`).slice(0, shares[i])) dev.add(job.id);
  });
  return dev;
}

/**
 * The eval sample: which jobs, the country each counts for, and dev or
 * test. Sorted by country (as in COUNTRIES), then id.
 */
export function pickSample(
  pool: PoolJob[],
  options: { plan?: Record<Country, CountryPlan>; perCompany?: number; devPerCountry?: number; seed?: string } = {},
): Picked[] {
  const plan = options.plan ?? PLAN;
  const perCompany = options.perCompany ?? PER_COMPANY;
  const devPerCountry = options.devPerCountry ?? DEV_PER_COUNTRY;
  const seed = options.seed ?? SEED;

  const byCountry = new Map<Country, PoolJob[]>(COUNTRIES.map((country) => [country, []]));
  for (const job of withoutRepeats(pool)) {
    const country = countryOf(job);
    if (country) byCountry.get(country)?.push(job);
  }

  const picked: Picked[] = [];
  for (const country of COUNTRIES) {
    const capped = capPerCompany(byCountry.get(country) ?? [], country, perCompany, seed);
    const chosen = pickCountry(capped, country, plan[country], seed);
    const dev = splitCountry(chosen, devPerCountry, seed);
    for (const job of [...chosen].sort((a, b) => a.id - b.id)) {
      picked.push({ id: job.id, country, language: job.language, split: dev.has(job.id) ? "dev" : "test" });
    }
  }
  return picked;
}

/**
 * The second dev set's plan: about 50 listings, weighted to the countries
 * whose first sample was cut down by a cap (DE and FR), so most of what is
 * left unused is there. GB, ES and NL only add what is new since.
 */
export const EXTRA_PLAN: Record<Country, CountryPlan> = {
  GB: { total: 6, ownLanguage: "all" },
  ES: { total: 5, ownLanguage: "all" },
  NL: { total: 5, ownLanguage: "all" },
  DE: { total: 25, ownLanguage: 12 },
  FR: { total: 17, ownLanguage: "all" },
};

/** Most listings one company can have in the second dev set (the first sample allowed 5). */
export const EXTRA_PER_COMPANY = 3;

/** A different seed from the first sample's, so the two don't line up. */
export const EXTRA_SEED = "eval-dev2-2026-12-19";

/**
 * The second dev set: every pick is split "dev2". Nothing already in the
 * eval set can be picked again (`exclude`: their ids), nor a listing with
 * the same company and text as one that is (`excludeTexts`: their
 * sameTextKeys, which can include jobs that have closed or changed text
 * and so aren't in the pool). Sorted by country, then id.
 */
export function pickExtra(
  pool: PoolJob[],
  exclude: Set<number>,
  excludeTexts: Set<string>,
  options: { plan?: Record<Country, CountryPlan>; perCompany?: number; seed?: string } = {},
): Picked[] {
  const plan = options.plan ?? EXTRA_PLAN;
  const perCompany = options.perCompany ?? EXTRA_PER_COMPANY;
  const seed = options.seed ?? EXTRA_SEED;

  const usedTexts = new Set([...excludeTexts, ...pool.filter((job) => exclude.has(job.id)).map((job) => job.sameTextKey)]);
  const fresh = pool.filter((job) => !exclude.has(job.id) && !usedTexts.has(job.sameTextKey));

  const byCountry = new Map<Country, PoolJob[]>(COUNTRIES.map((country) => [country, []]));
  for (const job of withoutRepeats(fresh)) {
    const country = countryOf(job);
    if (country) byCountry.get(country)?.push(job);
  }

  const picked: Picked[] = [];
  for (const country of COUNTRIES) {
    const capped = capPerCompany(byCountry.get(country) ?? [], country, perCompany, seed);
    for (const job of [...pickCountry(capped, country, plan[country], seed)].sort((a, b) => a.id - b.id)) {
      picked.push({ id: job.id, country, language: job.language, split: "dev2" });
    }
  }
  return picked;
}
