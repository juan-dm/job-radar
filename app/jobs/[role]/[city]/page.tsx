// /jobs/<role>/<city>, for example /jobs/software-engineering/london: the
// role × city page. The header and the numbers are built ahead of time; the
// "can I apply?" filters (in the address, as ?level=…&year=…&lang=…) and the
// filtered list are rendered when asked, under <Suspense>.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JobsView } from "../../../_components/JobsView";
import { StatsPanel } from "../../../_components/StatsPanel";
import { citiesOf, earlyCareer, inCity, roleBySlug, statsOf } from "../../../../lib/public/jobs";
import { getPublicJobs } from "../../../../lib/public/queries";
import { roleCityParams } from "../../../../lib/public/static-params";

export async function generateStaticParams() {
  return roleCityParams();
}

/** This page's jobs and names, or null when the role or the city doesn't exist. */
async function load(roleSlug: string, citySlug: string) {
  const role = roleBySlug(roleSlug);
  if (!role) return null;
  const jobs = inCity(
    earlyCareer(await getPublicJobs()).filter((job) => job.role_family === role.family),
    citySlug,
  );
  const city = citiesOf(jobs).find((candidate) => candidate.slug === citySlug);
  return city ? { role, city, jobs } : null;
}

export async function generateMetadata({ params }: PageProps<"/jobs/[role]/[city]">): Promise<Metadata> {
  const { role, city } = await params;
  const page = await load(role, city);
  if (!page) return { title: "Not found" };
  return {
    title: `${page.role.label} internships and graduate roles in ${page.city.name}`,
    // Filtered lists (?level=…) point at this clean address.
    alternates: { canonical: `/jobs/${page.role.slug}/${page.city.slug}` },
  };
}

export default async function RoleCityPage({ params, searchParams }: PageProps<"/jobs/[role]/[city]">) {
  const { role: roleSlug, city: citySlug } = await params;
  const page = await load(roleSlug, citySlug);
  if (!page) notFound();
  const { role, city, jobs } = page;

  return (
    <main className="flex flex-col gap-6">
      <div>
        <p className="text-sm opacity-70">
          <Link href="/jobs" className="hover:underline">
            Roles
          </Link>{" "}
          /{" "}
          <Link href={`/jobs/${role.slug}`} className="hover:underline">
            {role.label}
          </Link>
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          {role.label}: internships, graduate and junior roles in {city.name}
        </h1>
      </div>
      <StatsPanel stats={statsOf(jobs)} />
      <Suspense fallback={<p className="text-sm opacity-70">Loading jobs…</p>}>
        <JobsView jobs={jobs} searchParams={searchParams} path={`/jobs/${role.slug}/${city.slug}`} />
      </Suspense>
    </main>
  );
}
