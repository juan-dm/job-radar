/**
 * Which role × city and company pages are built ahead of time
 * (`generateStaticParams`). Listing them makes their addresses known at
 * build time, so a page can check its address before it starts streaming
 * (docs/decisions.md, "Step 6: pages and their addresses"). Other addresses
 * still render when asked, but proxy.ts answers 404 first for any that don't
 * exist (docs/decisions.md, "Step 6: go-public changes prepared").
 *
 * If the database can't be read during a build, the build fails and the last
 * good deployment stays live: shipping a site with no jobs would be worse.
 * Next.js needs at least one address from each list, hence the samples when
 * there is no data yet.
 */
import { getPublicJobs } from "./queries";
import { companySlugsOf, roleCityParamsOf } from "./paths";
import { earlyCareer } from "./jobs";

export async function roleCityParams(): Promise<{ role: string; city: string }[]> {
  const params = roleCityParamsOf(earlyCareer(await getPublicJobs()));
  return params.length > 0 ? params : [{ role: "software-engineering", city: "london" }];
}

export async function companyParams(): Promise<{ slug: string }[]> {
  const slugs = companySlugsOf(earlyCareer(await getPublicJobs()));
  return slugs.length > 0 ? slugs.map((slug) => ({ slug })) : [{ slug: "stripe" }];
}
