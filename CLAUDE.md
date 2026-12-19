# Job Radar (working name)

Early-career tech job radar for the UK, Spain, Germany, France and the Netherlands.
It pulls internship, graduate and junior listings straight from company job-board feeds. An AI agent then reads each listing to work out who can apply: level, role family, graduation year, languages, visa / right to work, deadline.

## Stack
- Next.js 16 (App Router) + TypeScript + React, styled with Tailwind CSS 4. This Next.js version is newer than most training data: follow @AGENTS.md and check `node_modules/next/dist/docs/` before writing Next.js code.
- Supabase (Postgres + auth)
- Vercel (hosting + scheduled jobs)
- PostHog (analytics)
- Python only inside `evals/`

## Target layout
- `app/`: pages and API routes
- `lib/crawler/`: one adapter per job-board system (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Personio, Recruitee, Teamtailor)
- `lib/extract/`: AI extraction agent and prompts
- `evals/`: hand-labelled listings, scoring scripts, results
- `supabase/migrations/`: database schema changes
- `docs/decisions.md` and `docs/what-broke.md`: feed the README

If create-next-app refuses because the folder isn't empty, scaffold in a temp folder and move the files in. Keep `CLAUDE.md`, `CLAUDE.local.md`, `private/` and `docs/`.

## Hard rules
- Data only from public job-board feeds and APIs. No LinkedIn scraping, no logging in to sites, no auto-applying.
- The crawler respects rate limits and sends a user agent with a contact URL.
- Before the first request to any new site (scripts, probes and one-off checks included), read its robots.txt and terms of use. Those two pages are the only requests allowed before then. If either forbids the access, make no request.
- Secrets live only in `.env.local`, which is never committed.
- Log LLM token usage and cost on every extraction run. User-facing AI features get per-user metering and caps.
- Any change to extraction prompts or the model means rerunning the evals and updating the README results table.
- Never commit `CLAUDE.local.md` or `private/`. Keep both in `.gitignore`.

## How to work in this repo
1. Before writing code, explain the plan in plain words and list the files you'll create or change. Wait for an OK.
2. Keep changes small: one commit per logical change, with a clear message.
3. After changing code, sum up each changed file in 1–2 plain sentences: what it does and how it connects to the rest.
4. When something breaks, explain the likely cause and give a hint first. Give the full fix only when asked.
5. For dashboard steps (Supabase, Vercel, PostHog, Google Search Console), give numbered click-by-click steps and say why each one exists.
6. Log every significant decision in `docs/decisions.md` (decision, options, why). Log failures and their fixes in `docs/what-broke.md`.

## Autonomy
Work through the build plan without asking. This replaces "wait for an OK" in rule 1 above: still explain the plan in plain words and list the files, but then go ahead. Rules 2–6 and the hard rules stay.
- Decide yourself whenever `docs/decisions.md` or the build plan already points the way. Log every decision you make in `docs/decisions.md`.
- Use the `runner` agent (Haiku) for mechanical jobs: tests, lint, build, git status/commit/push, and file searches.
- Run each large task (a feature, an eval run, a review) in a subagent, so the main session's context stays small. Give it a full brief (goal, files, constraints, what to report); it reports back, and the main session checks the result before relying on it.
- When something breaks, fix it yourself (this replaces rule 4's "hint first") and log the cause and fix in `docs/what-broke.md`.
- Stop and ask only for:
  1. **No free model is allowed.** The project stays fully free, with no billing. Check each model provider's terms (robots.txt and terms first, as in the hard rules). If the free tier of the current one doesn't allow what we do, find a free alternative whose terms allow it, run it on the dev and dev2 sets, compare it with the current prompt in the README, pick the best that clears its terms and say what and why. Stop only if none is allowed.
  2. **"Go public".** Until Juan says it, every page is `noindex` and `robots.txt` blocks all crawlers. No domain is bought for now: build on the `vercel.app` address.
  3. **A missed "Done when" target,** or any change to one.
  4. A change to a production table that deletes or alters existing data. Additive changes to the private eval tables need no approval.
- Already approved, don't ask again: read-only public access to the data through a view or RLS policies that expose only the columns the pages need (never job descriptions); the free tier for the batch extraction job.
- Checkpoint in step 6: when the first role × city page, company page and filters work, stop and send Juan the preview link.
- At each stop, give a 5-line summary: what's done, the decision needed, your recommendation.

## Commands
- `npm run dev`: local dev server at http://localhost:3000, reloads on save.
- `npm run build`: production build, the same one Vercel runs. Run it before pushing.
- `npm run lint`: ESLint with Next.js's recommended rules.
- `npm start`: serve the production build locally (after `npm run build`).
- Test, run crawler, run evals: not set up yet (crawler is step 3, evals step 5).
