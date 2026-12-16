-- Seniority as the job board states it (build plan step 3), e.g.
-- 'Entry Level' or 'Internship' (SmartRecruiters), 'entry-level' or
-- 'student' (Personio), 'entry_level' (Recruitee). Unprocessed, like
-- department and employment_type; step 4 (AI extraction) reads it.
-- Null when the board doesn't say.
alter table public.jobs add column seniority text;

-- The public key reads it too. Column grants add to the ones already
-- given in 20261216190000_create_jobs.sql; description stays hidden.
grant select (seniority) on public.jobs to anon, authenticated;
