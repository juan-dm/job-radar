// /sitemap.xml: every page, once, with its clean address (no filters). Empty
// while the site is not indexable, so nothing advertises noindex pages.
import type { MetadataRoute } from "next";
import { earlyCareer } from "../lib/public/jobs";
import { absoluteUrl, sitemapPaths } from "../lib/public/paths";
import { getPublicJobs } from "../lib/public/queries";
import { INDEXABLE, SITE_URL } from "../lib/public/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!INDEXABLE) return [];
  const jobs = earlyCareer(await getPublicJobs());
  return sitemapPaths(jobs).map((path) => ({ url: absoluteUrl(SITE_URL, path) }));
}
