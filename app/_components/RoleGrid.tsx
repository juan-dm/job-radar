// The six roles with how many early-career jobs each has and the cities with
// the most of them. Used on the home page and on /jobs.
import Link from "next/link";
import { citiesOf, earlyCareer, ROLES, type PublicJob } from "../../lib/public/jobs";

export function RoleGrid({ jobs }: { jobs: PublicJob[] }) {
  const early = earlyCareer(jobs);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {ROLES.map((role) => {
        const ofRole = early.filter((job) => job.role_family === role.family);
        const cities = citiesOf(ofRole).slice(0, 6);
        return (
          <section key={role.slug} className="rounded-lg border border-foreground/15 p-4">
            <h2 className="font-medium">
              <Link href={`/jobs/${role.slug}`} className="hover:underline">
                {role.label}
              </Link>
            </h2>
            <p className="text-sm opacity-70">{ofRole.length} open early-career roles</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {cities.map((city) => (
                <li key={city.slug}>
                  <Link href={`/jobs/${role.slug}/${city.slug}`} className="rounded-full border border-foreground/20 px-3 py-1 text-sm hover:bg-foreground/5">
                    {city.name} ({city.count})
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
