-- Read-only public access for the site (build plan step 6; Juan approved a
-- view or RLS policies that expose only the columns the pages need).
--
-- What the public key can read after this:
--   * job_extractions: only the answer columns below, and only rows without
--     an error. Not tokens, cost, run ids, provider or model.
--   * public_jobs: one row per open job in our five countries that has a
--     usable answer (the newest one), with the company's name and slug.
--     No job descriptions: companies wrote them, and the apply link goes to
--     the company's own page.
-- The view is security_invoker, so it runs with the reader's rights and
-- row level security stays in force (a security-definer view would skip it).
-- Additive: no existing rows or grants change. docs/decisions.md, "Step 6:
-- the public jobs view".

grant select (
  job_id, prompt_version, extracted_at, error, level, role_family, cities, work_mode,
  grad_year_min, grad_year_max, languages_required, duration_months, start_date,
  visa_sponsorship, student_agreement, deadline,
  salary_min, salary_max, salary_currency, salary_period, stack
) on public.job_extractions to anon, authenticated;

create policy "Usable answers are readable by everyone"
  on public.job_extractions for select to anon, authenticated
  using (error is null);

create view public.public_jobs with (security_invoker = true) as
select
  j.id,
  j.title,
  j.url,
  j.location,
  j.countries,
  j.posted_at,
  j.first_seen_at,
  c.id as company_id,
  c.name as company_name,
  c.slug as company_slug,
  c.category as company_category,
  e.prompt_version,
  e.extracted_at,
  e.level,
  e.role_family,
  e.cities,
  e.work_mode,
  e.grad_year_min,
  e.grad_year_max,
  e.languages_required,
  e.duration_months,
  e.start_date,
  e.visa_sponsorship,
  e.student_agreement,
  e.deadline,
  e.salary_min,
  e.salary_max,
  e.salary_currency,
  e.salary_period,
  e.stack
from public.jobs j
join public.companies c on c.id = j.company_id
join lateral (
  select
    x.prompt_version, x.extracted_at, x.level, x.role_family, x.cities, x.work_mode,
    x.grad_year_min, x.grad_year_max, x.languages_required, x.duration_months, x.start_date,
    x.visa_sponsorship, x.student_agreement, x.deadline,
    x.salary_min, x.salary_max, x.salary_currency, x.salary_period, x.stack
  from public.job_extractions x
  where x.job_id = j.id and x.error is null
  order by x.extracted_at desc
  limit 1
) e on true
where j.closed_at is null
  and j.countries && array['GB', 'ES', 'DE', 'FR', 'NL'];

grant select on public.public_jobs to anon, authenticated;
