-- AI extraction (build plan step 4): what the model read out of each job
-- listing, and a log of every extraction run with its token use and cost.
-- Written with the secret key by `npm run extract`, later also by a
-- scheduled run. Decision: docs/decisions.md, "Extraction results in
-- their own tables".

-- One row per extraction run.
create table public.extraction_runs (
  id bigint generated always as identity primary key,
  trigger text not null check (trigger in ('schedule', 'manual')),
  started_at timestamptz not null default now(),
  -- Null while the run is going, or if it crashed or was cut off.
  finished_at timestamptz,

  -- What did the reading, from lib/extract/config.ts at the time.
  provider text not null check (provider <> ''),
  model text not null check (model <> ''),
  prompt_version text not null check (prompt_version <> ''),

  jobs_done integer not null default 0 check (jobs_done >= 0),
  jobs_failed integer not null default 0 check (jobs_failed >= 0),
  -- Every call to the model, retries and failures included. Free tiers
  -- limit requests per day, so before each call the run adds these up
  -- since the provider's daily reset.
  requests integer not null default 0 check (requests >= 0),

  -- output_tokens is the answer; thinking_tokens is what the model spent
  -- thinking before it. Paid tiers bill both at the output price.
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  thinking_tokens bigint not null default 0 check (thinking_tokens >= 0),
  -- What the run cost (0 on a free tier), and what the paid tier would
  -- have charged for the same tokens, from the prices in config.ts.
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0),
  list_cost_usd numeric(12, 6) not null default 0 check (list_cost_usd >= 0),

  -- Why the run stopped before reading every job it had. Null = it didn't.
  stop_reason text check (stop_reason in ('daily_limit', 'rate_limit', 'time_limit')),
  -- Why the whole run failed, if it did.
  error text
);

-- One row per job per prompt version: the fields the model read out of
-- the listing, or why reading it failed.
create table public.job_extractions (
  job_id bigint not null references public.jobs (id) on delete cascade,
  -- The prompt folder that produced the answer (lib/extract/prompts/v1/ ...).
  -- A new version gets new rows, so old answers stay for comparison.
  prompt_version text not null check (prompt_version <> ''),
  -- Also serves lookups by job_id, its first column, so the foreign key
  -- to jobs needs no other index.
  primary key (job_id, prompt_version),

  run_id bigint references public.extraction_runs (id) on delete set null,
  provider text not null check (provider <> ''),
  model text not null check (model <> ''),
  -- jobs.description_hash when the job was read. If the description
  -- changes after that, the job is read again.
  description_hash text,
  extracted_at timestamptz not null default now(),

  -- Why reading this job failed, e.g. a reply that didn't fit the schema
  -- twice. A failed job keeps its row, so it isn't tried again on every
  -- run, using up the daily limit.
  error text,

  -- The fields. "Not stated" is null, an empty list, or 'not_stated'.
  level text check (level in ('intern', 'graduate', 'junior', 'other')),
  role_family text check (role_family in ('product', 'ai', 'fde_solutions', 'swe', 'data', 'growth_gtm', 'other')),
  cities text[] not null default '{}',
  work_mode text check (work_mode in ('onsite', 'hybrid', 'remote', 'not_stated')),
  -- Graduation years the listing accepts, e.g. 2027 to 2028.
  grad_year_min smallint check (grad_year_min between 2000 and 2100),
  grad_year_max smallint check (grad_year_max between 2000 and 2100),
  -- Two-letter language codes: 'en', 'de', 'es', 'fr', 'nl' ...
  languages_required text[] not null default '{}',
  duration_months smallint check (duration_months between 1 and 60),
  -- A month as 'YYYY-MM', or 'asap'.
  start_date text check (start_date ~ '^(\d{4}-(0[1-9]|1[0-2])|asap)$'),
  visa_sponsorship text check (visa_sponsorship in ('yes', 'no', 'not_stated')),
  -- A university agreement or enrolment is needed: convenio de prácticas
  -- (Spain), convention de stage (France), Pflichtpraktikum (Germany).
  student_agreement text check (student_agreement in ('required', 'not_required', 'not_stated')),
  deadline date,
  salary_min numeric(12, 2) check (salary_min >= 0),
  salary_max numeric(12, 2) check (salary_max >= 0),
  salary_currency text check (salary_currency ~ '^[A-Z]{3}$'),
  salary_period text check (salary_period in ('year', 'month', 'week', 'day', 'hour')),
  stack text[] not null default '{}',

  -- Token use and cost for this job, as in extraction_runs.
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  thinking_tokens integer not null default 0 check (thinking_tokens >= 0),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0),
  list_cost_usd numeric(12, 6) not null default 0 check (list_cost_usd >= 0),

  check (grad_year_min <= grad_year_max),
  check (salary_min <= salary_max),
  -- A row is an answer or a failure. An answer always has these five.
  check (
    error is not null
    or (level is not null and role_family is not null and work_mode is not null
        and visa_sponsorship is not null and student_agreement is not null)
  )
);

-- For the foreign key to extraction_runs: Postgres doesn't index it on
-- its own, and deleting a run would otherwise scan the whole table.
create index job_extractions_run_id_idx on public.job_extractions (run_id);

-- Internal for now: RLS on with no policy, and no grant, so the public
-- key can't read or write either table. The secret key skips RLS.
-- Step 6 (public site) grants reads on the field columns, not the costs.
alter table public.extraction_runs enable row level security;
revoke all on public.extraction_runs from anon, authenticated;

alter table public.job_extractions enable row level security;
revoke all on public.job_extractions from anon, authenticated;
