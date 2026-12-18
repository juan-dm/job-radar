-- Evals (build plan step 5): a prompt's answers on the frozen eval
-- listings, from `npm run eval -- run` (lib/eval/run.ts). Kept apart from
-- job_extractions, which holds production's answers for the live jobs:
-- a prompt being tried on the eval set hasn't shipped, and it reads the
-- frozen text, not the job's current one. Decision: docs/decisions.md,
-- "Evals: eval runs and their own answers table".

create table public.eval_answers (
  -- cascade: an answer only means something next to its frozen listing.
  job_id bigint not null references public.eval_listings (job_id) on delete cascade,
  -- The prompt folder (lib/extract/prompts/v3/ ...), provider and model,
  -- as in job_extractions: one row per listing for each of them.
  prompt_version text not null check (prompt_version <> ''),
  provider text not null check (provider <> ''),
  model text not null check (model <> ''),
  -- job_id first, so this index also serves the foreign key to eval_listings.
  primary key (job_id, prompt_version, provider, model),

  run_id bigint references public.extraction_runs (id) on delete set null,
  -- eval_listings.description_hash when read: the text this answer read.
  description_hash text not null,
  extracted_at timestamptz not null default now(),

  -- Why reading failed (no usable answer in 2 tries). A failed read keeps
  -- its row and counts as wrong on every field, as in production.
  error text,

  -- The fields, with job_extractions' types and checks.
  level text check (level in ('intern', 'graduate', 'junior', 'other')),
  role_family text check (role_family in ('product', 'ai', 'fde_solutions', 'swe', 'data', 'growth_gtm', 'other')),
  cities text[] not null default '{}',
  work_mode text check (work_mode in ('onsite', 'hybrid', 'remote', 'not_stated')),
  grad_year_min smallint check (grad_year_min between 2000 and 2100),
  grad_year_max smallint check (grad_year_max between 2000 and 2100),
  languages_required text[] not null default '{}',
  duration_months smallint check (duration_months between 1 and 60),
  start_date text check (start_date ~ '^(\d{4}-(0[1-9]|1[0-2])|asap)$'),
  visa_sponsorship text check (visa_sponsorship in ('yes', 'no', 'not_stated')),
  student_agreement text check (student_agreement in ('required', 'not_required', 'not_stated')),
  deadline date,
  salary_min numeric(12, 2) check (salary_min >= 0),
  salary_max numeric(12, 2) check (salary_max >= 0),
  salary_currency text check (salary_currency ~ '^[A-Z]{3}$'),
  salary_period text check (salary_period in ('year', 'month', 'week', 'day', 'hour')),
  stack text[] not null default '{}',

  -- Token use and cost for this listing, as in job_extractions.
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  thinking_tokens integer not null default 0 check (thinking_tokens >= 0),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0),
  list_cost_usd numeric(12, 6) not null default 0 check (list_cost_usd >= 0),

  check (grad_year_min <= grad_year_max),
  check (salary_min <= salary_max),
  check (
    error is not null
    or (level is not null and role_family is not null and work_mode is not null
        and visa_sponsorship is not null and student_agreement is not null)
  )
);

-- For the foreign key to extraction_runs, as job_extractions_run_id_idx.
create index eval_answers_run_id_idx on public.eval_answers (run_id);

-- Internal: RLS on with no policy, and no grant, so the public key can't
-- read or write it. The secret key skips RLS.
alter table public.eval_answers enable row level security;
revoke all on public.eval_answers from anon, authenticated;

-- Eval runs are logged with the other runs, trigger 'eval': they share the
-- free tier's daily requests, which run.ts counts from this table, and the
-- "run still going" check keeps them from overlapping a scheduled run.
alter table public.extraction_runs drop constraint extraction_runs_trigger_check;
alter table public.extraction_runs add constraint extraction_runs_trigger_check
  check (trigger in ('schedule', 'manual', 'eval'));
