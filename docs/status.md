# Status

Source of truth for where the build is. Updated by `/wrap-up` at the end of every session.

**Last updated:** 16 Dec 2026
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
  - [Check] unplaced jobs: 563 kept a description without a country. Most are US cities with the state written out ("San Francisco, California", "Seattle, Washington"); 14 say "Anywhere in France, Belgium, Spain".

## Next action
1. Step 3, in this order: fix Workable jobs listed once per location (same ID; only the first copy's location is stored, 27 copies on Homa Games and Deblock) → place "Anywhere in France, Belgium, Spain" in FR/ES, and US state names, "Dublin, IE" and "Zürich, CH" as elsewhere → scheduled function on Vercel, deployed first without `SUPABASE_SECRET_KEY`; curl tests that `/api/crawl` can't be triggered; only then add the key (Production only, Sensitive) → `check-boards` reuses the readers → watch 3 days of runs.
2. Alongside: batch 2b (Spain top-up from EarlyCareers' list or levels.fyi; the VC boards had only 35 companies with a Spanish office), then more batches to 300–500 companies.

## Blocking
- Nothing.

## Before step 6
- Buy the domain.
- Check search volumes for Germany, France and the Netherlands.
