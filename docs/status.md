# Status

Source of truth for where the build is. Updated by `/wrap-up` at the end of every session.

**Last updated:** 16 Dec 2026
**Current step:** 2 (company list). Step 1 (setup) is done.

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

## Next action
1. Batch 2b: Spain top-up from another source (EarlyCareers' list or levels.fyi); the VC boards had only 35 companies with a Spanish office.
2. More batches until the table holds 300–500 companies (step 2's "done when").
3. Later: Teamtailor's public RSS feed (`<board>.teamtailor.com/jobs.rss`) in `check-boards`.

## Blocking
- Nothing.

## Before step 6
- Buy the domain.
- Check search volumes for Germany, France and the Netherlands.
