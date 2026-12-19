# Status

Source of truth for where the build is. Updated by `/wrap-up` at the end of every session.

**Last updated:** 19 Dec 2026 (afternoon, after the dev2 attempt)
**Name and address (19 Dec):** the product is RoleSnipe, live at https://rolesnipe.vercel.app (old address redirects). Repo renamed to `juan-dm/rolesnipe`. Search Console: verified and `/sitemap.xml` submitted (Juan, 19 Dec).
**Current step:** 6 (public site), not started. Step 5 (evals) is done with one known gap: role family 87% on test, under the 90% target (below). Step 3 (crawler) is still watched to 20 Dec. Step 4 is done. Step 2 is done for now (188 companies, 159 with verified boards; next growth Aug–Sep 2027). Step 1 is done.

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

- 17 Dec, step 4a (AI extraction, run by hand):
  - Plan and decisions in decisions.md: Gemini's free tier (`gemini-3.5-flash-lite`), only for public job listings, never user data; a keyword screen picks which jobs the AI reads; results in `job_extractions` (one row per job, prompt version, provider and model) and `extraction_runs` (requests, tokens and cost per run); prompt versions are frozen folders.
  - Keyword screen (`lib/extract/candidates.ts`): 293 of 4,067 open jobs in our countries pass (title 240, board tag 20, description 33); 15 of them have no description.
  - Gemini call with structured output, a limiter for the free tier, email/phone redaction, cost logging (`lib/extract/`). `npm run extract` with `--dry-run`, `--list`, `--limit N`, `--freeze`.
  - Free-tier limits, both **confirmed by Google's own 429s**: 15 requests a minute, 500 a day (resets 09:00 CET).
  - Prompt v1 on 5 jobs found two errors (student agreement from "pursuing a degree"; hybrid from a sentence about the team), so prompt v2 fixed both; the v2 run confirms it on those 5.
  - v2 full run (65 min): 271 read, 1 failed (job 6014: start date in the wrong format twice), 21 postponed by Gemini 503 "high demand" (164 retries; about 1 request in 3 failed that afternoon). A second pass read 11 more, then hit the daily limit and stopped cleanly. **Total: 282 of 293 read, 1 failed, 10 waiting** for the next run. 476 requests, about 2,500 tokens a job, $0 (the paid tier would have charged $0.35).
  - What v2 found in the 271: level intern 157, junior 68, graduate 23, other 23; role growth/GTM 91, other 77, SWE 47, FDE/solutions 21, AI 15, product 14, data 6; work mode stated for 142; salary 29, graduation year 23, visa 12, deadline 2.
  - `rls_auto_enable()` can no longer be called through the public API (migration; the automatic RLS on new tables still works). Supabase's security check now shows only the intended "RLS on, no policies" notes.
  - 335 tests pass on Node 24; lint, type check and build clean.

- 17 Dec, first real scheduled crawl:
  - The 16:00 UTC run (`crawl_runs` id 19) read all 143 boards in 3 min: 0 failed, 157 new, 83 changed, 0 reopened, 170 closed. Health at 17:39 CET: last scheduled run 9 min old; failed runs, failing boards and boards not read in 26 h all 0.
  - The 170 closures were checked for partial feeds: spread over 48 boards (largest OpenAI 14 of ~900, Databricks 12, Adyen 12). Re-reading all 48 feeds found none of the 170 back, and each live feed matched our open count within ±5. Real closures.

- 17 Dec, step 4b (done as a crawler step, not a model tool; decisions.md, two entries):
  - All 99 open jobs in our countries without a description were on Personio boards whose feed leaves `<jobDescriptions>` empty (Personio 65, LiveEO 16, 7 smaller boards); the posting pages show the text. robots.txt allows it on all 22 Personio boards.
  - The Personio reader now opens the posting page for those jobs (`fetchDescription`, `readPersonioPage`, new dependency `node-html-parser`): the job's sections plus "About us". `needsDescription` now picks only jobs the feed gave no description for.
  - Step 4's "uses tools to open the posting" moved to step 8, where the match agent genuinely chooses its searches.
  - Local crawl of the 9 affected companies: 103 jobs got text (98 of the 99, plus 5 VMRay jobs we can't place), 957–9,659 characters. The one left is Novicap's "Talent Pool": its page has no job sections, so it's tried again on each daily crawl.
  - Screen after the crawl (`--dry-run`): 40 to read, which is the 28 from before (the 10 waiting and 18 new from today's crawl) plus the 12 Personio jobs first read from the title alone. "About us" added no passes by description (still 0; 1,517 skipped for no early-career words, as before).
  - Pushed `169ae3c` and `227ee1e`. 341 tests pass on Node 24; lint, type check and build clean. Code review: nothing to fix; its two notes are in decisions.md.
  - Deploy of `227ee1e`: superseded by the 4c deploy below, which includes it and is Ready.

- 17 Dec, evening: zod override and step 4c (scheduled extraction; decisions.md, three entries):
  - `npm audit fix` couldn't fix the zod warning (exact pins: `@vercel/schedules` → `@vercel/oidc` ^3 → `@vercel/cli-config` 0.3.1 → zod 4.1.11). An npm `overrides` entry lifts that zod to 4.6.7; `cli-config` tested with it in a temp folder. `npm audit`: 0. Replaces the 16 Dec "accepted" note.
  - Time limits (`rate-limit.ts`, `run.ts`): a run stops starting jobs after 4 min, and from 270 s no wait or request starts that couldn't end in time (`OutOfTime`); each request's timeout is the time left (Gemini `httpOptions.timeout`). The job in progress is postponed. Checked that an aborted request maps to `TransientError`.
  - Run guards: migration `20261217182249` adds `extraction_runs.execution_id` (unique: a repeat delivery does nothing) and `updated_at` (written after every job: an unfinished run that wrote in the last 6 min blocks a new one). Applied with `npx supabase db push --remote --yes`.
  - `app/api/extract/route.ts` on schedule `extract`: `30 */3 * * *` in `America/Los_Angeles`, jitter 15 (CET winter: 09:30, 12:30, …, 06:30). `GEMINI_API_KEY` on Vercel: own key, same Google project, Production only, Sensitive.
  - [Check] prompt files in the function: `route.js.nft.json` lists all 6. Clean builds without `outputFileTracingIncludes` list them too (Next follows the `process.cwd()` reads); the include stays as a guarantee.
  - `/back-to-work` now checks extraction health: last scheduled extraction, failed runs and failed jobs in 24 h, and the dry run's "To read".
  - 346 tests pass on Node 24; lint, type check and build clean. Code review: nothing must-fix; its 4 notes fixed (`5973212`).
  - Pushed `bd88ec2`..`5973212` at 19:49 CET. Production deploy `dpl_z1uEwPAuJ7HTsBz723gFYUEzAnfP` Ready; `vercel schedules inspect extract` shows it active as written.
  - `vercel schedules invoke extract` at 18:51 UTC: run 4 (`schedule`, with `execution_id`), screen 3.3 s, started from 482 requests used today, read 3 jobs (5643 intern/growth, 5890 junior/growth, 5908 junior/FDE), then Google's per-day 429 on the 4th request: `stop_reason daily_limit`, 17 s, $0 (paid tier $0.0038). Proves the prompt files, the key and the daily-limit stop on Vercel. Google refused at 482 in the afternoon but allowed 3 more now, so its daily count isn't an exact match for ours; the per-day 429 path covers that.
  - 37 of the 40 still waiting. Tonight's runs (21:30–06:30 CET) should each stop at once on `daily_limit`, or read a few if Google allows.

- 17 Dec, late evening: step 2, batch 3a (Spain) (decisions.md, "Batch 3a"):
  - Plan: grow the list from 173 toward 300+, UK and Spain first. They had only 29 (GB) and 33 (ES) early-career jobs read, against 145 for DE.
    - Sources checked: VC job boards on Getro; the EarlyCareers list, whose links all go to LinkedIn, so names only; the research doc.
    - levels.fyi skipped: its data pages load in the browser, and its `.md` pages answer our bot with 403.
  - `check-boards` refresh of the 143 existing boards (`bdc8c23`). Countries changed to match the live feeds for GoCardless, N26, Mollie and Plancraft.
  - Batch 3a (`4a52190`): +15 companies, now 188.
    - Boards we can read: Bitpanda, Airbnb, GitLab and Okta (Greenhouse), Pleo (Ashby).
    - Cabify moves from `unknown` to Greenhouse, but that board lists only Latin American jobs.
    - As `unknown`, with the real system in notes where found: Salesforce, Nvidia, Oracle, IBM, Cisco, HP, AstraZeneca, Johnson & Johnson, Mango, Siemens.
    - `load-companies`: Supabase has 188 companies, 157 of them with verified boards.
  - VC boards gave almost nothing for Spain: TheVentureCity is mostly Latin America and the US, Seaya's board is offline, and BACKED's only Spanish company was already listed.
  - New fallback when a careers page links to no board: try the company's name on each feed. It counts only when the feed reports exactly our company name (Bitpanda; GitLab, whose careers page links only to a "GitLab Prospects" talent-pool board).
  - Result:
    - The 6 new boards have 828 jobs, 130 of them in our countries (ES 42).
    - Only 6 of the 130 are early-career by title: 5 at Airbnb in France, 1 at Bitpanda in Spain.
    - Spain goes from about 33 to about 34 early-career jobs.
  - `unknown` rows: 28.
    - Workday confirmed: 1 (Johnson & Johnson).
    - Own careers sites: 6 (Google, Amazon, Microsoft, Meta, Apple, Revolut).
    - Other systems: Eightfold 2, SuccessFactors 1, Oracle Recruiting Cloud 1, Phenom 1, Avature 1.
    - Spotify: its old Lever board is empty.
    - System not identified yet: 14.
  - **Conclusion:** Spain's early-career roles sit mostly at big companies on their own systems, so more names from these sources won't close the gap. Batch 3b is on hold.
  - Build and lint clean. Code review had one must-fix: J&J's category, `other` → `us_eu_office`. Fixed. Pushed.

- 17 Dec, night: which job systems we can't read yet would add the most early-career jobs (step 2; decisions.md, "No reader for a new job system yet"):
  - The 14 `unknown` rows identified (systems in their notes). Two were on systems we read and are added:
    - Mistral AI: Ashby `mistral.ai`, 291 jobs, 4 Paris AI internships.
    - bunq: Recruitee `bunq`, 20 jobs.
    - Both verified by `check-boards` and loaded: Supabase has 188 companies, 159 verified, 26 `unknown`.
  - Checked the feeds, robots.txt and terms of Amazon, Google, Microsoft (Eightfold) and Workday. No reader is built:
    - Amazon's terms forbid collecting job postings, though it had the most jobs: 51 early-career in our role families.
    - Google has no feed, and its robots.txt blocks result pages after the first.
    - Microsoft and Workday show almost no early-career jobs in our countries in December, and rate-limit our bot hard.
  - If a reader is built later, Workday is first. **Re-check Workday in Aug–Sep 2027**, when internships are posted.
  - Three requests went where robots.txt or terms said no (Factorial 2, ASML 1, Amazon 21; what-broke.md). New hard rule in `CLAUDE.md`: before the first request to any new site, read its robots.txt and terms; if either forbids it, make no request.
  - The scraped Amazon titles were deleted from the scratch folder.
  - Local setup: this Mac's shell defaulted to Node 20, so `npm run extract` failed until it ran on Node 24. Fix: `nvm alias default 24`.

- 18 Dec, step 4 done:
  - The 09:30 CET scheduled extraction (run 9, started 09:39) read 39 jobs in 4 min and stopped on `time_limit`. 37 of them were first seen before the 17 Dec test run: exactly the 37 waiting. The 12:30 run read 14 new jobs and the 15:30 run 4, both finishing. 0 failed. The night runs (21:30–06:30) each used 1 request and stopped on `daily_limit`, as expected.
  - Personio re-reads: the 15 older Personio-board jobs read in runs 4 and 9 (the 12 first read from the title alone among them) now have text (3,054–6,992 characters). Work mode filled 13 of 15 (One Data and LANCH `not_stated`, which looks right), languages 15 of 15, cities 15 of 15, stack 11 of 15.
  - Stack needs a definition (prompt v3 and the labelling guide): it picks up tools that aren't tech (LinkedIn, Excel, CRM, Google Workspace) and the same tool under two names (SFDC, Salesforce).
  - "To read" 0; 325 jobs in our countries have a v2 answer and 1 has an error row.
  - Step 4's "Done when" is met apart from job 6014, so step 4 is called done.

- 18 Dec, evening: step 5, Claude labels the dev set (decisions.md, "Evals: Claude labels, checked by hand where Claude and v2 disagree"):
  - Change of plan: Juan doesn't hand-label. Five fresh Claude subagents labelled the 50 dev listings blind, from the guide and the listing text only (`evals/claude-labelling.md`). All 50 passed `label.py`'s checks, and each carries `labeller: "claude"`.
  - `npm run eval -- answers` writes v2's stored answers for the 174 listings to `evals/data/answers-v2.jsonl` (gitignored). It ran only after the labels were saved: 174 answers, 1 failed read (job 6014).
  - Claude vs v2 on the dev set: 27 fields disagree, in 24 listings. Level 2, role family 3, cities 4, languages 4, stack 11 (with the guide's "doesn't count" items left out on both sides), grad years 1, visa 2. That leaves 316 fields that agree.
  - `python3 evals/label.py --review`: 54 questions. 27 two-answer picks (options 1 and 2 in a fixed random order, whose is whose shown after the pick), job 6014's 7 fields labelled blind, and 20 spot-check fields labelled blind. Juan's answers carry `labeller: "juan"`. `evals/compare.py` holds the comparison rules, for `score.py` too.

- 18–19 Dec, night: the 54 review questions settled (decisions.md, "Evals: disagreements settled by a second blind Claude pass"):
  - Juan answered 10 by hand in `--review`, then switched plans: a second blind Claude subagent answered all 54 as the tool would have asked (`evals/claude-review.md`). Its answers stand for the 44 Juan hadn't done (`labeller: "claude-review"`); a separate Claude chat checked the hardest 10 of those (`claude-chat`) and changed 1 (job 5428's languages → `en`).
  - Result: Claude's label won 25 of the 27 disagreements, v2's answer 2. Spot check: 0 shared mistakes in 20, found by the second Claude pass, which can share Claude's mistakes.
  - `label.py` records who answered each question (`labeller`, reason, confidence; `record_check` for checks), and `--review --summary` counts them. Job 6014's stack fixed to `Claude Code` (Juan's typo).
  - Labelling guide v2 (Juan's call): nice-to-haves count in the stack; cities from both the `Location:` line and the text. All 50 dev labels re-checked: 1 changed (job 1658 gains `Cloudflare`).
- 19 Dec, commit 3: `python3 evals/score.py` (decisions.md, "Evals: scoring rules, and the v2 baseline on dev"). **v2 on dev (50):** level 96%, role family 92% (target 90%: met), cities 90%, languages 92%, stack 60% (precision 86%, recall 74%), grad years 96%, visa 94%. Every miss in `evals/results/v2-dev.md`. 7 of the 20 stack misses are only Excel/Sheets/Notion/LinkedIn.
- 19 Dec, late night: test set labelled, v2 baseline on test (decisions.md, two entries, "Evals: the test set …" and "Evals: the v2 baseline on test …"). Order changed on Juan's call: test before `eval run` and prompt v3.
  - `label.py --review` plans per split (dev's 54 questions unchanged); `score.py` adds tables by listing language and by country, every cell with its counts, groups under 20 marked "too small".
  - 12 fresh Claude subagents labelled the 124 test listings blind (v2's answers file moved out of the repo meanwhile; rewritten identical). 2 fresh review subagents settled 88 questions: 68 disagreements (Claude won 65, v2 3) and 20 spot-check fields (0 shared mistakes). No hand check.
  - **v2 on test (124):** level 94%, role family 89% (target 90%: missed by 2 listings), cities 96%, languages 91%, stack 69% (precision 86%, recall 79%), grad years 98%, visa 99%. 10 of 14 role-family misses are `growth_gtm` for `other`. German listings' role family 67% (14/21). Every miss in `evals/results/v2-test.md`.
- 19 Dec, late night: commit 4, `npm run eval -- run` (decisions.md, "Evals: eval runs and their own answers table"). New table `eval_answers` (migration applied to the live database), eval runs logged in `extraction_runs` with trigger `eval`, stop at 350 requests used that day. `answers --prompt` merges eval and production answers; v2's file re-exported identical. 379 tests pass; lint and type check clean. No Gemini request yet: the first real run is prompt v3 on dev.
- 19 Dec, late night: commit 5, the README's eval results: v2 on test, by language and country with counts and the under-20 groups marked, how the labels were made (no hand check on test) and how to rerun.

- 19 Dec, afternoon: prompt v3 to production, dev2, step 5 closed (decisions.md, five entries from "Autonomy section" to "v3 on dev2"):
  - New working rules (Juan): Autonomy section in CLAUDE.md (decide alone when decisions.md or the build plan point the way; stop only for money, production-schema changes, anything public, "Done when" changes, or product-changing choices). Additive changes to the private eval tables need no approval. Haiku `runner` agent for tests/lint/build/git; `code-reviewer` on Sonnet. No hint mode.
  - Prompt v3 (frozen, `lib/extract/prompts/v3/`): the guide's 10 [beyond v2] rules and the dev misses only; a full start date is cut to `YYYY-MM` in `tidy()`, so the database check is untouched. **v3 on test:** level 95%, role family 87% (v2 89%), cities 98%, languages 95%, stack 81% (69%), grad years 99%, visa 100%; README table has both columns.
  - **Production on v3** (`config.ts`, pushed `4ca75a9`). The scheduled extraction re-reads the 326 jobs v2 read, about 40–60 a run; v2's rows stay. First v3 run (21): 39 jobs, 0 failed, stopped on `time_limit` as designed; 56 v3 rows, 0 error rows.
  - **dev2** (49 listings outside the first 174, labelled blind by 5 Claude subagents; migration `20261219150000` allows split `dev2`): v3 scores role family 94%, with none of its 3 misses on the other vs growth_gtm boundary that causes 7 of the 16 test misses. Nothing to tighten from, so **no v4**; role family is a known gap.
  - Pushed through `eed4650`, then `4ca75a9`; `6d19727` and the later commits are local until pushed.

- 19 Dec, evening: dev-set eval GitHub Action (decisions.md, "Evals: the GitHub Action"):
  - `.github/workflows/eval-dev.yml`: `workflow_dispatch` + push to main on extraction/eval code only. Reads a fixed 20-listing sample of dev with production's prompt (`npm run eval -- run --ci`), scores it (`score.py --sample --min-answered 15 --min-score 0.8`). Secrets `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY` set on `juan-dm/rolesnipe` with `gh secret set`. CI stops at 300 requests used that day; no `eval_answers` writes. Read-only DB role not possible (the run logs to `extraction_runs`).
  - First run (`a8b4f06`): everything worked up to the cap guard: 298 requests already used that day by the v3 re-read, so it read 2 of 20 and went red on purpose. **Not yet a green run, so no README badge yet.**
  - Later 19 Dec: when the day's cap stops the run before the sample is read, the job now ends as a pass with a warning ("quota cap reached, eval not run") instead of red (decisions.md). 437 TypeScript tests pass. **Still no green run that really scored, so no README badge yet:** do the manual run after the 09:00 CET reset.
  - Re-read check, 19 Dec 17:00 UTC: v3 has 56 production rows, 0 errors; 270 still to read. Requests since the 09:00 CET reset: 300 (evals 223, production 71), so the 17:39 UTC run starts with 200 left and the five runs before the next reset can read about 200 of the 270. Draining as planned; finishes after tomorrow's reset.

## Known gaps
- **Role family on test: 87% (108/124), target 90%** (3 listings short). v3 was tuned on dev; dev2 (94%) didn't show the other vs growth_gtm boundary that causes 7 of the 16 test misses. Not fixed, not hidden: the README says so. Retest with the 250-listing sample in Aug–Sep 2027.
- **Job 6014** is fixed by v3 (read on 19 Dec with the start date cut to `YYYY-MM`); it counted as a gap under v2 only.

## Next action
1. **Step 6, public site, live and indexable (19 Dec).** Pages, filters, sitemap, canonicals and hard 404 are on main; `INDEXABLE = true`. Search Console done (19 Dec, Juan): site verified, `/sitemap.xml` submitted. Open: "Done when" is pages indexed there; check the Pages report once Google has crawled. Gemini stays on v3 for extraction; step 8 (match agent) must use a different free model (decisions.md).
2. **Production's re-read of v3:** "To read" should fall from 326 to 0 over about two days (about 40–60 a run, 8 runs a day). Check `/back-to-work`'s extraction numbers: `jobs_failed_24h` near 0, no failed runs. v3 error rows: 0 so far.
2b. **Step 5 leftover, nearly done:** the GitHub Action is built; it needs one green run, then add the badge to the README (`![eval-dev](https://github.com/juan-dm/rolesnipe/actions/workflows/eval-dev.yml/badge.svg)`). Run it with `gh workflow run eval-dev.yml -R juan-dm/rolesnipe` once the day's requests are under about 280 (check `extraction_runs`, or after the 09:00 CET reset once the v3 re-read has drained). Rerun by hand otherwise: `npm run extract -- --freeze --prompt vN`, `npm run eval -- run --prompt vN --split dev`, `python3 evals/score.py --prompt vN`; test only for a version that ships.
3. Step 3:
   1. **Watch 3 days of runs** (to 20 Dec) with `/back-to-work`'s crawl-health check: `last_scheduled_run` under 1 hour old, and `failed_runs_24h` and `boards_not_read_26h` at 0. Step 3 is done when the crawl runs daily without you and closed jobs disappear within 24 h.
   2. After the Personio boards' next scheduled crawl (around 13:00 UTC on 18 Dec, the first with the page reader on Vercel), check `boards_failed` stayed 0.
   3. The 8 boards new to the crawler: check the first scheduled run that reads them.
      - The six from batch 3a: Airbnb 178 jobs, Okta 338, GitLab 237, Bitpanda 26, Pleo 22, Cabify 27.
      - The two from 17 Dec night: Mistral AI 291, bunq 20.
      - `boards_failed` should be 0, and the run should end inside its time limit.
      - "To read" grows by a few jobs (Mistral's 4 Paris internships among them).

   Also in step 3, while the runs are watched: `check-boards` reuses the crawler's readers.
4. Aug–Sep 2027, when internships are posted:
   - Re-check Workday: decisions.md lists the three checks to do before building a reader.
   - Grow the company list again. Batch 3b (UK) sources: Octopus Ventures (179 companies), MMC (82), JamJar (67), Accel. The batch 3 scripts are in `private/batch3-scripts/`.
   - Two [Check]s by hand: Booking.com's public jobs system (open any job's Apply link) and Bloomberg's Avature site.

## For the README
- **Eval labels:** made by Claude (5 subagents, blind to the model's answers). Where Claude and prompt v2 disagree (27 fields in the dev set), plus job 6014's 7 fields where v2 failed, and 20 spot-check fields: 54 questions. Juan answered 10 by hand; a second blind Claude pass settled the other 44, and a separate Claude chat re-checked the 10 hardest of those (it changed 1). Mistakes both models share aren't caught, except by the spot check.
- **Spot check:** 20 fields where Claude and v2 agree, labelled blind by the second Claude pass: 0 were wrong (Juan labelled 1 of them himself, and agreed). The second pass is Claude too, so it can share the labeller's mistakes: this shows Claude agrees with itself, not that the shared answers are right.
- **Test set labels (124):** made the same way, with no hand check at all. 12 Claude subagents labelled blind; a second blind Claude pass (2 subagents) settled the 68 fields where Claude and v2 disagree (Claude won 65) and labelled 20 agreed fields blind (0 shared mistakes). Every test label and every settled disagreement is Claude's, so the test score measures agreement with Claude's reading of the guide.
- **README baseline:** v2 on test, `evals/results/v2-test.md`. Show per-language and per-country scores only with their counts; GB (18), ES (15), NL (11) and French (14) are under 20 listings, too small to compare.

## Blocking
- Nothing.

## Before step 6
- Domain: not now. Build on `job-radar-beryl-three.vercel.app` (Juan's call, 19 Dec); buy one later.
- Gemini's terms: re-read on 19 Dec (decisions.md, "Step 6: Gemini's terms"). Carried on with the free tier; the reading has some doubt.
- Search volumes for Germany, France and the Netherlands: still to check (WordStream).
- Every page is `noindex` and `robots.txt` blocks crawlers until Juan says "go public".
