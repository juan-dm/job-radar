// The part of a page that depends on the address's filters: the filter form
// and the filtered list. It reads `searchParams` (a request-time value), so
// pages render it inside <Suspense> and keep the header and numbers static.
// `jobs` is the page's whole early-career set; the filters narrow it.
import { connection } from "next/server";
import { applyFilters, parseFilters, type PublicJob } from "../../lib/public/jobs";
import { FilterForm } from "./FilterForm";
import { JobCard } from "./JobCard";

export async function JobsView({
  jobs,
  searchParams,
  path,
  showCompany = true,
}: {
  jobs: PublicJob[];
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  path: string;
  showCompany?: boolean;
}) {
  const filters = parseFilters(await searchParams);
  // "Today" must be the visitor's today, not the day of the build: wait for a
  // real request before reading the clock (Next.js refuses new Date() during
  // prerendering otherwise).
  await connection();
  const now = new Date();
  const shown = applyFilters(jobs, filters, now.toISOString().slice(0, 10));
  return (
    <div className="flex flex-col gap-6">
      <FilterForm filters={filters} path={path} thisYear={now.getUTCFullYear()} />
      <section aria-label="Jobs">
        <h2 className="mb-3 text-sm opacity-70">
          {shown.length === jobs.length ? `${shown.length} roles` : `${shown.length} of ${jobs.length} roles match`}
        </h2>
        {shown.length === 0 ? (
          <p className="rounded-lg border border-dashed border-foreground/30 p-6 text-sm">
            No role matches these filters. Try removing one. Visa sponsorship and way of working only match jobs that say so; the other filters keep jobs that state nothing on that point.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {shown.map((job) => (
              <JobCard key={job.id} job={job} showCompany={showCompany} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
