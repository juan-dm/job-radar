/**
 * Which addresses exist, as plain functions (tested in tests/public/paths.test.ts).
 * The static params, the sitemap and the 404 check in proxy.ts all use these,
 * so they can't disagree about what a valid page is.
 */
import { citiesOf, earlyCareer, notExpired, ROLES, type PublicJob } from "./jobs";

/** The jobs the site shows: early-career, deadline not passed. */
export function shownJobs(jobs: PublicJob[], today: string): PublicJob[] {
  return earlyCareer(notExpired(jobs, today));
}

/** Every role × city page that has at least one job. `jobs` are the shown jobs. */
export function roleCityParamsOf(jobs: PublicJob[]): { role: string; city: string }[] {
  return ROLES.flatMap((role) =>
    citiesOf(jobs.filter((job) => job.role_family === role.family)).map((city) => ({ role: role.slug, city: city.slug })),
  );
}

/**
 * Company slugs for the sitemap: only companies with at least one shown job.
 * A known company with none still has a page (HTTP 200, "No open early-career
 * roles right now"), but we don't advertise an empty page to Google. The 404
 * rule is different: see pathExists.
 */
export function companySlugsOf(jobs: PublicJob[]): string[] {
  return [...new Set(jobs.map((job) => job.company_slug))];
}

/** Every page's path, for the sitemap: no filtered or query addresses. */
export function sitemapPaths(jobs: PublicJob[]): string[] {
  return [
    "/",
    "/jobs",
    ...ROLES.map((role) => `/jobs/${role.slug}`),
    ...roleCityParamsOf(jobs).map(({ role, city }) => `/jobs/${role}/${city}`),
    ...companySlugsOf(jobs).map((slug) => `/companies/${slug}`),
  ];
}

/** A path as its canonical form: no query string, no fragment, no trailing slash (except "/"). */
export function canonicalPath(path: string): string {
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, "");
  return clean === "" ? "/" : clean;
}

/** An absolute URL from the site address and a path. */
export function absoluteUrl(siteUrl: string, path: string): string {
  return siteUrl.replace(/\/+$/, "") + canonicalPath(path);
}

/**
 * Does this request path name a page that exists? Only called for /jobs/<role>,
 * /jobs/<role>/<city> and /companies/<slug>. `jobs` are the shown jobs;
 * `knownCompanySlugs` is every slug in the companies table: a company in our
 * list has a real page even while it has no open early-career roles (only an
 * unknown slug is a 404).
 */
export function pathExists(pathname: string, jobs: PublicJob[], knownCompanySlugs: string[]): boolean {
  const parts = canonicalPath(pathname).split("/").filter(Boolean);
  if (parts[0] === "jobs" && parts.length === 2) return ROLES.some((role) => role.slug === parts[1]);
  if (parts[0] === "jobs" && parts.length === 3) {
    return roleCityParamsOf(jobs).some(({ role, city }) => role === parts[1] && city === parts[2]);
  }
  if (parts[0] === "companies" && parts.length === 2) return knownCompanySlugs.includes(parts[1]);
  return true;
}
