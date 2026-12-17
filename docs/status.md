# Status

Source of truth for where the build is. Updated by `/wrap-up` at the end of every session.

**Last updated:** 17 Dec 2026
**Current step:** 3 (crawler), with step 2's company batches running alongside. Step 1 is done; step 2 is not (173 of 300–500 companies).

## Done
- Step 1, 20–21 Nov:
  - GitHub repo, Next.js 16.4 + TypeScript + Tailwind, placeholder homepage.
  - Vercel live at https://job-radar-beryl-three.vercel.app (Frankfurt functions, auto-deploys on push).
  - PostHog EU, cookieless, Production only.
  - Supabase project `job-radar` in Frankfurt.
- 12 Dec: workflow added (`/back-to-work`, `/wrap-up`, `code-reviewer` subagent).
- Step 2 so far, 13–15 Dec:
  - `companies` table as migration files, applied with the Supabase CLI.
  - `data/companies.csv` is the source of truth. Batch 1: 60 companies, 40 with a verified board, 20 on systems we can't read yet (`ats = unknown`).
  - `npm run check-boards` reads each board's public feed: job count, countries from job locations, and a check that the board belongs to the company.
  - `npm run load-companies` upserts the CSV into Supabase: 60 rows, and the public key reads 60.
  - Project on Node 24 LTS, locally and on Vercel. Build, lint and 69 tests pass; Vercel deploy green.
- 16 Dec:
  - Batch 2: 113 companies from 9 VC portfolio job boards (see decisions.md). Table now 173 companies.
  - `check-boards` reads Personio and Recruitee feeds too. Both are public (build plan check 2 done); a company can switch its Personio feed off (Getsafe, Greator, NVision).
  - `check-boards` reads Teamtailor's RSS feed, so every system in the table can be checked. VMRay marked "board verified manually"; Personio's own row set to its board.
  - Early-career count by title only (`lib/early-career.ts`): 271 of 4,229 jobs in our countries (6.4%). DE 157, FR 62, GB 28, ES 15, NL 14.
  - Step 3 started: crawler design in decisions.md; `jobs`, `crawl_state` and `crawl_runs` tables applied. Access checked: the public key can't read descriptions or the two internal tables; the secret key reads and writes all three.
  - Feed readers for all 8 systems (`lib/crawler/`), tested on cut-down real feeds; every job link must be http(s); `jobs.seniority` added.
  - robots.txt read on every feed host. SmartRecruiters' API host blocks bots, so its 8 companies are out of the crawler and `check-boards` (decisions.md, what-broke.md). Scalable Capital and Ubisoft have no board on our other systems.
  - Crawl logic (`diff.ts`, `due.ts`, `store.ts`, `crawl.ts`) and `npm run crawl`.
  - First full load: 142 boards, 0 failed, 10,161 jobs in 163 s. Open jobs in our countries: 4,042 (DE 1,734, GB 1,220, FR 815, ES 525, NL 319); 4,508 with a description. `jobs` is 23 MB of the free 500 MB. A second crawl of one board per system wrote nothing.
  - [Check] unplaced jobs: 563 kept a description without a country. Two fixes (what-broke.md): Workable jobs listed once per place are merged; Ashby's "European Union" no longer hides the text, and US states, "Dublin, IE" and big foreign cities count as elsewhere. After `npm run crawl -- --all`: 135 unplaced (mostly small German towns without a country), 4,067 jobs in our countries (DE 1,738, GB 1,228, FR 837, ES 545, NL 320), 4,105 with a description.
  - Scheduled crawl (`app/api/crawl/route.ts`, `vercel.json`): Vercel Schedules calls it every 30 minutes, after a random 0–15 minute delay. Each run crawls the boards that are due and stops starting new ones after 4 minutes; the rest wait for the next run. The `schedule/v1beta` trigger should make it private, with no public URL (decisions.md). The secret-key client is made in one place (`lib/supabase-admin.ts`). Code review findings fixed.
  - `/back-to-work` checks the crawl's health at the start of each session: four numbers from `crawl_runs`, `crawl_state` and `companies`.
  - Pushed and deployed at 23:12 CET: Production deploy `dpl_CYcBmrpDvtpytLZf8iXh8u52RKim` is Ready, with no schedule error in the build log. Before the push: lint clean, build passes, 245 tests pass on Node 24.
  - `SUPABASE_SECRET_KEY` is **not** on Vercel yet, as planned (Production has only the PostHog key and the two public Supabase values). Until it's added, every scheduled run stops at `createAdminClient()` before touching any data: Vercel's schedule history shows it as failed, and `crawl_runs` stays empty. That's expected.
- 16–17 Dec, scheduled crawl live:
  - Schedule confirmed with `vercel schedules inspect crawl`: active in Production, `*/30 * * * *`, UTC, jitter 15. Both `@vercel/schedules` [Check]s settled (decisions.md).
  - curl tests passed: GET and POST to `/api/crawl`, with and without all 10 fake `ce-*` headers, all got Vercel's static 404 and never reached the function (decisions.md, "No public trigger").
  - `SUPABASE_SECRET_KEY` added on Vercel: its own `vercel-production` secret key in Supabase (the laptop keeps its own), Production only, Sensitive. Redeployed by pushing `edb5098` (deploy `dpl_6QN6fBJkzawQ7dNssRitwYeiFDQB`).
  - First successful scheduled run: 13:00 UTC on 17 Dec, `crawl_runs` id 13, no error, status 200, ran in fra1, 2 s. It crawled 0 boards: all 143 were read at 19:39–19:42 UTC on 16 Dec and aren't due until 20 hours later.
  - Vercel CLI: the installed 59.10 has no `schedules` command, so use `npx vercel@latest` (69.4), run from a scratch folder linked with `npx vercel@latest link --yes --project job-radar`. Never link in the repo, since linking writes its own `.env.local` (what-broke.md).
  - Reading Vercel's logs: the runtime log's `region` is where the request entered Vercel's network (sfo1 for the scheduler), not where the code ran. The real one is `functionRegion` in `vercel logs function-invocations` (fra1).
  - Both runs so far fired 8 s after their slot (22:30:08, 13:00:08), so the 0–15 minute "random" delay looks like a fixed offset per schedule.

## Next action
1. Step 3, in this order:
   1. **Check the first real scheduled crawl with `/back-to-work`, after 17:15 CET on 17 Dec.** All 143 boards come due at 15:39–15:42 UTC, just after the 15:30 run (which fires at 15:30:08). So the 16:00 UTC run (17:00 CET) should take them; any it can't start within its 4 minutes go in the 16:30 run. Look for `crawl_runs` rows with `trigger = 'schedule'`, `boards_done` adding up to about 143, `boards_failed` near 0, and the four health numbers.
   2. **Watch 3 days of runs** (to 20 Dec) with `/back-to-work`'s crawl-health check: `last_scheduled_run` under 1 hour old, and `failed_runs_24h` and `boards_not_read_26h` at 0. Step 3 is done when the crawl runs daily without you and closed jobs disappear within 24 h.

   Also in step 3, while the runs are watched: `check-boards` reuses the crawler's readers.
2. Alongside: batch 2b (Spain top-up from EarlyCareers' list or levels.fyi; the VC boards had only 35 companies with a Spanish office), then more batches to 300–500 companies.

## Blocking
- Nothing.

## Before step 6
- Buy the domain.
- Check search volumes for Germany, France and the Netherlands.
