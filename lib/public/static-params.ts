/**
 * Which role × city and company pages are built ahead of time
 * (`generateStaticParams`). Listing them makes their addresses known at
 * build time, so a page can check its address before it starts streaming
 * (docs/decisions.md, "Step 6: pages and their addresses"). Other addresses
 * still work: they are rendered the first time someone asks.
 *
 * If the database can't be read during a build, the build fails and the last
 * good deployment stays live: shipping a site with no jobs would be worse.
 * Next.js needs at least one address from each list, hence the samples when
 * there is no data yet.
 */
import { citiesOf, earlyCareer, ROLES } from "./jobs";
import { getPublicJobs } from "./queries";

export async function roleCityParams(): Promise<{ role: string; city: string }[]> {
  const jobs = earlyCareer(await getPublicJobs());
  const params = ROLES.flatMap((role) =>
    citiesOf(jobs.filter((job) => job.role_family === role.family)).map((city) => ({ role: role.slug, city: city.slug })),
  );
  return params.length > 0 ? params : [{ role: "software-engineering", city: "london" }];
}

export async function companyParams(): Promise<{ slug: string }[]> {
  const slugs = [...new Set(earlyCareer(await getPublicJobs()).map((job) => job.company_slug))];
  return slugs.length > 0 ? slugs.map((slug) => ({ slug })) : [{ slug: "stripe" }];
}
