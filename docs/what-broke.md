# What broke

One entry per real failure: what happened, the cause, the fix, and what changed so it doesn't happen again.

## Template
### YYYY-MM-DD: Short title
- **What happened:**
- **Cause:**
- **Fix:**
- **Prevention:**

---

### 2026-12-13: `supabase db push` tried to reach a local database
- **What happened:** `npx supabase db push` failed with `failed to connect to postgres ... dial error (connect ECONNREFUSED 127.0.0.1:54322)`.
- **Cause:** Supabase CLI v3 pushes to a local Supabase stack (running in Docker) by default. We never started one, because this project uses only the hosted database. The linked project is used only when `--remote` is passed.
- **Fix:** `npx supabase db push --remote --dry-run` to preview, then `npx supabase db push --remote`.
- **Prevention:** Always pass `--remote` to CLI commands that touch the database. Preview with `--dry-run` first.

### 2026-12-13: 16 of 45 guessed board IDs were wrong
- **What happened:** The first `check-boards` run found 12 boards missing (404) and 4 with 0 jobs.
- **Cause:** The IDs were guessed from memory. Many companies have moved system: 10 had moved to Ashby (e.g. GetYourGuide, Qonto, Doctolib), and some use a different ID (Trade Republic is `traderepublicbank` on Greenhouse).
- **Fix:** Probed the other supported systems with likely IDs. That found 11 boards; the other 5 went to `ats = unknown`.
- **Prevention:** Never mark a board as checked from memory. Every new row goes through `check-boards` before loading.

### 2026-12-13: Script type error would have broken the Vercel build
- **What happened:** `npx tsc --noEmit` failed: `Property 'message' does not exist` in `scripts/check-boards.ts`.
- **Cause:** The `Result` type had `status: "ok" | "zero_jobs"` in one entry, so TypeScript couldn't rule that entry out in the final `else` branch. `next build` type-checks every `.ts` file in the repo, including `scripts/`.
- **Fix:** Separate entries for `ok` and `zero_jobs`.
- **Prevention:** Run `npx tsc --noEmit` (or `npm run build`) before committing any new script.

### 2026-12-13: A "verified" board belonged to a different company
- **What happened:** `greenhouse/wise` passed the check (200, 18 jobs), but every job was in a US city. Its `company_name` is "Wise Worksite Field Sales", not Wise the fintech.
- **Cause:** The check proved that a board exists and has jobs, not whose board it is. Short, common IDs like `wise` are likely to clash.
- **Fix:** Moved Wise to `smartrecruiters/Wise` (375 jobs, company name "Wise").
- **Prevention:** The new countries step caught it, because no job was in our countries. Next: compare the company name where the API returns one (Greenhouse `company_name`, SmartRecruiters `company.name`, Workable `name`).

### 2026-12-13: Cloudflare showed no jobs in our countries
- **What happened:** All 553 Cloudflare jobs had a `location.name` of "Hybrid", "In-Office" or "Distributed".
- **Cause:** Cloudflare uses Greenhouse's location field for the work style and puts the place in a custom field, `metadata` → "Job Posting Location".
- **Fix:** For Greenhouse, also read any custom field whose name contains "location".
- **Prevention:** The check prints the 20 most common location texts that matched no country. Read that list after every run.

### 2026-12-13: `tsx --test` found no tests
- **What happened:** `npx tsx --test` and `npx tsx --test tests/` ran 0 tests.
- **Cause:** Node 20's test runner only looks for `.js` files by default, and Node 20 can't expand globs itself.
- **Fix:** `npm test` passes `tests/*.test.ts`. On Mac and Linux the shell expands it; on Windows, Node 22+ expands it.
- **Prevention:** Upgrade Node to 22 or later (Vercel already defaults to newer). Then globs work everywhere.

### 2026-12-15: `load-companies` failed on Node 20
- **What happened:** `npm run load-companies` stopped with "Node.js 20 detected without native WebSocket support" from `@supabase/supabase-js`. An earlier run had also stopped on a missing `SUPABASE_SECRET_KEY`, which was fixed in `.env.local`.
- **Cause:** supabase-js 2.x creates a realtime (WebSocket) client even when you only read and write tables, and it needs Node's built-in `WebSocket`, which Node 20 doesn't have. Node 20 is also past end of life (April 2026) and deprecated on Vercel.
- **Fix:**
  - Moved the project to Node 24 LTS: `.nvmrc` holds `24`, `package.json` has `"engines": { "node": "24.x" }`, and `@types/node` is on 24.
  - Installed with `nvm install 24`. We didn't add the `ws` package as a workaround.
- **Prevention:**
  - `engines` makes npm warn (`EBADENGINE`) on the wrong Node version, and `nvm use` in the repo picks the right one.
  - On Vercel, `engines.node` overrides the project setting, so a range like `>=24` would build on the newest Node (26.x today). `24.x` keeps local and Vercel on the same version.

### 2026-12-16: Called a VC job-board API before reading its robots.txt
- **What happened:** While sourcing batch 2, one request went to Getro's search API (`api.getro.com`) before its robots.txt was read. That robots.txt says `Disallow: /` for all bots.
- **Cause:** The robots check was done for the job-board pages, not for the separate API host behind them.
- **Fix:** Stopped using the API after that one call. Everything else came from the boards' public pages (sitemap, company and job pages), which allow bots with a 1 s delay.
- **Prevention:** Read robots.txt for every host before the first request to it, including API hosts behind a page. The batch-2 sourcing script (a one-off kept outside the repo) checks each board's robots.txt before fetching. `check-boards` only calls job-board APIs that are published for public use.

### 2026-12-16: SmartRecruiters' API turned out to block bots in robots.txt
- **What happened:** Before the first full crawl, robots.txt was read on every feed host. `api.smartrecruiters.com/robots.txt` says `Disallow: /` for every bot except LinkedInBot. `check-boards`, the early-career count script and the reader tests against live boards had already called it many times since 13 Dec.
- **Cause:** The prevention rule from the Getro entry above was applied to new hosts only. Job-board APIs published for public use were assumed to welcome bots, so their robots.txt was never read. A published API and a robots.txt that blocks bots can both be true.
- **Fix:** SmartRecruiters is out of the crawler and of `check-boards` (`BLOCKED_BY_ROBOTS` in `lib/crawler/readers.ts`). Its reader stays in the code, unused. 8 companies are affected, including Scalable Capital and Ubisoft (45 of 271 early-career titles in the 16 Dec count).
- **Prevention:** A system joins `READERS` only after its feed host's robots.txt has been read. Every host and its result is listed in `decisions.md` ("robots.txt on every feed host; SmartRecruiters out"). Per-company hosts (`<board>.recruitee.com`, `<board>.jobs.personio.de`, `<board>.teamtailor.com`) were checked on one board each.

### 2026-12-16: Workable jobs in several places kept only their first place
- **What happened:** After the first full crawl, 27 jobs on Homa Games' and Deblock's Workable boards were skipped as repeated IDs. Deblock's "Finance Manager" was stored as Spain only, though it's also offered in France and London.
- **Cause:** Workable's job list repeats a job once per place, each copy with the same shortcode and description. The reader turned each copy into its own job, and the crawl diff keeps only the first copy of an ID, as it should for true repeats.
- **Fix:** `parseWorkable` groups the copies by shortcode and makes one job with every place.
- **Prevention:** The crawl log prints "skipped" per board; any skip is now worth a look at that system's raw feed.

### 2026-12-16: Ashby's "European Union" hid the job's real location
- **What happened:** The [Check] after the first full crawl found 563 jobs with no country. Among them were Alan's "Paris, France; Madrid, Spain; …" and finmid's "Berlin / London / Remote", which plainly name our countries.
- **Cause:** Ashby gives "European Union" as the address country of remote-friendly jobs. `placeJob` read the country name before the text and stopped there, even though "European Union" places nothing.
- **Fix:** a country name that places nothing (neither one of ours nor clearly elsewhere) leaves the decision to the job's text.
- **Prevention:** Tests now cover a vague country name with a clear text. The [Check] query (`private/crawl-stats.ts`) is rerun after every placing change.

### 2026-12-16: `vercel link --yes` writes its own `.env.local` (near miss)
- **What happened:** Reading the `crawl` schedule needed the Vercel CLI's `schedules` command, which the installed CLI (59.10) doesn't have, so the latest (69.4) ran through `npx`. Its commands need a linked project. `vercel link --yes --project job-radar` linked it and then, without asking, created a `.env.local` holding a fresh `VERCEL_OIDC_TOKEN`. It ran in a scratch folder, so the repo's `.env.local` wasn't touched.
- **Cause:** Newer CLIs fetch an OIDC token into `.env.local` as part of linking, and `--yes` skips every question. Run in the repo, it would have written to the `.env.local` that holds our keys (we didn't test whether it overwrites the file or adds to it). `SUPABASE_SECRET_KEY` isn't on Vercel, so `vercel env pull` couldn't bring it back.
- **Fix:** Nothing to undo. The link was made from a scratch folder on purpose, because the CLI's habit of pulling env files was suspected beforehand.
- **Prevention:** Run `vercel link` and `vercel env pull` only from a scratch folder outside the repo, then run the other CLI commands (`schedules`, `logs`, `env ls`) from there. Never run them in the repo without first copying `.env.local` somewhere safe.

### 2026-12-17: A hand edit broke a row in `companies.csv`
- **What happened:** after GitLab's notes were changed with a plain text replace, `check-boards` couldn't read the CSV.
- **Cause:** the new notes contained a comma, and the field wasn't quoted, so the row had too many columns. The text replace couldn't know the field needed quotes.
- **Fix:** the row was rewritten with Python's `csv` writer, which adds the quotes. All 188 rows then parsed with 11 columns. The failed run wrote nothing.
- **Prevention:** change CSV rows only through a CSV writer (`csv.DictWriter` in the batch scripts, `writeCompanies` in `lib/company-csv.ts`), never with a text replace.

### 2026-12-17: Three requests the robots.txt or terms forbade, during the job-system investigation
- **What happened:** Ranking the job systems we can't read yet (decisions.md, "No reader for a new job system yet") broke the robots and terms rules three times:
  1. **Factorial:** `factorial.factorialhr.com/robots.txt` and `factorialhr.factorialhr.com/robots.txt` say `Disallow: /`. A follow-up one-liner fetched both pages anyway: 2 requests, 19 bytes each, nothing kept.
  2. **ASML:** `asml.wd3.myworkdayjobs.com/robots.txt` disallows `/ASMLEXT1/`, ASML's main career site. The count script checked only that robots.txt loaded, not its rules, and sent 1 search request to that site's API (`/wday/cxs/asml/ASMLEXT1/jobs`). The path isn't literally under `/ASMLEXT1/`, but the site's intent is plain.
  3. **Amazon:** 21 search requests to `amazon.jobs/en/search.json` were made, after its robots.txt (which allows them) but before its terms were read. The terms forbid "any collection or use of any job postings" and "any use of data mining, robots". The 326 titles collected were deleted from the scratch folder; only per-country totals remain in decisions.md.
- **Cause:** robots.txt and terms were treated as something to check alongside the requests, not before them. A script that fetches robots.txt but doesn't apply its rules gives false comfort (ASML). Terms were read in parallel with the counting, so the Amazon requests had already run by the time the terms came back. The Getro entry (16 Dec) had the same root cause: no hard stop before the first request to a new host.
- **Fix:** no more requests to any of the three. ASML is recorded as blocked, Amazon as forbidden by its terms, Factorial as blocked for every bot.
- **Prevention:** new hard rule in `CLAUDE.md`: before the first request to any new site, read its robots.txt and terms of use. Those two pages are the only requests allowed before then. If either forbids the access, make no request. Scripts must apply robots.txt rules to the exact paths they'll call, API paths included, not just fetch the file.

### 2026-12-19: `new Date()` in the filtered list failed Next.js's prerender check
- **What happened:** the server log of `/jobs/[role]/[city]` and `/companies/[slug]` showed "Next.js encountered the unstable value `new Date()` while prerendering" (from `JobsView`). Pages still answered 200, so nothing looked broken. The go-public subagent noticed it and showed it wasn't caused by the new proxy.
- **Cause:** `JobsView` read the clock to hide passed deadlines. With Partial Prefetching, the page can be prerendered with empty filters, and a clock read there would freeze "today" at build time.
- **Fix:** `await connection()` before `new Date()`, so the clock is only read for a real request. Log line gone after the fix; filters and counts unchanged.
- **Prevention:** after a build, start the server, request a few pages and grep its log for `Error:` before merging.
