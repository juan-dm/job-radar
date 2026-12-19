/**
 * What the public pages know about a job, and the plain functions they use
 * on a list of jobs: slugs for URLs, the "can I apply?" filters, sorting and
 * the numbers shown at the top of a page. No database and no React in here,
 * so every function can be tested on its own (tests/public/jobs.test.ts).
 *
 * The rows come from the `public_jobs` view (supabase/migrations/
 * 20261219170000_create_public_jobs_view.sql): open jobs in our five
 * countries with the newest usable AI answer. Decision: docs/decisions.md,
 * "Step 6: the public jobs view".
 */

export type Level = "intern" | "graduate" | "junior" | "other";
export type RoleFamily = "swe" | "ai" | "data" | "product" | "fde_solutions" | "growth_gtm" | "other";
export type WorkMode = "onsite" | "hybrid" | "remote" | "not_stated";
export type Visa = "yes" | "no" | "not_stated";

/** One row of the public_jobs view. */
export type PublicJob = {
  id: number;
  title: string;
  url: string;
  location: string | null;
  countries: string[];
  posted_at: string | null;
  first_seen_at: string;
  company_id: number;
  company_name: string;
  company_slug: string;
  company_category: string | null;
  level: Level;
  role_family: RoleFamily;
  cities: string[];
  work_mode: WorkMode;
  grad_year_min: number | null;
  grad_year_max: number | null;
  languages_required: string[];
  duration_months: number | null;
  /** "2027-09" or "asap". */
  start_date: string | null;
  visa_sponsorship: Visa;
  student_agreement: "required" | "not_required" | "not_stated";
  /** "YYYY-MM-DD". */
  deadline: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: "year" | "month" | "week" | "day" | "hour" | null;
  stack: string[];
};

// --- Links ---

/**
 * The link if it is an http(s) address, else null. Job links come from
 * companies' feeds: a `javascript:` or `data:` address in an href would run
 * in the visitor's browser, so every link on a page goes through this.
 */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

// --- Roles ---

/** The role pages: URL slug, the extraction's role family, and the name shown. */
export const ROLES = [
  { slug: "software-engineering", family: "swe", label: "Software engineering" },
  { slug: "ai-machine-learning", family: "ai", label: "AI and machine learning" },
  { slug: "data", family: "data", label: "Data" },
  { slug: "product", family: "product", label: "Product and design" },
  { slug: "solutions-engineering", family: "fde_solutions", label: "Solutions and forward deployed engineering" },
  { slug: "growth-sales-marketing", family: "growth_gtm", label: "Growth, sales and marketing" },
] as const satisfies readonly { slug: string; family: RoleFamily; label: string }[];

export type Role = (typeof ROLES)[number];

export function roleBySlug(slug: string): Role | undefined {
  return ROLES.find((role) => role.slug === slug);
}

/** The levels the site is about. "other" (mid-level, senior, talent pools) isn't shown. */
export const EARLY_LEVELS: Level[] = ["intern", "graduate", "junior"];

export const LEVEL_LABELS: Record<Level, string> = {
  intern: "Internship",
  graduate: "Graduate",
  junior: "Junior",
  other: "Other",
};

/** Early-career jobs only: what every page starts from. */
export function earlyCareer(jobs: PublicJob[]): PublicJob[] {
  return jobs.filter((job) => EARLY_LEVELS.includes(job.level));
}

// --- Cities and slugs ---

/** "Zürich" → "zurich", "Frankfurt am Main" → "frankfurt-am-main": for URLs. */
export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type CityCount = { slug: string; name: string; count: number };

/**
 * The cities in a list of jobs, most jobs first (then by name). A city's
 * name is the spelling most jobs use; a job in two cities counts for both.
 */
export function citiesOf(jobs: PublicJob[]): CityCount[] {
  const byName = new Map<string, Map<string, number>>(); // slug → spelling → jobs
  for (const job of jobs) {
    for (const spelling of new Set(job.cities)) {
      const slug = slugify(spelling);
      if (!slug) continue;
      const spellings = byName.get(slug) ?? new Map<string, number>();
      spellings.set(spelling, (spellings.get(spelling) ?? 0) + 1);
      byName.set(slug, spellings);
    }
  }
  const cities: CityCount[] = [];
  for (const [slug, spellings] of byName) {
    const ranked = [...spellings].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    cities.push({ slug, name: ranked[0][0], count: [...spellings.values()].reduce((a, b) => a + b, 0) });
  }
  return cities.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function inCity(jobs: PublicJob[], citySlug: string): PublicJob[] {
  return jobs.filter((job) => job.cities.some((city) => slugify(city) === citySlug));
}

// --- Filters: "can I apply?" ---

export const LANGUAGE_NAMES: Record<string, string> = { en: "English", de: "German", fr: "French", es: "Spanish", nl: "Dutch" };
export const WORK_MODES: WorkMode[] = ["onsite", "hybrid", "remote"];

export type Sort = "deadline" | "newest";

export type Filters = {
  /** Only these levels; empty means all three early-career levels. */
  levels: Level[];
  /** The year you graduate: jobs whose stated window misses it are left out. */
  gradYear: number | null;
  /** The languages you speak: jobs needing another language are left out. Empty: no filter. */
  languages: string[];
  /** You need sponsorship: only jobs that say they sponsor. */
  needsVisa: boolean;
  /** Only these ways of working; empty means any. */
  modes: WorkMode[];
  sort: Sort;
};

export const NO_FILTERS: Filters = { levels: [], gradYear: null, languages: [], needsVisa: false, modes: [], sort: "deadline" };

type RawParams = Record<string, string | string[] | undefined>;

function many(value: string | string[] | undefined): string[] {
  return (Array.isArray(value) ? value : value === undefined ? [] : [value]).filter((item) => item !== "");
}

/** The URL's query string → filters. Anything unknown is ignored, never an error. */
export function parseFilters(raw: RawParams): Filters {
  const year = Number(many(raw.year)[0]);
  return {
    levels: many(raw.level).filter((level): level is Level => EARLY_LEVELS.includes(level as Level)),
    gradYear: Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null,
    languages: many(raw.lang).filter((code) => code in LANGUAGE_NAMES),
    needsVisa: many(raw.visa)[0] === "1",
    modes: many(raw.mode).filter((mode): mode is WorkMode => WORK_MODES.includes(mode as WorkMode)),
    sort: many(raw.sort)[0] === "newest" ? "newest" : "deadline",
  };
}

/** True when any filter changes the list (for the "reset" link). */
export function isFiltered(filters: Filters): boolean {
  return (
    filters.levels.length > 0 ||
    filters.gradYear !== null ||
    filters.languages.length > 0 ||
    filters.needsVisa ||
    filters.modes.length > 0 ||
    filters.sort !== "deadline"
  );
}

/** Jobs whose deadline has not passed (`today` as "YYYY-MM-DD"); a job with no deadline stays. */
export function notExpired(jobs: PublicJob[], today: string): PublicJob[] {
  return jobs.filter((job) => job.deadline === null || job.deadline >= today);
}

/** `today` as "YYYY-MM-DD". A job whose deadline has passed is left out, whatever the filters. */
export function applyFilters(jobs: PublicJob[], filters: Filters, today: string): PublicJob[] {
  const levels = filters.levels.length > 0 ? filters.levels : EARLY_LEVELS;
  const kept = jobs.filter((job) => {
    if (!levels.includes(job.level)) return false;
    if (job.deadline !== null && job.deadline < today) return false;
    // A stated window must include the year. A job that states only one end
    // ("graduating 2027 or later") is checked against that end; none: stays in.
    if (filters.gradYear !== null) {
      if (job.grad_year_min !== null && filters.gradYear < job.grad_year_min) return false;
      if (job.grad_year_max !== null && filters.gradYear > job.grad_year_max) return false;
    }
    if (filters.languages.length > 0 && !job.languages_required.every((code) => filters.languages.includes(code))) return false;
    if (filters.needsVisa && job.visa_sponsorship !== "yes") return false;
    if (filters.modes.length > 0 && !filters.modes.includes(job.work_mode)) return false;
    return true;
  });
  return sortJobs(kept, filters.sort);
}

/**
 * "deadline": jobs with a deadline first, soonest first; then the rest,
 * newest first. "newest": newest first. Ties by id so the order is stable.
 */
export function sortJobs(jobs: PublicJob[], sort: Sort): PublicJob[] {
  const newest = (a: PublicJob, b: PublicJob) => b.first_seen_at.localeCompare(a.first_seen_at) || a.id - b.id;
  return [...jobs].sort((a, b) => {
    if (sort === "newest") return newest(a, b);
    if (a.deadline !== null && b.deadline !== null) return a.deadline.localeCompare(b.deadline) || a.id - b.id;
    if (a.deadline !== null) return -1;
    if (b.deadline !== null) return 1;
    return newest(a, b);
  });
}

// --- Numbers at the top of a page ---

export type PaySummary = { count: number; min: number; max: number; currency: string; period: string };

export type Stats = {
  open: number;
  companies: number;
  byLevel: Record<"intern" | "graduate" | "junior", number>;
  topStack: { name: string; count: number }[];
  /** The most common currency and period among jobs that state pay; null if none do. */
  pay: PaySummary | null;
};

export function statsOf(jobs: PublicJob[], topStackSize = 8): Stats {
  const byLevel = { intern: 0, graduate: 0, junior: 0 };
  const stack = new Map<string, { name: string; count: number }>();
  const pays = new Map<string, { count: number; min: number; max: number; currency: string; period: string }>();
  for (const job of jobs) {
    if (job.level === "intern" || job.level === "graduate" || job.level === "junior") byLevel[job.level]++;
    for (const name of new Set(job.stack)) {
      const key = name.toLowerCase();
      const seen = stack.get(key);
      if (seen) seen.count++;
      else stack.set(key, { name, count: 1 });
    }
    if (job.salary_min !== null && job.salary_currency && job.salary_period) {
      const key = `${job.salary_currency}/${job.salary_period}`;
      const high = job.salary_max ?? job.salary_min;
      const seen = pays.get(key);
      if (seen) {
        seen.count++;
        seen.min = Math.min(seen.min, job.salary_min);
        seen.max = Math.max(seen.max, high);
      } else {
        pays.set(key, { count: 1, min: job.salary_min, max: high, currency: job.salary_currency, period: job.salary_period });
      }
    }
  }
  const topPay = [...pays.values()].sort((a, b) => b.count - a.count || a.currency.localeCompare(b.currency))[0] ?? null;
  return {
    open: jobs.length,
    companies: new Set(jobs.map((job) => job.company_id)).size,
    byLevel,
    topStack: [...stack.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, topStackSize),
    pay: topPay,
  };
}

/** "£30k–£45k a year" style text for a pay summary. */
export function formatPay(pay: Pick<PaySummary, "min" | "max" | "currency" | "period">): string {
  const symbol: Record<string, string> = { EUR: "€", GBP: "£", USD: "$" };
  const prefix = symbol[pay.currency] ?? `${pay.currency} `;
  const short = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n.toLocaleString("en-GB"));
  const range = pay.min === pay.max ? `${prefix}${short(pay.min)}` : `${prefix}${short(pay.min)}–${prefix}${short(pay.max)}`;
  return `${range} a ${pay.period}`;
}

// Fixed month names: toLocaleDateString's wording changes between Node and
// browser versions ("Sep" or "Sept"), so the same page could read differently
// on the server and on Vercel.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-09" → "Sep 2027"; "asap" → "As soon as possible". */
export function formatStart(start: string): string {
  if (start === "asap") return "As soon as possible";
  const [year, month] = start.split("-").map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}

/** "2026-12-31" → "31 Dec 2026". */
export function formatDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}
