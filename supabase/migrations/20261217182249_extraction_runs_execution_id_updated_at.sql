-- Two columns for the scheduled extraction (app/api/extract/route.ts),
-- so a run never starts twice or on top of another (lib/extract/run.ts).

-- The scheduler's ID for a run of the `extract` schedule. Vercel Schedules
-- can deliver the same run twice; the second insert then fails on this
-- unique key and that delivery does nothing, as in crawl_runs. Null for
-- runs started by hand (npm run extract); a unique column allows many nulls.
alter table public.extraction_runs add column execution_id text unique;

-- When the run last wrote its counts: on insert, then after every job.
-- A run that hasn't finished and wrote in the last few minutes is still
-- going, so a new run waits for the next slot. A crashed or stopped run
-- (finished_at stays null) stops counting as going a few minutes later.
-- Added without a default first, so the runs already logged keep null
-- (unknown) instead of the time of this migration.
alter table public.extraction_runs add column updated_at timestamptz;
alter table public.extraction_runs alter column updated_at set default now();
