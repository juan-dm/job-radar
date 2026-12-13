-- Companies whose job boards we crawl (build plan step 2).
-- One row per company. The crawler (step 3) reads ats + ats_board_id
-- to know which public feed to call.

create table public.companies (
  id bigint generated always as identity primary key,

  name text not null,
  -- URL-safe name for the per-company pages, e.g. 'spotify'.
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  website text,

  category text not null
    check (category in ('big_tech', 'scale_up', 'fintech', 'ai_startup', 'us_eu_office', 'other')),

  -- Countries with a tech office, as ISO codes (UK uses 'GB').
  countries text[] not null
    check (
      cardinality(countries) > 0
      and countries <@ array['GB', 'ES', 'DE', 'FR', 'NL']
    ),

  -- Which job-board system (ATS = applicant tracking system) the company uses.
  ats text not null default 'unknown'
    check (ats in ('greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters',
                   'personio', 'recruitee', 'teamtailor', 'unknown')),
  -- The company's ID on that system, e.g. 'spotify' in jobs.lever.co/spotify.
  ats_board_id text,
  -- Last time the public feed answered with this board ID. Null = never checked.
  board_verified_at timestamptz,

  -- Where we found the company (e.g. 'levels.fyi', 'atomico').
  source text,
  notes text,
  created_at timestamptz not null default now(),

  -- A known ATS needs a board ID; 'unknown' must not have one.
  check ((ats = 'unknown') = (ats_board_id is null)),
  -- The same board can't be listed twice.
  unique (ats, ats_board_id)
);

-- Row Level Security: with it on, every request is denied unless a policy allows it.
alter table public.companies enable row level security;

-- Anyone (signed in or not) may read companies: the public site lists them.
-- There is no insert/update/delete policy, so the public key can't change data.
-- Our load script writes with the secret key, which skips RLS.
create policy "Companies are readable by everyone"
  on public.companies
  for select
  to anon, authenticated
  using (true);

grant select on public.companies to anon, authenticated;
