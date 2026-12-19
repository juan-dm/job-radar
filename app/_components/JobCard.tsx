// One job in a list. The title links to the company's own posting (the apply
// link from its job board); everything else was read from the posting's text
// by the AI extraction, so it is shown as a guide, not as the posting.
import Link from "next/link";
import { formatDate, formatPay, formatStart, LANGUAGE_NAMES, LEVEL_LABELS, safeHttpUrl, type PublicJob } from "../../lib/public/jobs";

function Fact({ children }: { children: React.ReactNode }) {
  return <li className="whitespace-nowrap">{children}</li>;
}

export function JobCard({ job, showCompany = true }: { job: PublicJob; showCompany?: boolean }) {
  const applyUrl = safeHttpUrl(job.url);
  const where = job.cities.length > 0 ? job.cities.join(", ") : job.location;
  const languages = job.languages_required.map((code) => LANGUAGE_NAMES[code] ?? code.toUpperCase());
  const graduating =
    job.grad_year_min === null || job.grad_year_max === null
      ? null
      : job.grad_year_min === job.grad_year_max
        ? `Graduating ${job.grad_year_min}`
        : `Graduating ${job.grad_year_min}–${job.grad_year_max}`;

  return (
    <article className="rounded-lg border border-foreground/15 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-medium leading-snug">
            {applyUrl ? (
              <a href={applyUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {job.title}
              </a>
            ) : (
              job.title
            )}
          </h3>
          <p className="mt-0.5 text-sm opacity-70">
            {showCompany && (
              <>
                <Link href={`/companies/${job.company_slug}`} className="hover:underline">
                  {job.company_name}
                </Link>
                {where ? " · " : ""}
              </>
            )}
            {where}
          </p>
        </div>
        <span className="rounded-full bg-foreground/10 px-2.5 py-0.5 text-xs font-medium">{LEVEL_LABELS[job.level]}</span>
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {job.deadline && <Fact>Apply by {formatDate(job.deadline)}</Fact>}
        {job.start_date && <Fact>Starts {formatStart(job.start_date)}</Fact>}
        {job.duration_months && <Fact>{job.duration_months} months</Fact>}
        {graduating && <Fact>{graduating}</Fact>}
        {job.work_mode !== "not_stated" && <Fact>{job.work_mode === "onsite" ? "On site" : job.work_mode === "hybrid" ? "Hybrid" : "Remote"}</Fact>}
        {languages.length > 0 && <Fact>Needs {languages.join(", ")}</Fact>}
        {job.visa_sponsorship === "yes" && <Fact>Sponsors visas</Fact>}
        {job.visa_sponsorship === "no" && <Fact>Right to work required</Fact>}
        {job.student_agreement === "required" && <Fact>University agreement needed</Fact>}
        {job.salary_min !== null && job.salary_currency && job.salary_period && (
          <Fact>
            {formatPay({
              min: job.salary_min,
              max: job.salary_max ?? job.salary_min,
              currency: job.salary_currency,
              period: job.salary_period,
            })}
          </Fact>
        )}
      </ul>

      {job.stack.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {job.stack.slice(0, 6).map((name) => (
            <li key={name} className="rounded bg-foreground/5 px-2 py-0.5 text-xs">
              {name}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
