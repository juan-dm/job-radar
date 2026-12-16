-- Job listings pulled from company job boards (build plan step 3).
-- The crawler writes with the secret key, which skips Row Level Security.
-- A run compares each board's feed with what is stored and writes only
-- the differences: new jobs, changed jobs, jobs back after closing, and
-- jobs no longer in the feed (closed).

-- Crawl state, one row per company: which boards are due, and what went
-- wrong. Kept out of `companies`, which the public key can read in full
-- and which holds only what data/companies.csv says.
create table public.crawl_state (
  company_id bigint primary key references public.companies (id) on delete cascade,
  -- Last time the board was read and its jobs saved without error. Null = never.
  crawled_at timestamptz,
  -- Last time a run took this board, whatever the result. Stops two
  -- overlapping runs from taking the same board, and spaces out retries.
  attempted_at timestamptz,
  -- Why the last attempt failed. Null after a success.
  error text,
  -- Successful crawls in a row that found no jobs at all. Jobs close only
  -- once this reaches 2, so one empty answer from a feed can't wipe out
  -- a company's listings.
  empty_crawls smallint not null default 0 check (empty_crawls >= 0)
);

-- Internal only: RLS on with no policy, and no grant, so the public key
-- can't read or write it. The secret key skips RLS.
alter table public.crawl_state enable row level security;
revoke all on public.crawl_state from anon, authenticated;

create table public.jobs (
  id bigint generated always as identity primary key,
  company_id bigint not null references public.companies (id) on delete cascade,

  -- The job's ID on the company's board system, e.g. Greenhouse's job number.
  external_id text not null,
  title text not null check (title <> ''),
  -- The posting on the company's own board, where people apply.
  url text not null,

  -- As the board gives them, unprocessed. Step 4 (AI extraction) reads these.
  location text,
  department text,
  -- e.g. 'Intern', 'working_student', 'Full-time'. Not every board has it.
  employment_type text,
  -- Our countries the location places the job in. Empty = none of ours.
  countries text[] not null default '{}'
    check (countries <@ array['GB', 'ES', 'DE', 'FR', 'NL']),
  -- When the board says the job was posted. Null if it doesn't say.
  posted_at timestamptz,

  -- Plain text of the posting. Stored for jobs in our countries and jobs
  -- whose location can't be placed (e.g. 'Remote'); null for jobs clearly
  -- elsewhere, to save space.
  description text,
  -- Changes when the description changes, so step 4 knows what to re-read.
  description_hash text generated always as (md5(description)) stored,

  first_seen_at timestamptz not null default now(),
  -- Last time the crawler changed this row (new, changed, closed or reopened).
  updated_at timestamptz not null default now(),
  -- Null = open. Set when a successful crawl no longer finds the job.
  closed_at timestamptz,

  -- One row per job per board. This index also serves lookups by
  -- company_id, its first column, so the foreign key needs no other index.
  unique (company_id, external_id)
);

alter table public.jobs enable row level security;

-- Anyone may read jobs: the public site lists them (step 6).
create policy "Jobs are readable by everyone"
  on public.jobs
  for select
  to anon, authenticated
  using (true);

-- The public key may read every column except the description and its
-- hash: the site links to the company's own posting rather than copying
-- its text. Revoke first, because a table-wide grant would cover every
-- column. Because of this, the site must name the columns it reads:
-- `select *` is refused.
revoke all on public.jobs from anon, authenticated;
grant select (id, company_id, external_id, title, url, location, department,
              employment_type, countries, posted_at, first_seen_at, updated_at,
              closed_at)
  on public.jobs to anon, authenticated;

-- One row per crawler run, scheduled or manual: the record that it keeps
-- running without anyone.
create table public.crawl_runs (
  id bigint generated always as identity primary key,
  -- 'schedule' (Vercel) or 'manual' (npm run crawl).
  trigger text not null check (trigger in ('schedule', 'manual')),
  -- Vercel's ID for a scheduled run. The same run can be delivered twice;
  -- the unique key lets the second delivery see it and stop.
  execution_id text unique,
  started_at timestamptz not null default now(),
  -- Null while running, or if the run was cut off.
  finished_at timestamptz,
  boards_done integer not null default 0,
  boards_failed integer not null default 0,
  jobs_new integer not null default 0,
  jobs_updated integer not null default 0,
  jobs_reopened integer not null default 0,
  jobs_closed integer not null default 0,
  -- An error that stopped the whole run. Per-board errors go to crawl_state.error.
  error text
);

-- Internal only: RLS on with no policy, and no grant, so the public key
-- can't read or write it. The secret key skips RLS.
alter table public.crawl_runs enable row level security;
revoke all on public.crawl_runs from anon, authenticated;
