// /jobs/<role>: one role, with every city that has jobs in it.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { citiesOf, earlyCareer, ROLES, roleBySlug } from "../../../lib/public/jobs";
import { getPublicJobs } from "../../../lib/public/queries";

// The six roles are fixed, so every role page is known at build time.
export function generateStaticParams() {
  return ROLES.map((role) => ({ role: role.slug }));
}

export async function generateMetadata({ params }: PageProps<"/jobs/[role]">): Promise<Metadata> {
  const role = roleBySlug((await params).role);
  if (!role) return { title: "Not found" };
  return { title: `${role.label} internships and graduate roles`, alternates: { canonical: `/jobs/${role.slug}` } };
}

export default async function RolePage({ params }: PageProps<"/jobs/[role]">) {
  const role = roleBySlug((await params).role);
  if (!role) notFound();
  const jobs = earlyCareer(await getPublicJobs()).filter((job) => job.role_family === role.family);
  const cities = citiesOf(jobs);
  return (
    <main className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{role.label}: internships, graduate and junior roles</h1>
        <p className="mt-1 text-sm opacity-70">{jobs.length} open roles. Pick a city.</p>
      </div>
      <ul className="flex flex-wrap gap-2">
        {cities.map((city) => (
          <li key={city.slug}>
            <Link href={`/jobs/${role.slug}/${city.slug}`} className="rounded-full border border-foreground/20 px-3 py-1 text-sm hover:bg-foreground/5">
              {city.name} ({city.count})
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
