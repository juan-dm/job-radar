# Status

Source of truth for where the build is. Updated by `/wrap-up` at the end of every session.

**Last updated:** 12 Dec 2026
**Current step:** 2 (company list). Step 1 (setup) is done.

## Done
- Step 1, 20–21 Nov:
  - GitHub repo, Next.js 16.4 + TypeScript + Tailwind, placeholder homepage.
  - Vercel live at https://job-radar-beryl-three.vercel.app (Frankfurt functions, auto-deploys on push).
  - PostHog EU, cookieless, Production only.
  - Supabase project `job-radar` in Frankfurt.
- 12 Dec: workflow added (`/back-to-work`, `/wrap-up`, `code-reviewer` subagent).

## Next action
1. Restore the paused Supabase project: https://supabase.com/dashboard/project/vosaysttcucknfvttyvt → Restore.
2. Put the Supabase URL and publishable key in `.env.local`, and check both are set in Vercel → Settings → Environment Variables.
3. Start step 2: build the company list.

## Blocking
- Supabase project is paused.

## Before step 6
- Buy the domain.
- Check that running a free site with users is allowed on a Student visa.
- Check search volumes for Germany, France and the Netherlands.
- Confirm the Personio and Recruitee job feeds are public.
