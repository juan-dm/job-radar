// /companies/<slug>: one company's early-career roles, with the same numbers
// and filters as a role × city page.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JobsView } from "../../_components/JobsView";
import { StatsPanel } from "../../_components/StatsPanel";
import { earlyCareer, safeHttpUrl, statsOf } from "../../../lib/public/jobs";
import { getCompany, getPublicJobs } from "../../../lib/public/queries";
import { companyParams } from "../../../lib/public/static-params";

export async function generateStaticParams() {
  return companyParams();
}

export async function generateMetadata({ params }: PageProps<"/companies/[slug]">): Promise<Metadata> {
  const company = await getCompany((await params).slug);
  if (!company) return { title: "Not found" };
  return { title: `${company.name}: internships, graduate and junior roles`, alternates: { canonical: `/companies/${company.slug}` } };
}

export default async function CompanyPage({ params, searchParams }: PageProps<"/companies/[slug]">) {
  const company = await getCompany((await params).slug);
  if (!company) notFound();
  const companyJobs = (await getPublicJobs()).filter((job) => job.company_id === company.id);
  const jobs = earlyCareer(companyJobs);
  const otherRoles = companyJobs.length - jobs.length;
  // Same rule as proxy.ts: a company in our list always has a page (200). Only the sitemap skips the empty ones.
  const website = safeHttpUrl(company.website);

  return (
    <main className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{company.name}</h1>
        <p className="mt-1 text-sm opacity-70">
          {company.category ? `${company.category.replaceAll("_", " ")} · ` : ""}
          {company.countries.join(", ")}
          {website && (
            <>
              {" · "}
              <a href={website} target="_blank" rel="noopener noreferrer" className="underline">
                website
              </a>
            </>
          )}
        </p>
      </div>
      {jobs.length === 0 ? (
        <div>
          <p>No open early-career roles right now.</p>
          {otherRoles > 0 && (
            <p className="mt-1 text-sm opacity-70">
              {`It has ${otherRoles} other open ${otherRoles === 1 ? "role" : "roles"} that ${otherRoles === 1 ? "isn't" : "aren't"} an internship, graduate or junior role.`}
            </p>
          )}
        </div>
      ) : (
        <>
          <StatsPanel stats={statsOf(jobs)} />
          <Suspense fallback={<p className="text-sm opacity-70">Loading jobs…</p>}>
            <JobsView jobs={jobs} searchParams={searchParams} path={`/companies/${company.slug}`} showCompany={false} />
          </Suspense>
        </>
      )}
    </main>
  );
}
