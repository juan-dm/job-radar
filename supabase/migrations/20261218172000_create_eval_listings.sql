-- Evals (build plan step 5): the listings hand-labelled to measure the AI
-- extraction, with their text frozen as the model saw it on the day they
-- were picked. Jobs close and descriptions change, but every eval run must
-- read the same text, or two runs' scores can't be compared.
-- Written by `npm run eval -- sample` (scripts/eval.ts). Decision:
-- docs/decisions.md, "Evals".
--
-- The text stays here, not in the public repo: companies wrote it. The
-- labels and scores, which are only facts about it, go in git (evals/).

create table public.eval_listings (
  -- restrict, not cascade: deleting a job must not quietly shrink the eval
  -- set (or, through job_extractions' cascade, remove its stored answers).
  job_id bigint primary key references public.jobs (id) on delete restrict,
  -- dev: looked at while improving prompts. test: scored only for the
  -- versions that ship, so tuning can't inflate the README number.
  split text not null check (split in ('dev', 'test')),
  -- The country the listing was picked for. A job can be in more than one;
  -- it counts for the one with fewer listings (lib/eval/sample.ts).
  country text not null check (country in ('GB', 'ES', 'DE', 'FR', 'NL')),
  -- The description's language, guessed from common words when picked.
  -- The labels record the real one.
  language_guess text not null check (language_guess in ('en', 'de', 'fr', 'es', 'nl')),
  -- What the model is told (listingText in lib/extract/extract.ts), as it was.
  title text not null,
  company text not null,
  location text,
  countries text[] not null,
  employment_type text,
  department text,
  posted_at timestamptz,
  description text not null,
  -- jobs.description_hash when picked: the stored answers read this text.
  description_hash text not null,
  sampled_at timestamptz not null default now()
);

-- Internal: RLS on with no policy, and no grant, so the public key can't
-- read or write it. The secret key skips RLS.
alter table public.eval_listings enable row level security;
revoke all on public.eval_listings from anon, authenticated;
