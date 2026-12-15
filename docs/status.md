# Status

Source of truth for where the build is. Updated by `/wrap-up` at the end of every session.

**Last updated:** 15 Dec 2026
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

## Next action
1. Batch 2: about 120 companies, weighted to Spain, Germany, France and the Netherlands (batch 1 has GB on 42 of 60 companies, NL on only 22). Board IDs come from the job links on VC portfolio job boards (Point Nine, Atomico and similar), not from memory.
2. Run `check-boards`, read the unmatched-locations list, then `load-companies`.
3. More batches until the table holds 300–500 companies (step 2's "done when").

## Blocking
- Nothing.

## Before step 6
- Buy the domain.
- Check search volumes for Germany, France and the Netherlands.
- Confirm the Personio and Recruitee job feeds are public.
