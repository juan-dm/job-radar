---
name: back-to-work
description: Start a Job Radar work session. Syncs with GitHub, loads the status notes and current step, checks the local setup, and states the single next action. Use when Juan says "let's get back to work" or runs /back-to-work.
---

# Back to work

Run these in order. Don't write or change any project code during this skill.

1. **Sync first.** Run `git pull --ff-only`, then `git status --short`. If there are uncommitted changes, list them.
2. **Load context.** Read `docs/status.md`. It's the source of truth for the current step and the next action, and it syncs between Juan's Mac and PC through GitHub. The build plan is already loaded through CLAUDE.local.md. If CLAUDE.local.md's "Current step" line disagrees with docs/status.md, docs/status.md wins.
3. **Local setup.**
   - If `node_modules/` is missing, run `npm install`.
   - Check that `.env.local` exists and contains the variable names listed in `.env.example`. Never print the values.
4. **Crawl and extraction health.** Nothing alerts Juan when a scheduled run fails, so check both here. Run this read-only query with the Supabase connector's `execute_sql` (project `vosaysttcucknfvttyvt`). Only `select`: never change data in this skill. The `ats` list is the systems in `READERS` (`lib/crawler/readers.ts`); update it if that changes.
   ```sql
   select
     (select max(started_at) from public.crawl_runs where trigger = 'schedule') as last_scheduled_run,
     (select count(*) from public.crawl_runs
        where started_at > now() - interval '24 hours'
          and (error is not null
               or (finished_at is null and started_at < now() - interval '10 minutes'))) as failed_runs_24h,
     (select count(*) from public.crawl_state where error is not null) as boards_failing_now,
     (select count(*) from public.companies c
        left join public.crawl_state s on s.company_id = c.id
        where c.board_verified_at is not null
          and coalesce(c.ats_board_id, '') <> ''
          and c.ats in ('greenhouse', 'lever', 'ashby', 'workable', 'personio', 'recruitee', 'teamtailor')
          and (s.crawled_at is null or s.crawled_at < now() - interval '26 hours')) as boards_not_read_26h,
     (select max(started_at) from public.extraction_runs where trigger = 'schedule') as last_scheduled_extraction,
     (select count(*) from public.extraction_runs
        where started_at > now() - interval '24 hours'
          and (error is not null
               or (finished_at is null and coalesce(updated_at, started_at) < now() - interval '10 minutes'))) as failed_extraction_runs_24h,
     (select coalesce(sum(jobs_failed), 0) from public.extraction_runs
        where started_at > now() - interval '24 hours') as jobs_failed_24h;
   ```
   Then run `npm run extract -- --dry-run` for the "To read" count (the keyword screen is TypeScript, not SQL). It only reads the database and makes no Gemini request.
   - `boards_not_read_26h` above 0 is the one that matters: the "every board about once a day" promise is broken, whatever the cause.
   - `last_scheduled_run` more than 1 hour old (runs are every 30 minutes) means the scheduler stopped: schedule disabled, or a broken deploy. Null means the scheduled crawl isn't live yet.
   - `failed_runs_24h` counts whole runs that crashed (an error) or never finished (cut off at the time limit). Should be 0.
   - `boards_failing_now` counts boards whose last try failed. One now and then is normal (a feed was briefly down); the same board failing for a day also shows in `boards_not_read_26h`.
   - `last_scheduled_extraction` more than 4 hours old (runs are every 3 hours, up to 15 minutes late) means the extraction schedule stopped: schedule disabled, a broken deploy, or a crash before the run's row is written (missing `GEMINI_API_KEY` or prompt file; Vercel's schedule history shows those as failed). A run skipped because another was still going writes no row either. Null means the scheduled extraction isn't live yet.
   - `failed_extraction_runs_24h` counts extraction runs that crashed (an error) or stopped without finishing (no progress written for 10 minutes). Should be 0.
   - `jobs_failed_24h` counts jobs the model couldn't answer usably twice; each keeps an error row in `job_extractions`. One now and then is normal (job 6014's date format); several in a day point at the prompt.
   - "To read" is the backlog. Up to about 60 is normal (one run reads about 60). More than that at two sessions in a row means the schedule isn't keeping up: look at the recent runs' `stop_reason` (`daily_limit`, `rate_limit`, `time_limit`) and Gemini 503s in Vercel's logs.
   - If anything is off, look up the details (`crawl_runs.error`, `crawl_state.error`, `extraction_runs.error`, `job_extractions.error`) before reporting.
5. **Report to Juan in 8 lines or fewer:**
   - Where we are: current step, and what was done last time.
   - Crawl health in one line and extraction health in one line: the numbers, or what's wrong.
   - Anything blocking, for example a missing `.env.local` variable, uncommitted work, or a paused Supabase project (give the dashboard link: https://supabase.com/dashboard/project/vosaysttcucknfvttyvt).
   - The single next action, and the plan for it in 2–3 plain sentences.
6. **Wait** for Juan to say go before writing any code.
