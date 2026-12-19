# Decisions

One entry per significant decision: what was decided, the options considered, and why.

## Template
### YYYY-MM-DD: Decision title
- **Decision:**
- **Options considered:**
- **Why:**

---

### 2026-11-20: Project files live at the repo root
- **Decision:** Moved everything out of a nested `job-radar/` folder so the git root and the project root are the same folder.
- **Options considered:** Keep the nesting and set Vercel's Root Directory to the subfolder; move `.git` down into the subfolder; flatten.
- **Why:** Claude Code only loads `CLAUDE.md` from the folder it starts in, and create-next-app and Vercel both expect `package.json` at the root. Flattening fixed all three with no extra settings to remember.

### 2026-11-20: Everything hosted in the EU, Supabase and Vercel side by side
- **Decision:** Supabase in Frankfurt (`eu-central-1`), Vercel functions in Frankfurt (`fra1`), PostHog on EU Cloud.
- **Options considered:** London for Supabase and Vercel; provider defaults (Vercel functions in Washington DC, PostHog in the US).
- **Why:** Users are in the UK and EU, so keeping their data in the EU makes GDPR simpler. Putting functions and the database in the same city avoids a cross-Atlantic round trip (about 90 ms) on every query once pages read from the database. Frankfurt is central to four of the five target countries.

### 2026-11-20: Start on vercel.app, buy the domain before going public
- **Decision:** Run on `job-radar-beryl-three.vercel.app` for now. Buy a domain before step 6.
- **Options considered:** Buy a domain now; buy before going public.
- **Why:** "Job Radar" is still a working name. Buying before step 6 means Google indexes the real address from the start, so there are no redirects or lost rankings later.

### 2026-11-20: Tailwind CSS for styling
- **Decision:** Tailwind CSS 4, as set up by create-next-app.
- **Options considered:** Plain CSS files; CSS Modules; Tailwind.
- **Why:** It's create-next-app's default and the most common choice with Next.js. Styles sit next to the markup, so a component can be read in one file.

### 2026-11-20: PostHog in cookieless mode, Production only
- **Decision:** `cookieless_mode: "always"`, EU servers, `defaults` pinned to `"2026-08-30"`, and the key set only in Vercel Production.
- **Options considered:** Normal cookies plus a consent banner; `"on_reject"` (cookies only if the visitor accepts, which needs a banner); cookieless always.
- **Why:** No cookie banner is needed before launch, and local or preview traffic doesn't skew the numbers. Pinning `defaults` means tracking only changes when we choose. Trade-off: without cookies, an anonymous visitor who returns on another day may count as new, which affects the 4-week retention metric in step 7. Revisit then (identify signed-in users, or switch to `"on_reject"` with a banner).

### 2026-12-13: Database schema as migration files, applied with the Supabase CLI
- **Decision:** Every schema change is a SQL file in `supabase/migrations/`, applied with `npx supabase db push`. The CLI is a dev dependency, so its version is pinned in `package-lock.json`.
- **Options considered:** Click tables together in the Supabase Table Editor; paste SQL into the dashboard SQL editor; migration files with the CLI.
- **Why:** Files in git show how the schema changed and why, and the database can be rebuilt from them. The CLI records which migrations already ran, so nothing is applied twice. Dashboard edits leave no history.

### 2026-12-13: `companies` table enforces its own rules
- **Decision:** CHECK constraints on `category`, `countries` and `ats`; a unique `(ats, ats_board_id)` pair; Row Level Security with a read-only policy for the public key.
- **Options considered:** Free-text columns validated only in app code; Postgres enum types; CHECK constraints.
- **Why:** The database rejects typos like `greenhous` no matter which script writes the row. CHECK lists are easier to change later than enum types. RLS means the publishable key, which is visible in the browser, can read companies but never change them.

### 2026-12-13: Company list lives in a CSV in git, checked against live feeds
- **Decision:** `data/companies.csv` is the source of truth. `scripts/check-boards.ts` calls each board's public feed once and writes `board_job_count` and `board_verified_at` back into the CSV. A load script (step 2c) copies the CSV into Supabase.
- **Options considered:** Edit rows in the Supabase Table Editor; keep the list in a spreadsheet; CSV in git.
- **Why:** Git shows who added or changed a company and when. The CSV can be reviewed in a pull request, and the table can be rebuilt from it at any time.

### 2026-12-13: A board with 0 jobs is never marked verified
- **Decision:** `board_verified_at` is set only when the feed answers 200 *and* lists at least one job. A 0-job board keeps `board_job_count = 0` and appears in the check's "to fix" list.
- **Options considered:** Trust any 200 response; treat 0 jobs as verified.
- **Why:** SmartRecruiters answers 200 with 0 jobs even for companies that don't exist. The first run showed Greenhouse and Lever do the same for abandoned boards: Spotify's Lever board and Trade Republic's old Greenhouse ID both exist but are empty. A 200 alone doesn't prove the ID is right.

### 2026-12-13: Companies on unsupported systems stay in the list as `ats = unknown`
- **Decision:** Keep them, with the real system (if known) in `notes`. The check script counts and lists them.
- **Options considered:** Drop them; keep them.
- **Why:** Big tech (Google, Amazon, Meta) runs its own careers sites, and those are some of the most-searched internships. Keeping them shows how much of the list each new adapter would unlock: 20 of the first 60 companies are unknown.

### 2026-12-13: `countries` comes from the live job feed
- **Decision:** For each verified board, `scripts/check-boards.ts` sets `countries` to our countries (GB/ES/DE/FR/NL) found among the open jobs' locations. If they can't come from a feed (no supported system, 0 jobs, board not found, or no jobs in our countries right now), the old value stays and `notes` gets "countries guessed".
- **Options considered:** Fill countries by hand from company websites; read them from the feeds.
- **Why:** A feed is evidence, while a hand-filled value is a guess that goes stale. It changes what the column means: "countries with open jobs (any role, sales included) at the last check", not "countries with a tech office". That's what the site needs, since it lists jobs.
- **How each system gives locations:**
  - Lever, Ashby and Workable have a structured country field (a code or an English name).
  - SmartRecruiters has one too, but returns jobs in pages of 100, so we ask its `country` filter once per country (5 requests) instead of reading every page.
  - Greenhouse has free text only. `lib/countries.ts` matches whole words: country names, local names and tech-hub cities, after lowercasing and stripping accents. Words that cause false matches (`DE` = Delaware, "New South Wales", Cambridge MA) are left out, and vague texts like "EMEA" give no country. A text is split into parts (`;`, `|`, `•`, `/`, "or"), and parts in the US or Canada (`Paris, TX`, `London, Ontario`) are ignored. The cases live in `tests/countries.test.ts` (`npm test`).
- **Politeness:** boards verified in the last 24 h are skipped. Workable gets at least 5 s between calls, since it answered 429 at 1 s.
- **Known gaps:** the first fill (13 Dec) ran before the US/Canada guard existed, so those values get corrected on the next run after 24 h. The column comment in the first migration still says "countries with a tech office"; it gets updated with step 2c's migration.

### 2026-12-13: Node's built-in test runner, no test framework
- **Decision:** `node:test` + `node:assert`, run through `tsx` (`npm test` = `tsx --test tests/*.test.ts`).
- **Options considered:** Vitest; Jest; Node's built-in runner.
- **Why:** No new framework to learn or install; `tsx` is already here for scripts. Vitest is the upgrade path if we need watch mode or mocking later.

### 2026-12-13: One category per company, first matching rule wins
- **Decision:** Check the rules in this order and take the first that fits:
  1. **ai_startup:** founded 2015 or later, and the main product is an AI model or built around one.
  2. **fintech:** the main product is a financial service: payments, banking, investing, insurance or financial data.
  3. **big_tech:** listed, 10,000+ employees, and the main product is software, internet services or consumer hardware.
  4. **us_eu_office:** headquartered in the US, and none of the above.
  5. **scale_up:** founded 2005 or later, 100+ employees, headquartered outside the US.
  6. **other:** everything else with tech roles, e.g. hardware, games or industrial companies.
- **Options considered:** Free judgement per company; several categories per company; one category from ordered rules.
- **Why:** Ordered rules give the same answer whoever adds the row, and one category keeps the site's filters simple. The order puts what a student filters on first (AI, fintech) before where the company is from. Employee counts and headquarters come from the company's own site or Wikipedia when the row is added.
- **Applied to batch 1:** Stripe, Visa and Bloomberg moved from us_eu_office to fintech, Alan (health insurance) from scale_up to fintech, and Zalando (listed, about 15,000 employees) from scale_up to big_tech.

### 2026-12-15: A board must prove it belongs to the company
- **Decision:** `check-boards` only marks a board verified if it's the company's own.
  - Greenhouse (`company_name` on each job), SmartRecruiters (`company.name`) and Workable (account `name`): the name must equal ours after normalising (lowercase, no accents or punctuation, `&` = "and", legal forms like GmbH/SE/Ltd/Group dropped).
  - Lever and Ashby give no company name: at least one job description must mention ours as whole words.
  - A mismatch records the job count but not the verified time, keeps countries as guessed, and lists the row in the report. If a mismatch is fine (e.g. a rename), `board name: <name>` in the row's notes adds that name for that row.
- **Options considered:** Partial matching (one name contains the other); fuzzy matching (edit distance); strict equality plus a by-hand override.
- **Why:** Partial matching is exactly what lets "Wise" match "Wise Worksite Field Sales", and fuzzy matching makes short names collide. Strict equality flags some real variants ("Mistral AI" vs "Mistral"), but each needs clearing by hand only once, and a wrong board can't slip through. Descriptions are searched as whole words, so "Alan" doesn't match "balance". Job URLs are not searched, because they contain the board ID itself.
- **Known weakness:** the Lever/Ashby description check is weaker for short names that are also ordinary words ("Wise", "Alan"): a wrong board passes if any description uses the word. If that bites, require the name next to "at", "join" or "about".
- **`--force`:** ignores the 24 h skip, for reruns after a change to how boards are read.

### 2026-12-15: Load companies by upsert on slug, never delete
- **Decision:** `npm run load-companies` sends every CSV row in one upsert (insert, or update when the slug exists) with the secret key, then lists rows that are in the table but not in the CSV, without deleting them.
- **Options considered:** Delete everything and re-insert; upsert row by row; one bulk upsert.
- **Why:**
  - Delete-and-insert would give every company a new `id`, which breaks links once jobs reference companies (step 3).
  - One bulk request is one Postgres statement, so a single bad row cancels the whole load instead of leaving the table half-updated.
  - Deleting a company will also delete or orphan its jobs, so it stays a deliberate, manual step.
- **Secret key:** only in `.env.local`, read by the script with Node's `loadEnvFile`. It never gets `NEXT_PUBLIC_` and is never printed. (Changed 16 Dec 2026: it now also goes to Vercel for the crawler; see "Crawler design".)

### 2026-12-15: Node 24 LTS everywhere, pinned as `24.x`
- **Decision:** Node 24 locally (`.nvmrc`) and on Vercel (`"engines": { "node": "24.x" }`), with the Vercel project setting set to match. `@types/node` is on 24.
- **Options considered:** Stay on Node 20 and add the `ws` package; Node 22, 24 or 26; a range like `">=24"` or one major version like `"24.x"`.
- **Why:**
  - Node 20 is end of life, and supabase-js needs the native WebSocket that Node 22 and later have.
  - 24 over 22: Node 22 reaches end of life on 30 April 2027, around when the site goes public. Node 24 is supported until 30 April 2028. The first pick was 22, switched to 24 the same day, before anything was pushed.
  - 24 over 26: 26 only became LTS in October 2026, so 24 has had longer for libraries to be tested on it.
  - Vercel builds with the latest version matching `engines`, so `">=24"` would build on 26.x while local runs 24. `"24.x"` keeps them the same, so "works on my machine" means "works on Vercel".
- **Added 16 Dec 2026:** `npm test` needs Node 24 too. Its pattern `"tests/**/*.test.ts"` is quoted so that Node's test runner expands it (the shell's `*` can't reach `tests/crawler/`), and Node 20 can't. Run `nvm use` first.

### 2026-12-16: Batch 2 board IDs come from VC portfolio job boards
- **Decision:** Batch 2 (113 companies) was taken from 9 VC portfolio job boards on Getro: HV Capital, Partech, Earlybird, Headline, HTGF, b2venture, Point Nine, Atomico and Peak. For each board: its sitemap, then each company's page (staff, founding year, offices), then 1–3 job pages. The original job link on a job page gives the system and board ID (`jobs.ashbyhq.com/<id>/…`). `source` is `vc:<board domain>`.
- **Kept:** an office in ES, DE, FR or NL; at least 30 staff; a board on one of our 8 systems. German-only companies on Personio, Recruitee or Teamtailor needed 100+ staff. Dropped: companies already in batch 1, the VC firms themselves, and OneFit (it shares the Greenhouse board `usc` with its owner Urban Sports Club).
- **Options considered:** board IDs from memory; guessing IDs from company names and testing them; VC job boards.
- **Why:**
  - A job link is evidence: the ID is copied from a live posting, not guessed.
  - VC portfolios weight the list toward ES/DE/FR/NL startups, where batch 1 was GB-heavy.
- **Limits we respected:**
  - Getro's search API (`api.getro.com`) disallows all bots in its robots.txt, so we read the boards' public pages instead. Those allow bots, with a 1 s crawl delay.
  - Consider boards (Balderton, Alven, XAnge) need a browser CSRF token, so they were skipped. JME (Airtable) and Breega (Teamtailor) render jobs in the browser only.
- **Facts for the category rules:** staff count, founding year and HQ come from Wikidata when the company has an entry (44 of 113), otherwise from the VC board's company profile. Each row's notes say which (`facts: …`). Close calls are marked `category borderline` in notes; companies with both US and EU offices and no clear HQ are marked `hq unclear`.
- **Known gap:** Spain. Only 35 companies across all 9 boards have a Spanish office. A Spain top-up (batch 2b) comes from another source.

### 2026-12-16: check-boards reads Personio and Recruitee feeds
- **Decision:** `check-boards` now checks Personio and Recruitee boards like the others: job count, countries, ownership. Teamtailor is still skipped.
  - **Recruitee:** `https://<board>.recruitee.com/api/offers/` (JSON). Each offer has `company_name`, which must equal ours, and a 2-letter country code per location.
  - **Personio:** `https://<board>.jobs.personio.de/xml` (XML; `.com` serves the same board). There's no country field, only office city names ("München"), matched by `lib/countries.ts`. There's no clean company name either: `subcompany` is a legal entity ("ottonova Krankenversicherung AG - 9698"), so ownership works as for Lever and Ashby: our name must appear as a whole word in a job's subcompany or description.
  - XML is read with `fast-xml-parser` in `lib/personio.ts`, tested in `tests/personio.test.ts` (both moved to `lib/crawler/` and `tests/crawler/` on 16 Dec 2026, when the crawler started using them).
- **Options considered:** reading the XML with regular expressions; a parser library (`fast-xml-parser`, `xml2js`).
- **Why:** Regular expressions break on CDATA sections and escaped characters, and a parser is the standard way. `fast-xml-parser` is MIT-licensed and widely used (the AWS SDK depends on it), with 6 small dependencies from the same maintainers; `xml2js` is older and slower.
- **Build plan check 2, result (16 Dec 2026):** both feeds are public, with no login or key.
  - Recruitee: 3 of 3 boards answered (Qualifyze, Upslide, Container xChange).
  - Personio: 21 of 24 boards answered. Getsafe, Greator and NVision answer 404 on the feed while their careers pages work: a company can switch the feed off.
  - The check was done on German and French companies; no Dutch company in our sources uses Recruitee. The feed is the same API for every company.
- **Known weaknesses:**
  - A Personio feed can have empty descriptions and a bare subcompany ("GmbH"). VMRay's feed never names the company, so its board can't pass the ownership check and stays unverified.
  - Personio offices are often small towns (Thermondo lists installer towns such as Kassel and Ulm) that `lib/countries.ts` doesn't know, so they give no country. The crawler (step 3) needs a better way to place locations.
  - The ownership check by whole-word mention is weak for names that are ordinary words ("Enter"). Enter's board (`baupal-gmbh`, subcompany "baupal GmbH") was checked by hand: its jobs describe Enter's heat-pump and solar business.
- **Teamtailor:** career sites have a public RSS feed (`<board>.teamtailor.com/jobs.rss`). Added later the same day; see the next entry.

### 2026-12-16: Teamtailor via its RSS feed, and "board verified manually"
- **Decision:** `check-boards` reads Teamtailor from `https://<board>.teamtailor.com/jobs.rss` (`lib/teamtailor.ts`, now `lib/crawler/teamtailor.ts`). The channel title is the company name (strict name check), and each job's `tt:country` gives the country. Every system the `companies` table allows can now be checked, so the "not checkable yet" path is gone.
- **Decision:** a row whose notes contain `board verified manually` skips the ownership check: job count and countries are still read from the feed. Used for VMRay, whose Personio feed has no descriptions and only "GmbH" / "Inc." as subcompany, while its board ID came from a live VMRay job link.
- **Options considered:** for Teamtailor, its REST API or the public RSS feed. For VMRay, leave it unverified, accept a fake board name like "GmbH", or a note that says a person checked it.
- **Why:**
  - RSS needs no key, is allowed by Teamtailor's robots.txt, and carries the company name and countries we need.
  - A fake board name would accept any board whose text says "GmbH". The note says plainly what happened, and the reason sits next to it in notes. It should stay rare: only when the feed can't prove ownership and the ID came from a live job link.
- **Noted for step 4:** Teamtailor career sites send `Content-Signal: ai-train=no, ai-input=yes` in robots.txt: their text may be given to an AI as input but not used to train one. Extraction is input, so it fits.

### 2026-12-16: Crawler design (step 3)
- **Decision:** the crawler runs on Vercel Schedules every 30 minutes as a private function (`app/api/crawl/route.ts`). Each run takes the verified boards not crawled in the last 20 hours, oldest first, and works for about 4 minutes at 1 request a second. `npm run crawl` runs the same code locally.
- **Options considered:** a GitHub Actions scheduled workflow with the key in GitHub's secrets; Vercel's older Cron Jobs; Vercel Schedules.
- **Why:** Vercel is already the stack, and a Schedules function target has no public URL. Small runs every 30 minutes stay well inside the function time limit, and a board that fails is retried in a later run instead of waiting a day.
- **Secret key on Vercel:** the crawler writes to Supabase, so `SUPABASE_SECRET_KEY` goes on Vercel, for Production only and marked Sensitive (its value can't be read back from the dashboard). Preview deployments, which any branch gets, don't receive it.
- **No public trigger:** a plain browser request to `/api/crawl` must not start a crawl. The `@vercel/schedules` README says a function with the `schedule/v1beta` trigger "is private: only the scheduler can invoke it" and is "not publicly routable". That is the guarantee we rely on: `handleSchedule` itself only checks that the scheduler's `ce-*` headers are present, and anyone could send those. **[Check]** after the first deploy: request `/api/crawl` with curl, GET and POST, with and without fake `ce-*` headers. If any of them starts a run, switch to a path target, which must check a `CRON_SECRET` in the `Authorization` header.
  - **Checked 16 Dec 2026, 22:33 UTC: passed.** Five requests to the production URL: a baseline POST to `/api/does-not-exist`; GET and POST to `/api/crawl`; GET and POST to `/api/crawl` with all 10 `ce-*` headers set to the values `handleSchedule` accepts. All five got 404, the same as the baseline (Vercel's 404 page, `x-matched-path: /404`). Vercel's request records show each one served by the static `/404` route. The only function invocation in that window is the scheduler's own run at 22:30 UTC. No runtime log lines after 22:33 UTC, and no new `crawl_runs` row (highest id still 12). The scheduler's run did reach the function and failed on the missing key, as planned.
- **Deploy order:** the first deploy of the scheduled function goes out without `SUPABASE_SECRET_KEY` on Vercel, so a run started by mistake can't write anything. The key is added only after the curl tests show the route can't be triggered.
- **Writes only differences:** each run compares a board's feed with the stored jobs and writes only new, changed, reopened and closed jobs. A `last_seen_at` on every job would rewrite thousands of rows a day to say nothing new. A job is open while `closed_at` is null, and `crawl_state.crawled_at` says when its board was last read.
- **Crawl state in its own table:** `crawl_state` (one row per company) holds `crawled_at`, `attempted_at`, `error` and `empty_crawls`. On `companies` these would be public, because the public key reads every `companies` column, and `companies` would no longer be just what the CSV says.
- **Closing a job:** only after a fully successful fetch of its board. A failed fetch closes nothing. A board that suddenly returns zero jobs must do it twice in a row (`crawl_state.empty_crawls`) before its jobs close. Accepted cost: when a whole board goes empty, its jobs close after about 40 hours instead of 24.
- **Descriptions:** stored for jobs in our 5 countries and for jobs whose location can't be placed (empty, "Remote", "EMEA"). Jobs clearly elsewhere (a feed country code outside our 5, another country's name, or a US state code like "Austin, TX") keep title, link and location but no description, to stay inside Supabase's free database size. **[Check]** after the first full load: how many jobs couldn't be placed (`countries = '{}' and description is not null`).
- **Who can read what:** the public key can read every `jobs` column except `description` and `description_hash`, since the site links to the company's own posting. So the site must name its columns: `select *` on `jobs` is refused. `crawl_state` and `crawl_runs` are internal: no policy and no grant, so only the secret key reads them.

### 2026-12-16: robots.txt on every feed host; SmartRecruiters out
- **Decision:** the crawler reads only feeds whose host's robots.txt lets our bot in. SmartRecruiters' API host doesn't, so its 8 companies are out of the crawler and `check-boards` until that changes. Its reader stays in the code.
- **Options considered:** treat SmartRecruiters' published Posting API as permission despite robots.txt; read its HTML career pages on `jobs.smartrecruiters.com` (no robots.txt there) instead; leave the 8 companies out.
- **Why:** robots.txt is the site's own statement of what bots may do, and "the crawler respects robots.txt" is a rule we can explain and check. Reading the HTML pages would get the same data the API host refuses, and would break the "public feeds and APIs only" rule. Cost: 8 companies, about 720 jobs, and 45 of 271 early-career titles (Scalable Capital 29, Ubisoft 8).
- **What each host says** (read 16 Dec 2026):
  - `boards-api.greenhouse.io`: allowed (only `/embed/` is blocked).
  - `api.lever.co`, `api.eu.lever.co`: allowed, `Crawl-delay: 1`, which our 1 s gap between requests already meets.
  - `api.ashbyhq.com`: robots.txt answers 401. The robots standard (RFC 9309) treats a 4xx answer as "no rules", so allowed.
  - `apply.workable.com`: allowed.
  - `<board>.recruitee.com`: allowed (only `/v/` is blocked).
  - `<board>.jobs.personio.de`: allowed.
  - `<board>.teamtailor.com`: allowed (`/jobs.rss` isn't blocked).
  - `api.smartrecruiters.com`: **blocked** for every bot except LinkedInBot.
- **Looked for other routes (not built):**
  - `jobs.smartrecruiters.com` has no robots.txt, and `careers.smartrecruiters.com` redirects to it. But it serves HTML pages, not a feed.
  - Scalable Capital's careers pages link only to SmartRecruiters (`ScalableGmbH`). It has no board on our other 7 systems; Workable's `scalable` is a different US company.
  - Ubisoft's careers search runs on Algolia, a general search service, using keys built into its site's script. That isn't a published job feed. Its Workable account `ubisoft` has 0 jobs.

### 2026-12-16: Crawl logic: compare, then write the differences
- **Decision:** each board goes through read → compare → write. `lib/crawler/diff.ts` compares the full feed with every stored job of that company (open and closed) and returns new, changed, reopened and closed jobs; `lib/crawler/store.ts` writes them; `lib/crawler/crawl.ts` loops over the boards that `lib/crawler/due.ts` picks. `npm run crawl` runs it locally (`--company <slug>` for one board, `--minutes N` for a time budget).
- **Options considered:** rewrite every job on every crawl (simple, but thousands of pointless writes a day); one Postgres function per board that does the whole write in a transaction; compare in TypeScript and write only the differences.
- **Why:** comparing in TypeScript keeps the logic in tested, pure functions that are easy to read and change. A board's writes are several requests, not one transaction. If one fails halfway, the board isn't marked crawled, so it's read again later and the comparison starts from what really got stored: a second run settles it. A Postgres function would make it atomic, at the cost of SQL that's harder to test and explain.
- **Details:**
  - A job is compared column by column. Its description is compared by MD5, which is what Postgres stores in `description_hash`, so the crawler never downloads description text from the database.
  - Timestamps are compared as moments (`+00:00` from Postgres equals `Z` from a reader); countries are sorted before comparing.
  - A job ID that appears twice in one feed: the first copy is kept, the rest skipped and counted. Throwing would block the whole board every day.
  - NUL characters are removed from text, since Postgres refuses them and one would fail a whole board's insert. A job whose title is empty after that is skipped.
  - Due boards: verified, on a system with a reader, not read in 20 h, and not tried in the last 2 h (a failing board is retried about every 2 hours, not every run). Never-read boards first, then the oldest.
  - Stored jobs are read in pages until an empty page, because Supabase returns at most 1,000 rows per request: a silently short read would make stored jobs look new.
  - For systems whose list has no descriptions, the crawler fetches one for each job that should have one and doesn't. A failed fetch leaves it empty and is retried on the board's next crawl. No active system needs this since SmartRecruiters went out.
  - Every run is logged in `crawl_runs`. An execution ID that's already logged does nothing, because the scheduler can deliver a run twice.
  - Overlapping runs: a board is marked "attempted" before it's read, so a run that starts later skips it. That isn't a lock: two runs starting at the same moment can read the same boards. The harm is small (the second run's inserts hit the unique `(company_id, external_id)` rule, so that board fails for one run), and runs 30 minutes apart of about 4 minutes each shouldn't overlap.
  - Description fetches (systems whose list has none) stop when the run's time budget is up, or after 5 failures in a row, so a system that's down or limiting us isn't asked again for every job. Jobs left without one are retried on the board's next crawl.
  - `npm run crawl -- --all` reads every board, due or not, after a reader or placing change. The scheduled function never uses it.
- **Placing, after the first full load (added 16 Dec 2026):** the [Check] found 563 jobs kept a description without a country. Two changes:
  - A country name that places nothing (Ashby's "European Union") leaves the decision to the text (see what-broke.md).
  - More places count as clearly elsewhere: US states and Canadian provinces by name ("Seattle, Washington"), another country's code ending a part ("Dublin, IE"), and a short list of big tech cities outside our countries ("San Francisco", "Tokyo", "Dublin"). State names are used only for this, not to ignore a part when matching our countries, so "London, New York" still counts as the UK. "Maine" is left out because of France's Maine-et-Loire.
  - Still unplaced on purpose: small towns without a country (thermondo's Personio offices, "Braunschweig") and vague texts ("Europe", "Remote"). They keep their descriptions; a city list for our countries could place them later.

### 2026-12-16: Scheduled crawl: timetable, time limits, and the `@vercel/schedules` package
- **Decision:** `app/api/crawl/route.ts` runs on the Vercel Schedules schedule `crawl`, declared in `vercel.json`: `*/30 * * * *` in UTC, aimed at the private function `api/crawl`. The function may run for 300 s (`maxDuration`, Hobby's maximum) and stops starting new boards after 4 minutes. Each run crawls only the due boards (see "Crawl logic").
- **Options considered:** one run a day at a fixed hour; a run every 30 minutes that takes whatever is due.
- **Why:**
  - At 1 request a second, one run can read about 200 boards in 4 minutes. The first full load read 142 boards in 163 s, so today one run is enough; 300–500 boards won't fit in one. With runs every 30 minutes, the batch spreads over 2–3 runs on its own, and a run cut short leaves its boards due for the next one.
  - A board that fails is retried about 2 hours later, not the next day.
  - Cost: about 48 rows a day in `crawl_runs`, most of them runs with nothing due. About 17,000 rows a year, which is small.
- **When it runs:** `vercel.json` sets a jitter of 15 minutes: each run starts after a random delay of 0–15 minutes, which spreads the scheduler's load. Hobby allows 15 or no jitter. So runs land at :00–:15 and :30–:45. Each board is read about every 20–21 hours, so the batch moves about 3.5 hours earlier each day. Nothing depends on the hour.
- **The 60 s between the 4-minute budget and the 300 s limit** are for the board in progress and the final write. If Vercel stops the function anyway, the boards already finished stay saved, the board in progress is retried after 2 hours, and the run's `crawl_runs` row keeps `finished_at` empty.
- **Failures:** a crash throws out of the handler, so Vercel's schedule history shows the run as failed. One failing board doesn't fail the run: it shows in `crawl_runs.boards_failed` and `crawl_state.error`. Nothing sends an alert on Hobby, so `/back-to-work` checks the crawl's health at the start of each session (boards not read for over 26 hours is the check that catches every kind of failure). Email alerts can come with step 7.
- **`@vercel/schedules` 0.0.4:**
  - It's Vercel's own package for scheduled functions, in beta. Its README says a deploy with `schedules` fails unless Schedules is enabled for the team. **[Check]** on the first deploy. **Checked 16 Dec: enabled.** The deploy went through, and `vercel schedules inspect crawl` (CLI 69.4; 59.10 has no `schedules` command) shows the schedule active in Production.
  - **[Check]** on the first deploy that Hobby accepts a run every 30 minutes. Vercel's Schedules guidance allows Hobby schedules as often as every 15 minutes, but the older Cron Jobs allowed Hobby only one run a day. If it's refused: run hourly, or daily (today's 143 boards fit in one run), and come back to it before the list passes about 200 boards. **Checked 16 Dec: accepted.** The schedule is stored as written (`*/30 * * * *`, UTC, jitter 15). On Hobby, the jitter is always 15 minutes and the most frequent schedule allowed is every 15 minutes. The first run fired at 22:30:08 UTC.
  - Its package.json has no license field. Being a dependency is fine (we don't copy or change its code), but worth knowing.
  - It adds 19 packages through `@vercel/oidc`, which the package uses to call Vercel's Schedules API.
  - `npm audit` reports 3 high warnings: `@vercel/cli-config` (under `@vercel/oidc`) pins `zod` 4.1.11, which can use up memory checking oversized input (GHSA-mrhx-c7xc-m3w5). Accepted, because our function never runs that code. zod is loaded when the route imports the package, but it only checks data inside the functions that read the Vercel CLI's own config files on disk. Those run only on the way to an OIDC token (`getVercelOidcToken`), which only the Schedules API client asks for (`SchedulesClient.getToken`); our route never uses that client. `handleSchedule` reads request headers and nothing else. Checked in the installed code (`@vercel/schedules` 0.0.4), not by running it. Options considered: an npm `overrides` entry forcing a newer zod onto a package that pins its version (could break it, in code we can't test locally); dropping the package and parsing the scheduler's headers ourselves (copying a beta protocol that may change). Revisit when `@vercel/schedules` moves to a fixed `@vercel/oidc`. **Replaced 17 Dec:** an override now lifts that zod to 4.6.7 (entry "zod override under `@vercel/cli-config`").

### 2026-12-17: AI extraction on Gemini's free tier, provider and model in one config file
- **Decision:** step 4 reads listings with Google's Gemini API on the free tier, model `gemini-3.5-flash-lite`, through Google's official SDK (`@google/genai`). Provider, model, thinking level, rate limits and prices live in `lib/extract/config.ts`. The extraction code calls the model through one small interface (`lib/extract/llm.ts`); only `lib/extract/llm-gemini.ts` knows about Gemini. Step 5 can compare other models (`gemini-3.8-flash`, a paid model) by adding one file and changing the config. Every stored answer records provider, model and prompt version.
- **Options considered:** Claude Opus 5.5 (estimated ~$8 for the first ~290 jobs, then ~$4–12 a month); Claude Sonnet 5.5 (~$4 first pass) or Haiku 5.5 (~$0.20 first pass); Gemini 3.8 Flash free tier; Gemini 3.5 Flash-Lite free tier; Groq's free tier.
- **Why:** this project has no budget for API costs. Google doesn't publish free-tier limits in its docs: they're shown only in AI Studio, apply per Google Cloud project, and the daily count resets at midnight Pacific time (09:00 CET). Third-party sites (unconfirmed) give 3.8 Flash about 5 requests a minute and 20 a day: the first pass would take ~15 days, and one 250-listing eval run in step 5 ~13 days. They give 3.5 Flash-Lite about 500 a day, enough for the first pass in one day and for eval runs. 3.8 Flash stays a step 5 comparison.
- **[Check]** on the first real run (`--limit 5`): confirm the real limits from the API's answers or its 429 errors, and put them in `config.ts`. If Flash-Lite's real daily limit is under ~100, stop and compare Groq's free tier and a paid model, with numbers.
  **Checked 17 Dec, per minute: 15.** Successful answers carry no limit headers, so a throwaway probe sent tiny requests until a 429 came. It came on the 18th or 19th request within 26 s: quota `GenerateRequestsPerMinutePerProjectPerModel-FreeTier`, value 15, retry in 50 s. The `-FreeTier` in the name also confirms the project is on the free tier. **Per day: 500**, confirmed the same day by the 429 that ended the day's quota (quota `GenerateRequestsPerDayPerProjectPerModel-FreeTier`, retry in about 16 h, so the reset is 09:00 CET). The run stopped cleanly on it, as designed. Well above the ~100 line, so no need to compare Groq or a paid model. Gemini also answered 503 "high demand" twice in about 30 requests; the retry after 5 s worked both times.
- **Keeping it at $0:** the API key was made in AI Studio in a Google Cloud project with no billing account. Google's terms say a project with active Cloud Billing makes the API "Paid Services".
- **Cost still logged** (CLAUDE.md rule): `cost_usd` is 0 on the free tier, and `list_cost_usd` records what the paid tier would have charged for the same tokens, from the prices in `config.ts`. Flash-Lite on 17 Dec 2026: $0.30 per 1M input tokens, $2.50 per 1M output tokens, with thinking tokens billed as output.
- **`generateContent`, not the Interactions API:** Google's newer docs show a new "Interactions API". `generateContent` is still fully supported, stores nothing on Google's side for later, and has the most examples, so it's easier to read and explain.

### 2026-12-17: Gemini's free tier gets only public job listings, never user data
- **Decision:** only public job listings go to the free tier. User data (CVs and profiles in step 8, anything a user types) never does. Email addresses and phone numbers are removed from a listing before it's sent (`lib/extract/redact.ts`).
- **Options considered:** free tier for everything; a paid tier for everything; the free tier only for public listings.
- **Why:** on the free tier, Google's pricing page says content is "used to improve our products". The Gemini API terms (effective 23 Mar 2026) add that "human reviewers may read, annotate, and process your API input and output". Job listings are already public, so that costs us nothing. A CV is personal data.
- **What else the terms say:**
  - "If you're in the European Economic Area, Switzerland, or the United Kingdom, the terms under 'How Google uses Your Data' in 'Paid Services' apply to all Services, including Google AI Studio and unpaid quota in the Gemini API". So Google says it doesn't use our inputs to improve its products. We don't rely on that: terms change, and the rule above costs nothing to keep.
  - "You may use only Paid Services when making API Clients available to users in the European Economic Area, Switzerland, or the United Kingdom." Step 8's match agent lets users trigger the model, so it needs a paid tier whatever the provider. Step 4 is a background job that we run; users only see the stored results. Our reading is that this is allowed. **[Check]** before going public (step 6): read the terms again.
  - "Do not submit sensitive, confidential, or personal information to the Unpaid Services." Some listings name a recruiter and give an email address or phone number, so those are removed first. Names stay in: the company published them, and finding names reliably would take the AI itself. Known gap.

### 2026-12-17: Which jobs the AI reads: a keyword screen first
- **Decision:** the extraction reads open jobs in our 5 countries that pass a keyword screen (`lib/extract/candidates.ts`; word lists in `lib/early-career.ts`). The rules, in order:
  1. an early-career word in the title (intern, Werkstudent, stagiaire, prácticas, junior, Jr., Associate Product Manager…): read;
  2. the board itself tags the job entry level, internship or student (`jobs.seniority`): read;
  3. a senior word in the title (senior, lead, head, manager, director, Leiter, responsable…): skip;
  4. an early-career phrase in the description (internship, new grad, recent graduate, Berufseinsteiger, jeune diplômé, recién graduado, stagiair, 0–2 years…): read;
  5. none of these: skip.
  A job already read is read again only when its description or the prompt version changes.
- **Options considered:** read all 10,170 jobs; all 4,067 open jobs in our countries; title words only; this screen.
- **Why:** on 17 Dec, 4,067 open jobs in our countries, of which 293 pass (240 by title, 20 by the board's tag, 33 by description; 15 have no description yet). 2,248 are skipped for a senior title and 1,526 for having no early-career words. To read by country: DE 153, FR 66, ES 34, GB 32, NL 20. At ~500 requests a day the screened jobs fit in one day; all 4,067 would take over a week.
  - Rule 2 adds roles the board tags as entry level whose titles don't say so (Sales and Business Development Representatives, Founders Associate).
  - Rule 3 exists because senior descriptions mention the interns or working students the person will manage. In the 17 Dec data, all 66 jobs with a senior title and an early-career phrase in the description were senior roles.
  - Rule 4's phrases are narrower than the title words. "Graduate" alone matched "graduated in computer science", Spanish "prácticas" matched "buenas prácticas" (best practices), and Dutch "starter" matched "self-starter", so each needs a longer phrase. About half of rule 4's 33 passes are real early-career roles (ten "Orbit Program" associate roles, a Formula Student programme, a Founder Associate, an apprentice). The rest are noise that the AI will label "other", e.g. a company doctor whose listing says "jeune diplômé".
- **What "done" means for step 4:** every job that passes the screen has each field filled or marked "not stated".
- **Risk:** a plain "Software Engineer" open to juniors is skipped. **[Check]** in step 5: hand-label a random sample of skipped jobs to measure what the screen misses, and widen it if needed.
- **Not stored:** the screen is worked out again on every run, because the word lists may change. It downloads only the descriptions rules 1–3 can't decide (about 1,600 jobs, ~10 MB; the dry run takes ~6 s). Fine for a daily run; revisit if runs become more frequent.

### 2026-12-17: Extraction results in their own tables
- **Decision:** two new tables. `job_extractions` has one row per job, prompt version and model (key: `job_id, prompt_version, provider, model`): the fields, which description it read (its hash), tokens and cost, or the error if reading it failed. `extraction_runs` has one row per run: jobs done and failed, API requests, tokens, cost, and why it stopped early. Both are internal for now: RLS on, no policy and no grant, like `crawl_state`.
- **Options considered:** new columns on `jobs`; one JSON column holding all fields; typed columns in a new table.
- **Why:**
  - The crawler owns `jobs`; the extraction writes its own table.
  - One row per prompt version and model keeps the old answers when either changes, so step 5 can compare them, and switching the model in `config.ts` reads the jobs again. The first migration keyed rows by prompt version only; the code review caught it before any row was written, and a second migration (`20261217134606`) added provider and model to the key.
  - Typed columns with CHECK lists make the database refuse a value outside the list (like `level = 'senior'`), and step 6's filters (graduation year, language, visa) query plain columns.
- **How to read a row:** "not stated" is null, an empty list, or `'not_stated'`. A job with no row hasn't been read. A row with `error` set is a failed read; it stays, so a job that keeps failing doesn't use up the daily limit on every run.
- **Which failures get a row:** only ones about the job itself, such as a reply that fails the schema twice. Rate limits (429), timeouts and server errors are about the provider, not the job: they get no row, so the job is tried again on the next run. Saving them would skip the job until its description changed.
- **Daily limit:** `extraction_runs.requests` counts every call to the model, retries included. Before each call, a run adds these up since the provider's daily reset.
- Step 6 will let the public key read the field columns, not the token and cost columns.

### 2026-12-17: Prompt versions are frozen folders
- **Decision:** each prompt version is a folder, `lib/extract/prompts/v1/`, holding the instructions (`prompt.md`) and the output schema (`schema.ts`, written with zod). Once a version has been used, it's never edited: a change becomes a new folder (`v2/`). `config.ts` names the current version.
- **Options considered:** one prompt file edited in place (history only in git); prompts stored in the database; frozen folders.
- **Why:**
  - Every stored answer must be traceable to the exact instructions that produced it.
  - Step 5 must be able to run any version again on the labelled listings and compare. A test will fail if a frozen version's files change.
  - The Python eval scripts will only read a results file written by `npm run extract`, so there's one extractor and no copy of the prompt in Python.

## 2026-12-17: Prompt v2: student_agreement means an internship agreement, and work_mode comes from the job itself

- **Why:** the first real run (5 jobs, prompt v1) got two fields wrong. A Stripe internship that asks for "pursuit of a Bachelor's or Master's degree … or equivalent work experience" came out `student_agreement: required`, because v1 counted "must be enrolled" as required. Two Stripe jobs came out `work_mode: hybrid` from "collaborate effectively in a distributed and hybrid team", which describes the team, not the job.
- **Change (v2):** `required` only when the listing asks for an internship agreement with the university: convenio de prácticas, convention de stage, Pflichtpraktikum, or the Dutch stageovereenkomst (added so the Netherlands is covered the same way). Being a student, "currently enrolled" or a Werkstudent role alone is `not_stated`. `work_mode` only from the job's own arrangement: a stated set-up, a company policy the listing applies to the role, or a tag such as #LI-Hybrid.
- **Options:** keep v1 and measure the errors in step 5's evals; or fix now as v2. v1 is frozen, so a fix had to be a new version. Fixed now, since only 5 jobs had been read; v2 reads all 293 again and the 5 v1 rows stay as history.
- **Cost of the change:** "must be enrolled" is no longer captured by any field (v1 put it in `required`). If the site's "can I apply?" filter needs it, it becomes its own field in a later version.

## 2026-12-17: Only the event trigger may run rls_auto_enable()

- **What it is:** `public.rls_auto_enable()`, run by the `ensure_rls` event trigger, switches Row Level Security on for every table created in `public`. It was already in the project, owned by `postgres`, not made by our migrations (most likely Supabase's "automatically enable RLS" option at setup). It's a useful safety net, so it stays.
- **The warning:** Supabase's security advisor flagged it twice (lints 0028 and 0029): it's `SECURITY DEFINER`, so it runs with its owner's rights, and it sits in `public`, which the REST API exposes, so anyone with the public key could call `/rest/v1/rpc/rls_auto_enable`. Harmless in practice: it takes no input, can only turn RLS on, and called by hand it finds no new table. Called as `anon` in a rolled-back transaction, it did nothing.
- **Options:** leave it and accept the two warnings; or revoke `EXECUTE` from `public`, `anon` and `authenticated`. Chosen: revoke. One line, and the advisor then shows only the intended "RLS on, no policies" notes before going public.
- **Checked:** a throwaway table created in a rolled-back transaction got RLS on both before and after the change, so the event trigger doesn't need those rights. After it, `anon` and `authenticated` can't execute the function, and the advisor shows no warnings.

### 2026-12-17: Personio jobs without a feed description: the crawler reads the posting page
- **Problem:** all 99 open jobs in our countries without a description were on Personio boards. Some companies leave the XML feed's `<jobDescriptions>` empty (Personio's own board 65 of 65 jobs, LiveEO 16 of 17, and 7 smaller boards), though each posting's page shows the text. 15 of them passed the keyword screen, and 12 had been read by the AI from the title alone (work mode, stack and languages all "not stated").
- **Decision:** the Personio reader gets `fetchDescription`, the crawler's existing hook for jobs a list leaves undescribed (built for SmartRecruiters). For a job whose feed entry has no description, the crawler opens `https://<board>.jobs.personio.de/job/<id>` once and stores the text in `jobs.description`, the same column as feed text. `readPersonioPage` keeps the job's titled sections (`.jb-description-item`) and the company's "About us" block, in the feed's layout (section title, then text); the menu, header, apply form and scripts are left out. The HTML is read with `node-html-parser` (new dependency, MIT): the sections are nested `<div>`s, and a regular expression can't reliably find where a nested block ends.
- **Options considered:** (A) the crawler opens the page; (B) a tool the AI model calls during extraction (Gemini function calling) to open the posting.
- **Why A:**
  - For these jobs the model would call the tool every time: a second request per job, and no real decision for the model to make.
  - Text stored in `jobs.description` changes the description's hash, so the extraction reads the 12 jobs again with no change to the extraction code, prompt or database. The keyword screen's description rule also sees these jobs now.
  - Stored text is what step 5's evals need to score the same input again.
- **Only when the feed has none:** `needsDescription` (diff.ts) used to pick every new job, which was right for SmartRecruiters, whose list never has descriptions. It now picks only jobs the feed gave no description for. Otherwise every new Personio job the feed does describe would cost a page request, and its stored text would flip between the page's and the feed's version, making the extraction read it twice.
- **"About us" kept:** it's the same on every posting of a company, but it can hold the company's work policy (Personio's says "This role is office-based, with 2-3 days per week"), which prompt v2's work_mode rule accepts. On 5 pages it was 270–1,700 characters and matched none of the screen's description phrases. **[Check]** after the first crawl that no company's "About us" makes all its jobs pass the screen.
- **robots.txt:** checked on all 22 Personio boards in `companies` (`<board>.jobs.personio.de/robots.txt`, 17 Dec 2026): every one says `User-agent: *` `Allow: /`. Pages are fetched through the crawler's polite fetcher (our user agent, 1 s between requests, 20 s limit) and are 90–130 KB each. The address is always built from the board ID, never taken from the feed's `applyUrl`, which can point to a company's own site.
- **Cost:** one page request per job, once: about 100 for the first fill, then a few a day for new jobs. A page without job sections leaves the description empty, and the board's next daily crawl tries again, as after a failed fetch.
- **Side effect:** Personio is now a "list can leave descriptions out" system, where an empty feed description means "unknown, keep what's stored". So if a company empties a feed entry that used to have text, the old text stays and can go stale. Before, it was wiped.
- **Risk:** Personio changes its page markup. `readPersonioPage` then returns null for every page: nothing breaks and the jobs stay without a description, but each of them is requested again on every daily crawl (about 100 requests a day), because a null answer isn't a failure and doesn't trip the stop after 5 failures in a row. The same goes for a posting that really has no text. The sign to watch is the count of open Personio jobs in our countries without a description (99 before the first fill on 17 Dec, 1 after).

### 2026-12-17: Step 4's "uses tools to open the posting" moves to step 8
- **Decision:** the step 4 extraction gets no model tool. Opening the posting is a crawler step for jobs whose feed has no text (entry above). Tool use, where the model itself chooses what to call, is built in step 8: the match agent searches the database with tools.
- **Options considered:** a Gemini function-calling tool `open_posting` in step 4 (no arguments, so the model can only open the job's own page; at most one open per job; offered only when the description is empty or was cut); or no tool in step 4.
- **Why:**
  - Checked on 17 Dec: every job with missing text was a Personio job with an empty feed entry, and for those the model would always open the page. For jobs with feed text, the page holds the same text: the job-board APIs we read return the posting's own body.
  - Fields come out "not stated" because listings don't state them, not because we lack text. A tool would add a request per job and decide nothing.
  - In step 8 the agent genuinely chooses: which searches to run, with which filters, and when it has enough to rank. That's the tool use worth showing.
- **Effect on the plan:** step 4's "Done when" is unchanged. Step 4's CV line must not claim tool use. Revisit only if step 5's evals find fields that are on posting pages but missing from feed text.

### 2026-12-17: zod override under `@vercel/cli-config`
- **Decision:** `package.json` gets an npm `overrides` entry, `"@vercel/cli-config": { "zod": "^4.6.7" }`. It makes that package use the same zod as ours (4.6.7) instead of the 4.1.11 it pins, which has the memory-exhaustion advisory GHSA-mrhx-c7xc-m3w5. `npm audit` now reports 0. This replaces the 16 Dec choice to accept the warning (entry "Scheduled crawl: timetable, time limits, and the `@vercel/schedules` package").
- **Options considered:** `npm audit fix` (its dry run ends with the same 3 warnings, so it can't fix them); the override; accepting the warning, as on 16 Dec; dropping `@vercel/schedules`.
- **Why `npm audit fix` can't fix it:** a chain of exact pins. `@vercel/schedules` (ours 0.0.4, latest 0.1.0) needs `@vercel/oidc` ^3. Every 3.x pins `@vercel/cli-config` 0.3.1, which pins zod 4.1.11. Only `@vercel/oidc` 4.0.6 and later is fixed, and `@vercel/schedules` doesn't accept version 4.
- **Why the override now:** the 16 Dec reason against it was that it could break `cli-config` in code we couldn't test. Tested on 17 Dec under Node 24, in a temporary folder: `cli-config` with zod 4.6.7 reads an empty config folder (null), writes and reads back an auth file, parses the default global config, still rejects a bad auth config with a `ZodError`, and answers `getLikelyEffectiveCredStorage`. Those are the functions `@vercel/oidc` calls. zod 4.1 to 4.6 is the same major version. The real risk was always small (that code reads only the Vercel CLI's own config files), but a clean `npm audit` matters in a public repo, where GitHub also shows the alerts.
- **Remove the override** when `@vercel/schedules` moves to `@vercel/oidc` 4.0.6 or later: delete the `overrides` block, `npm install`, and check `npm ls zod` shows no copy below 4.6.6.

### 2026-12-17: Scheduled extraction: every 3 hours on Pacific time, with a hard stop at 270 s
- **Decision:** `app/api/extract/route.ts` runs on the Vercel Schedules schedule `extract`: `30 */3 * * *` in `America/Los_Angeles`, jitter 15, aimed at the private function `api/extract` (`schedule/v1beta` trigger, no public URL, as the crawl). Each run reads the screened jobs not yet read, for at most 4 minutes, and never runs a wait or request past 270 s. `GEMINI_API_KEY` on Vercel is its own key in the same Google project as the laptop's, Production only, Sensitive.
- **Options considered:** once a day just after the quota reset; every 3 hours; every hour; reading at the end of each crawl run, in the crawl function.
- **Why every 3 hours:** the crawl reads each board about 20 hours after its last read, so the batch moves about 4 hours earlier each day and new jobs arrive at any hour. With a run every 3 hours, a new job waits about 3¼ hours at most. A run with nothing to read costs one row in `extraction_runs` and the screen's database reads, and no Gemini request. Hourly would add 16 rows a day for little gain. A separate function keeps the crawl's and the extraction's time limits apart.
- **Why Pacific time:** Gemini's free tier resets its daily limit at midnight Pacific (09:00 CET in winter; `DAILY_RESET_TIME_ZONE` in `config.ts`). On the same clock, the first run of each day is 30 minutes after the reset, including in the weeks when the US and Europe change their clocks on different dates. In CET, winter: 09:30, 12:30, 15:30, 18:30, 21:30, 00:30, 03:30, 06:30, each up to 15 minutes late.
- **Time limits:** Vercel stops a Hobby function at 300 s, but one job could take longer: a request may wait 90 s for an answer, and retries add 5 s and 20 s (server error) or up to 60 s (per-minute 429).
  - The run stops starting new jobs after 4 minutes (`budgetMs`, as the crawl).
  - From 270 s (`hardLimitMs`), the limiter starts no wait or request that couldn't end in time (`OutOfTime`), and each request's timeout is the time left, at most 90 s. It needs at least 10 s for a request (`MIN_REQUEST_MS`), since a cut-off request still counts towards the daily limit.
  - The job in progress is postponed, with no row, so the next run reads it. The run ends with `stop_reason = time_limit`.
  - The last 30 s are for the final write to `extraction_runs`.
- **How many jobs a run reads:** one request every 4 s, so at most about 60 requests in 4 minutes: up to 60 jobs on a clean run, fewer on a bad afternoon (on 17 Dec about 1 request in 3 got a 503). 8 runs × about 60 requests stay under the 500 a day, and the limiter still stops at 500. That's about 400 jobs a day against 20–40 new ones.
- **Never twice, never on top of each other:** `extraction_runs.execution_id` is unique, so a run the scheduler delivers twice does nothing the second time (as `crawl_runs`). `extraction_runs.updated_at` is written after every job, and a run that hasn't finished and wrote in the last 6 minutes counts as still going: a new run, scheduled or by hand, doesn't start. Two runs at once would read the same jobs and share the 15-a-minute limit. A crashed or stopped run (Ctrl-C) blocks for 6 minutes at most. The guard is a check, then an insert, not one atomic step: two runs starting within the same few seconds could both pass. With one schedule every 3 hours, and repeat deliveries caught by `execution_id`, that would take a manual run started in the very seconds a scheduled one starts. The cost would be wasted requests and per-minute 429s, never wrong rows (each job has one row per prompt and model).
- **Prompt files on Vercel:** `lib/extract/prompts/index.ts` reads `frozen.json`, `prompt.md` and `schema.ts` from disk while it runs. **[Check]** that they're in the function's files. **Checked 17 Dec, locally:** after `npm run build`, `.next/server/app/api/extract/route.js.nft.json` lists `frozen.json` and both versions' `prompt.md` and `schema.ts`. Two clean builds without `outputFileTracingIncludes` listed them too: Next's file tracing follows the `path.join(process.cwd(), ...)` reads. The include stays in `next.config.ts` anyway: it adds no files, and if a refactor builds the path in a way the tracer can't read, the miss would only show on Vercel. Still to check in production: `vercel schedules invoke extract` after the deploy. The prompt is loaded before the run's row is written, so a new `extraction_runs` row proves the files are there.
- **Failures:** a crash (database down, missing key or prompt file) throws out of the handler, so Vercel's schedule history shows the run as failed, and it never gets a row. Nothing alerts on Hobby, so `/back-to-work` checks the last scheduled run's age, failed runs and failed jobs, plus the screen's "to read" count.

### 2026-12-17: Batch 3a (Spain): sources, the feed-name fallback, and unknown rows for intern employers
- **Decision:** Batch 3a adds 15 companies (5 on boards we can read, 10 as `ats = unknown`) and moves Cabify from `unknown` to Greenhouse. The sources are the build plan's: the internship research doc (`source = research-doc`), the EarlyCareers list (`earlycareers`) and VC job boards. levels.fyi is skipped for now.
- **What each source gave:**
  - **VC job boards, almost nothing new.** TheVentureCity has 27 companies with jobs, mostly in Latin America and the US. Its one useful link was Cabify's Greenhouse board. BACKED's only Spanish company is Amenitiz, which we already have. Seaya's board is offline: every page, `/jobs` included, redirects to `/not-found`. No boards were found for Kfund, Samaipata or Kibo.
  - **Research doc:** 11 companies we didn't have. Bitpanda, Airbnb, GitLab, Okta and Pleo are on Greenhouse or Ashby. Salesforce, Nvidia, Oracle, IBM, Cisco and HP go in as `unknown`.
  - **EarlyCareers list:** its links point to LinkedIn, so we take only the company names and never open the links. AstraZeneca, Johnson & Johnson, Mango and Siemens are added as `unknown`: each posted a tech internship in Spain, and none is on a system we read. Three were dropped. TapTap Digital has no board on our systems and no sign of an intern programme. Outrigo and Star Robotics posted only senior PhD roles.
  - **levels.fyi:** its robots.txt allows bots, but the leaderboard pages load their data in the browser, and the `.md` company pages answer our bot with 403.
- **How a board is found, in order:**
  1. The company's careers page, after its robots.txt: a link to a known job-board host gives the system and board ID (`private/batch3-scripts/detect_ats.py`). If the page has no such link, one job page from it is read.
  2. If the careers page is built in the browser or refuses bots: the company's name is tried as a board ID on each readable system's public feed (`probe_feeds.py`). It counts only if the feed reports exactly our company name, and `check-boards` then checks that again. Bitpanda (Greenhouse `bitpanda`, named "Bitpanda") and GitLab came this way, and their notes say so.
- **Options considered:** careers-page evidence only, which would have missed Bitpanda; trying names on every system and accepting any feed with jobs; trying names but accepting only a feed that reports our exact name.
- **Why:** batch 2 chose live job links over guessed IDs because a guess can land on someone else's board. A feed that reports the company's exact name answers that worry for Greenhouse, Workable, Recruitee and Teamtailor. Lever and Ashby report no name, so for them a name guess still isn't enough without a job link (none was needed in 3a).
- **Unknown rows, decided by Juan:** a known intern or graduate employer on a system we can't read goes in as `ats = unknown`, with the real system in notes when the careers page shows it (Workday, Eightfold, Phenom, Avature, Oracle Recruiting Cloud). These rows bring no jobs today. They show what a reader for each system would unlock. Their countries are guesses (ES from the research doc or the EarlyCareers listing).
- **Two boards that weren't what they looked like:**
  - GitLab's careers page links to `gitlabcrm`, a Greenhouse board named "GitLab Prospects" with 22 talent-pool posts. The main board is `gitlab` (237 jobs, named "GitLab").
  - Cabify's Greenhouse board lists only Latin American jobs (Bogotá, Santiago, Lima), so it's verified but keeps ES as a guess. Its Spanish jobs are posted somewhere we haven't found.
- **Result:** the 6 new readable boards have 828 open jobs, 130 in our countries (ES 42). By title, only 6 of those 130 are early-career: 5 Airbnb internships in France and 1 Bitpanda job in Spain. So Spain's gap won't close from these sources. The big Spanish employers on our list (Glovo, Factorial, Cabify's Spanish jobs, Revolut) run their own careers sites or use systems we can't read. Tucuvi's jobs are on Factorial's built-in job system, which may be common among Spanish startups. **[Check]** whether it has a public feed.
- **Board refresh before the batch:** `check-boards` re-read the 143 existing boards first, in a separate commit, so the batch's diff shows only the new and changed rows. Four companies' countries changed to match their live feeds: GoCardless +FR, N26 −FR, Mollie −DE, Plancraft now DE only.

### 2026-12-17: No reader for a new job system yet; Workday is first if one is built
- **Decision:** build no reader for Amazon, Google, Microsoft (Eightfold) or Workday now. Two companies thought to be on unreadable systems were on ones we read, so they were added instead: Mistral AI (Ashby `mistral.ai`, 291 jobs, 4 Paris AI internships) and bunq (Recruitee `bunq`, 20 jobs). If a reader is built later, Workday comes first. **Re-check Workday in Aug–Sep 2027, when internships are posted.**
- **Options considered:** a reader for each of the four systems; none for now plus the two boards on systems we read.
- **What each system allows** (read 17 Dec 2026; counts are early-career jobs in our 5 countries that day):

  | System | Data access | robots.txt | Terms | Early-career jobs |
  |---|---|---|---|---|
  | Amazon (amazon.jobs) | Undocumented JSON search (`search.json`) | Allows it (only `/internal` blocked) | **Forbidden.** The site's legal link leads to Amazon's A to Z Conditions of Use, whose licence excludes "any collection or use of any job postings, descriptions, or benefits-related information" and "any use of data mining, robots, or similar data gathering and extraction tools" | 326 by title; 51 in our role families (GB 18, ES 12, DE 11, FR 7, NL 3), mostly 2027 internships |
  | Google Careers | No API: results are HTML with the data embedded | First page allowed, later pages (`?page=`) disallowed | Automated access is limited only where robots.txt says no | About 10 (intern and early levels) |
  | Microsoft (Eightfold) | JSON search (`/api/pcsx/search`) | Explicitly allowed (`Allow: /api/pcsx`) | Microsoft's site terms: "personal and non-commercial use"; nothing on robots | UK 58 jobs (0 intern, 4 entry); FR 5 entry (data-centre and warehouse); NL 1 entry |
  | Workday | JSON search per career site (`/wday/cxs/<tenant>/<site>/jobs`) and a sitemap per site | Set per company: Salesforce and J&J allow their sites; **ASML disallows its main site** | Workday's site terms ban "data mining, robots" on its Sites, but career sites don't link to those terms | Salesforce: 172 jobs here, 0 early-career (its two early-career sites: 0 here). J&J, Visa and Nvidia: no count |

- **Rate limits:** Microsoft's API answered 429 to about half our requests, even at one every 30 s. Workday's `wd5` hosts (J&J, Visa, Nvidia) answered 429 even to robots.txt; `wd12` (Salesforce) answered normally at one a second.
- **Ranking, early-career jobs gained per hour of work** (hours are **[Estimate]**s and include tests and `check-boards` support; "peak" is when big tech posts internships, about Aug–Nov **[Estimate]**):
  1. Mistral and bunq boards on readers we have: 4 jobs in 15 min, about 16 an hour. Done.
  2. Workday reader: 0 now, 20–40 at peak **[Estimate]**, 6–8 h. About 3–6 an hour at peak.
  3. Eightfold reader (Microsoft, Nvidia, HP, AstraZeneca): about 0 now, 10–25 at peak **[Estimate]**, 5 h. About 2–5 an hour at peak, with harsh rate limits.
  4. Google: about 10 now, 5 h, about 2 an hour, and reading HTML breaks the "public feeds and APIs only" rule.
  - Amazon would be about 17 an hour (51 jobs, 3 h), but its terms forbid it. The only way in would be written permission from Amazon.
- **Why:** Amazon has the only real volume, and its terms forbid collecting postings. Google has no feed. Microsoft and Workday show almost no early-career jobs in our countries in December, and both rate-limit our bot hard. Workday is first for later because it's the most common system among big European employers **[Estimate]**, returns structured JSON, and each company states its own robots rules.
- **Before a Workday reader is built:**
  1. Count early-career jobs on 10–15 more Workday companies in our countries.
  2. Test whether the `wd5` 429s also hit requests from Vercel, which shares its outgoing addresses with many other sites.
  3. Make the reader honour each company's site-level robots rules (ASML disallows `/ASMLEXT1/`) for that site's API path too.
- **The 14 `unknown` rows, identified** (system now in each row's notes):
  - On systems we read: Mistral AI (Ashby) and bunq (Recruitee), now added.
  - Workday: Salesforce, Visa, ASML.
  - Eightfold and Workday: Nvidia.
  - Avature: IBM, and Bloomberg **[Check]** by hand.
  - SmartRecruiters, whose robots.txt blocks our bot: Glovo (under Delivery Hero) and Mango.
  - Own careers sites: Zalando (with its own jobs API) and Picnic.
  - Factorial: no careers page found, and its own job-page hosts (`*.factorialhr.com`) disallow every bot. So no Factorial reader is possible; this answers the batch 3a **[Check]**.
  - Booking.com: iCIMS for internal moves. Its public site didn't answer our bot, so its system is a **[Check]** by hand: open any job's Apply link.
- **Spain:** the gap stays. Glovo and Mango are on SmartRecruiters, Factorial blocks bots, and Amazon's 12 Spanish jobs are off-limits.

### 2026-12-18: Evals: which listings, their text frozen in Supabase, dev and test sets, and the daily request budget
- **Decision:** 174 listings for now, picked by `npm run eval -- sample` (`lib/eval/sample.ts`) from the 318 open jobs in our countries that prompt v2 read on their current text. At most 5 listings per company in a country. Then all of GB (28), ES (25) and NL (21); DE 50: 25 written in German, 25 in English; FR 50: 17 written in French, 32 in English, 1 in German. 65 companies; the most are Doctolib 9, Qonto 8, Celonis 7, Databricks 7 and HelloFresh 7. Grow to 250 in Aug–Sep 2027, when GB, ES and NL have more listings. 10 per country form the dev set (50), the rest the test set (124). The text the model was given is frozen in a new private table, `eval_listings`; labels and scores go in git under `evals/`.
- **Options considered:**
  - Size: 50 per country now (not possible: GB, ES and NL have 21–35 each); 250 with DE and FR making up the rest (the countries would no longer be balanced); about 200 now and 250 later. Chosen: the last.
  - How to pick in DE and FR: random within each language group, or spread over the levels. Random: GB and ES bring enough graduate roles (all of theirs are in), and the levels come from the model being tested, which shouldn't decide its own test.
  - Where the text lives: in git (public repo, but companies wrote it); gitignored on each machine (doesn't sync between the Mac and the PC); a Supabase table. Chosen: Supabase. Only the labels, which are facts about the text, go in git.
- **Why:**
  - **Frozen text:** jobs close and descriptions change. Every eval run must read the same text, or two runs' scores can't be compared. The sample needs no new requests for v2: each listing's stored v2 answer read exactly that text (checked: 174 of 174).
  - **Dev and test:** a prompt tuned while looking at the same listings scores higher without getting better (overfitting). The dev set is for trying changes; the test set is scored only for versions that ship, and its number goes in the README.
  - **Fixed random pick:** each job's place in line is the SHA-256 hash of a seed and its id, so the same pool gives the same sample on any machine. The pool changes as jobs close or change, though, so the frozen `eval_listings` table, not the seed, is the record of the sample.
  - **Failed reads stay in:** job 6014 (an error row in v2, in the dev set) is in the sample on purpose. Production fails on it too, so it counts as a wrong answer rather than being hidden.
  - **At most 5 per company in a country:** without it, Palantir had 12 of GB's 35 listings and Celonis 12 of ES's 32, so one company's listings would have decided those countries' scores. Within a company, listings in the country's own language are kept first, then a fixed random pick: this keeps FR's French listings, though it cost one (Doctolib had 6). In DE it leans the capped companies slightly towards German before the 25/25 pick; accepted, since it only touches companies over the cap. Companies are told apart by id, not name.
  - **Repeats count once:** 9 listings had the same text as another at the same company (one role posted for several regions: Celonis 4, Databricks 2, Mistral AI's GB and FR copies, Doctolib, Caronsale). Counting both would score one answer twice and cost labelling time. The copy in the scarcer country is kept.
  - **Languages:** guessed from common words that belong to one language only. No listing in ES or NL is written in Spanish or Dutch, so those two languages can't be tested yet; the README will say so.
- **Request budget (Gemini free tier: 500 requests a day, 15 a minute, shared with the scheduled extraction):** about 1.3 requests per job on a normal day (72 for 57 on 18 Dec), 1.7 on a day of 503 retries (458 for 272 on 17 Dec). Production needs about 25–55 a day once the backlog is gone. The v2 baseline costs 0 (stored answers). A new prompt or model on dev (50) is 65–85 requests, so several tries a day; on test (124) 160–210, one a day, started after the 09:30 CET run. Eval runs will log in `extraction_runs` (trigger `eval`), so the existing daily count covers both, and stop at 350 requests used that day, leaving 150 for production.

### 2026-12-18: Evals: what gets labelled, the labelling guide, and a terminal labeller
- **Decision:** label 7 fields: level, role family, cities, languages required, stack, and graduation years and visa as quick fields. Rules in `evals/labelling-guide.md` (guide version 1, recorded in every label). Labelling with `python3 evals/label.py`, which shows one listing at a time, colours the words that usually decide a field, and saves to `evals/data/labels.jsonl` (committed) after each listing. It reads `evals/data/listings.jsonl`, which `npm run eval -- export` writes from `eval_listings` (gitignored).
- **Options considered:**
  - Fields: all 13 the extraction fills; only those v2 leaves "not stated" for at most about 80% of jobs (the rule Juan set). The rule drops graduation years (92%), visa (94%) and deadline (99%), three of the brief's label columns. Chosen: the rule, plus graduation years and visa back as quick fields, because they're two of the site's "can I apply?" filters and the costly error is the model inventing a requirement on the many listings that state none. Deadline dropped: v2 found one in 2 of 325 jobs and none of the 174 eval listings, so there's nothing to score.
  - Labeller: a spreadsheet (long descriptions don't fit a cell); a small web page in the app (more code, and it mustn't ship); a terminal script. Chosen: the script, Python standard library only, so it runs on the Mac and the PC with nothing to install.
- **Why:**
  - **Time:** the estimate fell from about 13–14 hours (13 fields, about 200 listings) to about 7–7.5 hours (7 fields, 174 listings, with the colours). Reading is most of what's left. Each label records its seconds, so the real time is known after the dev set.
  - **Blind:** the labeller never shows the model's answers; knowing them would pull the labels towards them.
  - **Same text as the model:** the export uses `listingText`, so the labels are made from exactly what the model read (emails and phone numbers removed).
  - **Where the guide goes beyond prompt v2:** 8 rules, each marked **[beyond v2]** in the guide and listed at its end, so a score that falls on them reads as a gap in v2's rules, not only a model error. Prompt v3 adopts all 8. The main ones:
    - Stack: only named technologies and job software. No office and chat tools (Excel, Google Workspace, Slack, Notion), no social networks used as channels (LinkedIn), no categories ("CRM"). v2 put all of these in.
    - Talent pools and open applications are level `other` (Juan's call): they're not one role.
    - A listing open to several levels gets the most junior one it accepts, and an internship only for graduates is `graduate`: the site's question is "can I apply?".
    - Role-family cases v2 is silent on: solution consultants (`fde_solutions`); value engineers (`growth_gtm` by default, since they build ROI and business cases for sales, and `fde_solutions` only if they build or configure the product for clients, the same test as implementation specialists; Juan's call); customer support (`other`); and roles with two families.
  - **The listing's written language is stored separately:** `listing_language` in each label (and `language_guess` in `eval_listings`), not counted as a required language. Step 6 can show it as a hint ("written in German"), since a listing written in German usually needs German even when it doesn't say so. The "languages required" filter stays strict: only what the listing states.
  - **Counts:** 325 is the number of jobs in our countries with a v2 answer, each counted once (an earlier 339 counted jobs in two countries twice).
  - **For commit 3:** cities are free text, so the scorer normalises them (case, accents, "München" = "Munich") before comparing; stack names likewise (Salesforce = SFDC).
  - **Safety:** listing text has control characters removed before it's printed, so a listing can't send codes to the terminal.

### 2026-12-18: Evals: Claude labels, checked by hand where Claude and v2 disagree
- **Changed 19 Dec:** Juan answered 10 of the 54 review questions by hand; a second blind Claude pass settled the other 44 (next entry).
- **Decision:** the dev set's 50 labels are made by Claude, not by hand. Five fresh Claude Code subagents (Opus 5.5), 10 listings each, got only the labelling guide and their listings' text (`evals/claude-labelling.md` is their exact brief). Each label records `labeller: "claude"`. Juan then checks by hand, with `python3 evals/label.py --review`, every field where Claude's label and prompt v2's stored answer disagree, and the 7 fields of job 6014, where v2 has no answer. Each choice is saved with `labeller: "juan"`. A spot check of 20 fields where the two agree measures what this misses.
- **Options considered:**
  - Hand-label all 174 (about 7 hours; the plan until 18 Dec). Too slow for a first baseline, and it repeats in Aug–Sep 2027 for the 250.
  - Claude labels with no check. Fast, but the score would only say how often Gemini agrees with Claude.
  - Claude labels, checked by hand where the two models disagree. Chosen: Juan's time goes where a label is in doubt.
- **Why, and how it stays honest:**
  - **Blind:** the subagents never saw v2's answers. They ran before `npm run eval -- answers` put any answer on disk, they were fresh agents rather than forks of a session that had seen some, and their brief allowed only the guide and their batch file.
  - **Different models:** Claude (Anthropic) labels, Gemini (Google) is scored, so they don't share one model's habits. They can still make the same mistake.
  - **The review is blind too:** the two answers are shown as options 1 and 2, in a fixed random order per field. Which one was Claude's is shown only after the pick, so Juan doesn't lean towards either.
  - **Stack in the review:** prompt v2 put office tools, social networks and categories (Excel, LinkedIn, "CRM") in the stack, and the guide leaves them out. The review takes those items out of both sides before comparing, so it shows only real doubts (`NOT_STACK` in `evals/compare.py`). The scores keep them: there they count against v2.
  - **Spot check:** 20 fields where Claude and v2 agree, spread over the 7 fields, picked in a fixed random order. Juan labels each one blind, then sees the shared answer. The number of shared mistakes found, out of 20, goes in the README.
- **Limits, for the README:**
  - **Mistakes both models share aren't caught**, except in the 20 spot-checked fields. The README says the labels are Claude-made and checked by hand where the models disagree, and gives the spot-check result.
  - The labels are only as good as the guide. Rules the guide gets wrong, both the labels and the review follow.
  - The scores measure agreement with these labels. They are a fair comparison between prompts and models, and a rougher measure of plain accuracy.

### 2026-12-19: Evals: disagreements settled by a second blind Claude pass
- **Decision:** the dev set's 54 review questions (27 fields where Claude's label and v2's answer disagree, job 6014's 7 fields where v2 failed, and the 20 spot-check fields) are settled like this:
  - **Juan, by hand, 10:** he answered these in `python3 evals/label.py --review` before stopping (job 827 level, job 5750 role family, the spot check on job 1658's level, and job 6014's 7 fields). They keep `labeller: "juan"`, and they are the README's "checked by hand" number.
  - **A second Claude pass, 44:** one fresh subagent (Opus 5.5, not a fork) answered every question as the tool would have asked Juan (`evals/claude-review.md` is its exact brief). It saw only the guide, the listing and, for picks, the two answers as options 1 and 2 in the tool's random order, never whose was whose. Blind questions came first and alone, as phase 1; the two-answer picks came as phase 2. Each answer has a one-line reason quoting the listing and a confidence. Saved with `labeller: "claude-review"`.
  - **A separate Claude chat checked the 10 hardest of those 44** (the low and medium confidence picks on role family, languages, stack and cities, chosen by the main session). Juan relayed its answers. It kept 9 and changed 1: job 5428's languages, from `en, es` to `en`, because "native-level language skills in region" names no language, and Barcelona SDRs often cover other countries. Saved with `labeller: "claude-chat"`.
- **Options considered:**
  - Juan answers all 54 in the terminal (the plan on 18 Dec). He stopped after 10.
  - A second Claude pass with no check.
  - A second blind Claude pass, plus checks of the hardest calls. Chosen.
- **Results:**
  - **Spot check:** the second pass labelled the 20 agreed fields blind and matched all 20, so it found 0 shared mistakes. Juan had labelled 1 of them himself (job 1658's level) and matched too.
  - **Phase 1:** all 27 of the pass's blind answers matched the reference, so none needed a keep-or-take question.
  - **Disagreements:** across the 27 picks, Claude's label won 25 and v2's answer 2 (job 827's level, Juan's pick; job 4375's languages). The second pass picked Claude's label in 23 of the 25 it settled.
  - **Agreement with Juan:** on Juan's 10, the pass's answer matched his final one in 9. On job 827 it said `junior`, where Juan chose `other`. Juan's answer stands.
  - **Job 6014's stack:** Juan typed "Claude, Code" and meant one product. Fixed on his word to `Figma, Cursor, Claude Code`, which is also Claude's label.
- **Limits, for the README:**
  - **The second pass is Claude too.** It can share the first labeller's mistakes, so "0 of 20" in the spot check shows that Claude agrees with itself. It doesn't prove the shared answers right.
  - **Its 23-of-25 lean towards Claude's labels can be read two ways:** the labels may be better (all 11 stack disagreements were real items, with the guide's "doesn't count" items already left out), or the two passes may share the same habits. The 10 hand answers are too few to tell: Juan's two picks went one each way.
  - **Mistakes both models share aren't caught**, except by the spot check, and that check was done by Claude.

### 2026-12-19: Evals: labelling guide v2 (nice-to-haves in the stack; cities from both places)
- **Decision (Juan's call):** two rules added to `evals/labelling-guide.md`, now version 2, both marked **[beyond v2]** for prompt v3:
  - **Stack:** nice-to-haves count as well as requirements ("a plus", "bonus points", "would be great"). Languages stay the other way: a nice-to-have language isn't required.
  - **Cities:** from both the `Location:` line and the text about the job, even when they name different places ("Location: Paris" with "Lieu de travail : Levallois-Perret" → both).
- **Options considered:** decide each case as it comes (the review's two hardest stack and cities calls, Mistral AI's simulation solvers and Doctolib's Levallois-Perret, both turned on these rules), or write the rules down. Written down: consistency across listings, and prompt v3 can say the same.
- **Re-check of the 50 dev labels** (the guide says labels made under an old rule are checked again). It was done by the main Claude session with a keyword scan, not blind: that session had seen v2's answers. The rules are mechanical, though: "is this technology named as a nice-to-have?"
  - **Cities:** no label changed. Every city on a `Location:` line was already in its label, and the texts' workplaces (Levallois-Perret, Boulogne-Billancourt) were already included.
  - **Stack:** 1 label changed. Job 1658 (Cloudflare) gained `Cloudflare`, from "personal projects using Cloudflare products" under Bonus Points. TCP/IP, HTTP and DNS stay out: the listing names them as networking concepts, not as tools the job uses.
  - The other labels already counted nice-to-haves (Braze, HubSpot and Salesforce at job 5722; GitLab CI, CMake and Ansible at job 10322). The two listings tied to the hard calls, Atolls UK (Google Analytics, Search Console) and KoRo (Boulogne-Billancourt), already followed the rules after the review.
  - The change is kept in the label under `recheck` (labeller `claude-recheck`, Claude's value, the reason), so `--review` still builds its questions from Claude's first values. Every dev label now records `guide_version: 2`.

### 2026-12-19: Evals: scoring rules, and the v2 baseline on dev
- **Decision:** `python3 evals/score.py [--split dev|test] [--prompt v2]` scores a prompt's stored answers against the labels and writes `evals/results/<prompt>-<split>.md` (committed): the table, the target line and every miss. Rules:
  - **Matching:** `evals/compare.py`'s `same`, the review's rules. Level, role family, visa and the graduation-year pair must be equal. Cities, languages and stack are compared as sets after case, accents and other names are folded (München = Munich, SFDC = Salesforce).
  - **The stack isn't filtered:** items the guide leaves out (Excel, LinkedIn, "CRM") count against the model, unlike in the review.
  - **A failed read is wrong on every field** (job 6014), since production fails on it too.
  - **Accuracy** is the share of listings where the whole field matches. For cities, languages and stack, item-level **precision** (the model's items that are in the label) and **recall** (the label's items the model found) are added, over all items of the split.
  - **Each field split by the listing's written language** (en, de, fr). The model reads the language, not the country, and every ES and NL listing is in English.
- **Options considered:**
  - Whole-field accuracy alone. Harsh on long lists: one missing item out of 16 makes Palantir's stack wrong. Item precision and recall alone hide how often a field is fully right. Both kept.
  - Split by country. Language chosen instead (see above). The country can be added later.
- **Baseline: prompt v2 on the dev set (50 listings, guide v2):** level 96%, role family 92%, cities 90%, languages 92%, stack 60% (precision 86%, recall 74%), graduation years 96%, visa 94%. The build plan's 90% target on level and role family is met. Each miss is listed in `evals/results/v2-dev.md`.
- **Reading it:**
  - 50 listings is a small set: one listing is 2 points. Dev numbers guide prompt changes; the README's number comes from the test set (124), scored only for versions that ship.
  - **Stack, 20 misses:**
    - 7 only because of items the guide leaves out (Excel, Google Sheets, Notion, LinkedIn).
    - 12 real item differences. Mostly v2 leaving out items, nice-to-haves among them (Linux, the simulation solvers, Google Analytics). Once v2 added lab techniques (PCR, LC-MS), and once the only difference is a name: job 7913's ".NET Core" against the label's ".NET".
    - 1 the failed read.
    - Prompt v3's stack definition targets the first two groups.
  - **Name variants:** the alias lists in `compare.py` also decide which fields `--review` counted as agreed, and so its spot-check sample. They're left alone for now, so the settled review stays as it was. Job 7913's ".NET Core" is the one stack miss that's only a name.
  - **Other misses that prompt v3 targets:** "must have the right to work" read as visa `not_stated` (jobs 4671, 6560); a talent pool read as `junior` (5428); a start year read as a graduation year (2267); job 6014's date format.
  - The scores measure agreement with Claude-made labels: see the two entries above for how they were checked and what that can't catch.

### 2026-12-19: Evals: the test set, labelled by Claude and settled by the second blind pass, with no hand check
- **Decision (Juan's call):** the test set's 124 labels are made with the dev set's pipeline, minus its human part, and before prompt v3 and the `eval run` command:
  - **Labels:** 12 fresh Claude Code subagents (not forks), 10–11 listings each, with the same brief (`evals/claude-labelling.md`). All 124 passed `label.py`'s checks. Saved with `labeller: "claude"` and guide version 2.
  - **Settling:** `python3 evals/label.py --review --split test` found 88 questions: 68 fields where Claude and v2 disagree, in 54 listings (level 7, role family 15, cities 5, languages 11, stack 26, graduation years 3, visa 1), no failed reads, and 20 spot-check fields. Two fresh review subagents, 44 questions each, split by listing, answered them with the same two-phase brief (`evals/claude-review.md`). Saved with `labeller: "claude-review"`.
  - **No hand check:** Juan answered none, and no separate chat checked the hardest calls.
- **Options considered:** the dev pipeline in full (Juan answers some questions, a separate chat checks the 10 hardest); the same without the human part; labelling the test set later. Chosen: without the human part, now.
- **Why:**
  - **Before prompt v3:** v2's test score is the README's baseline. Labelling the test set before any v3 work means nothing learned while tuning v3 on dev can shape the test labels.
  - **No hand check:** on dev the checks changed little (the separate chat changed 1 of 10; Juan's 10 matched the second pass's answer in 9). The time goes to prompt v3 instead.
- **Kept blind:**
  - v2's answers file (`evals/data/answers-v2.jsonl`, all 174 listings) was already on disk from the dev review. It was moved out of the repo before the batches were written, and written again with `npm run eval -- answers` (stored answers, no Gemini requests) once the labels were saved. The new file was byte-for-byte the old one (SHA-256 checked).
  - The labellers were fresh agents, given only the guide and their batch.
- **Review per split:** `--review` built one plan over every label, so adding test labels would have changed the dev set's spot-check sample. Now each split has its own plan and its own 20 spot-check fields. The dev set's 54 questions are unchanged (27 picks, 7 blind, 20 spot from 316 agreed fields, checked against the old code).
- **Results:**
  - **Spot check:** the second pass labelled the 20 agreed fields blind and matched all 20, so phase 2 had no keep-or-take questions: 0 shared mistakes found.
  - **Disagreements:** Claude's label won 65 of 68, v2's answer 3 (job 834's graduation years, 1624's stack, 4269's role family), all three with low confidence.
  - Low confidence on 7 answers in all: jobs 834, 1624, 3597, 4269, 6553, 6565, 9027.
- **Limits, for the README:**
  - **Nobody checked the test labels by hand.** Every label is Claude's, and Claude settled every disagreement. The test score measures agreement with Claude's reading of the guide.
  - The 65-of-68 lean towards Claude's labels can be read two ways, as on dev (entry above). With no hand check on test, there's nothing to tell them apart.
  - The spot check was done by Claude too, so "0 of 20" shows that Claude agrees with itself.

### 2026-12-19: Evals: the v2 baseline on test, and group scores with their counts
- **Decision:** prompt v2's score on the test set is the README's baseline (`evals/results/v2-test.md`). `score.py` now splits each field by listing language and by country, in two tables. Every cell shows its counts ("86% (12/14)"), and a group under 20 listings is marked "too small" (Juan's call).
- **Options considered:** percentages only, by language only (the dev results until now); counts in every cell with small groups marked; leaving small groups out. Chosen: counts and marks. Country comes back (the scoring entry above left it for later): readers in GB, ES and NL will look for their country, and the counts show how little is behind it.
- **Why:** under 20 listings, one listing moves a group's score by more than 5 points, so it can't be compared with other groups or between prompts. On test, GB (18), ES (15), NL (11) and French (14) are too small; DE and FR (40 each), English (89) and German (21) aren't. On dev every group but English (42) is too small.
- **Baseline: v2 on test (124 listings, guide v2):** level 94%, role family 89%, cities 96%, languages 91%, stack 69% (precision 86%, recall 79%), graduation years 98%, visa 99%. No failed reads (job 6014 is in dev). The build plan's 90% target is met on level and missed on role family: 110 of 124, 2 listings short.
- **Reading it:**
  - **Role family:** 10 of the 14 misses are v2 answering `growth_gtm` where the label says `other` (dev's job 8277 too), and one more where it says `data`. Prompt v3's role-family rules target this.
  - **German listings:** role family 67% (14 of 21), against 92% in English. 21 listings is just over the bar, so it's one to watch in v3, not yet a firm finding.
  - **Dev and test differ** (role family 92% vs 89%, stack 60% vs 69%). On 50 listings one listing is 2 points: dev compares prompts, test gives the headline.
  - The test set is scored again only for a version that ships.

### 2026-12-19: Evals: eval runs and their own answers table
- **Decision:** `npm run eval -- run --prompt <version> --split dev|test [--limit N] [--dry-run]` (`lib/eval/run.ts`) reads the frozen eval listings with a prompt version, through production's code (`extractJob`, the free tier's limiter), and then writes that version's answers file for `score.py`.
  - **Answers in a new table, `eval_answers`:** one row per listing, prompt version, provider and model, with `job_extractions`' columns and checks. RLS on, no policies, no grants.
  - **Runs logged in `extraction_runs`, trigger `eval`:** requests, tokens and cost, like every run.
  - **Stops at 350 requests used that day**, counting every run, which leaves 150 for production.
  - **Carries on:** listings with an answer on their frozen text are skipped, so a run cut off by the cap continues next time. A failed read keeps its error row and isn't retried, as in production.
  - **Frozen prompts only,** as in production: each draft becomes a new version (v3, v4 …).
  - **Not production's own prompt:** `run --prompt v2` is refused, since v2's answers are already stored and new ones would replace them in the answers file.
  - `npm run eval -- answers --prompt <version>` takes an eval run's answer first, then production's (`mergeAnswers`), so v2's file is still built from `job_extractions`. Re-exported after the change: byte-for-byte the same.
- **Options considered:**
  - Where answers go: `job_extractions` (production's table, which step 6 will read: an unshipped prompt's answers mustn't mix with it, and they read the frozen text, not the job's current one); only a gitignored file (lost between the Mac and the PC, and free-tier requests are too scarce to repeat); a table of their own. Chosen: their own table.
  - Unfrozen drafts on dev with a fingerprint per answer. More code, and an answer could drift from the text it came from. Frozen versions are already the rule.
- **Why it shares `extraction_runs`:** the daily count (`requestsSince`) and the "run still going" check read that table, so an eval run and a scheduled run can't overlap or overrun the free tier together. `/back-to-work`'s health query counts failed eval runs too; its "last scheduled" lines look only at trigger `schedule`.
- **Shared code:** `lib/extract/run.ts` exports its run-log helpers (`startRun` with a prompt version, `updateRun`, `requestsSince`, `runGoing`) and a new `createCountingLlm`, which both runs use to add up every reply's tokens.
- **Applied** with `npx supabase db push --remote --yes` (migration `20261218233539`). Checked on the live database: RLS on, no policies, no public grants, the `run_id` index, and the trigger check allowing `eval`.

### 2026-12-19: Autonomy section, and a Haiku `runner` agent
- **Decision:** CLAUDE.md gets an "Autonomy" section (Juan's call): work through the build plan without asking, decide alone where decisions.md or the build plan already points the way, and stop only for spending money, live database schema changes, anything that makes the site or data public, changing a "Done when" target, or a choice that changes what the product does for users. Each stop gets a 5-line summary. `.claude/agents/runner.md` (Haiku) takes mechanical jobs: tests, lint, type check, build, git, file search. `code-reviewer` was already on Sonnet.
- **Options considered:** keep "wait for an OK" before every change (safe, slow); autonomy with a stop list (chosen).
- **Why:** fewer stops and fewer tokens on routine work. The hard rules (robots.txt, secrets, rate limits, eval reruns) are unchanged.
- **Open point for Juan:** rule 4's "hint first, fix only when asked" is replaced by "fix it and log it in what-broke.md". That works against the learning method in `CLAUDE.local.md` ("find a bug's cause before asking for the fix"). A "hint mode" switch would keep both; not added until Juan decides.
- **Note:** an agent file added mid-session is only found after a restart.

### 2026-12-19: Prompt v3 (rules from the labelling guide and the dev misses only)
- **Decision:** `lib/extract/prompts/v3/` is v2 plus the guide's 10 [beyond v2] rules and the dev misses, and nothing from the test set. Production stays on v2 (`config.ts` unchanged).
  - **Level:** most junior level accepted; graduates-only internship → `graduate`; talent pools and open applications → `other`; "Associate" decided by experience.
  - **Role family:** solution consultants → `fde_solutions`; product marketing and brand → `growth_gtm`; customer support → `other`; mixed roles by the day-to-day work; implementation specialists and value engineers by the build-or-configure test; talent pools by their stated family.
  - **Cities:** from the `Location:` line and the text, both (the model's input does have that line, `listingText`).
  - **Stack:** the guide's counts and doesn't-count lists, usual names, nice-to-haves count. The cap stays at 15 (the guide says no limit): `tidy()` already cuts at 15, and a cap stops runaway lists.
  - **From dev misses:** job 6014 (start date: "year and month only, never a day"); jobs 4671 and 6560 (visa: the guide's exact "right to work" phrases, "relocation support alone isn't sponsorship"); job 2267 (a start year isn't a graduation year, "final-year student" → null); job 5428 (talent pool).
- **Start date and the database:** the `start_date` CHECK only allows `YYYY-MM` or `asap`, and changing it is a live schema change, so v3's schema accepts a full date and `tidy()` cuts it to `YYYY-MM` before anything is stored. If the prompt line alone fixes job 6014, the schema change is a safety net.
- **Left out on purpose:** the guide's "founders associate" and "science outside AI" examples for `other`; the rule still holds without them (v2's "research outside AI" is kept).
- **Caveat for the README:** the dev rules came from dev misses, so some of v3's dev gain is built in. The honest number is v3 on the test set, run once, only if v3 holds up on dev.
- `npm run extract -- --freeze --prompt v3` freezes a version other than production's, so it can run in the evals.

### 2026-12-19: Evals: prompt v3 on dev
- **Result (50 listings, run 19, 53 requests, $0; paid tier would be $0.0758):** level 96% (v2 96%), role family 96% (92%), cities 96% (90%), languages 98% (92%), stack 72% (60%; precision 93%, recall 86%), grad years 98% (96%), visa 98% (94%). Job 6014 reads now (0 failed reads): the "year and month only" line was enough, and the schema's full-date fallback wasn't needed. Every miss: `evals/results/v3-dev.md`.
- **How to read it:** the rules came from dev misses, so part of this gain is built in. Dev picks between prompts; only the test set says how good v3 is. v3 was frozen before this run and not changed after it.
- **Next:** run v3 once on test (the repo rule: rerun the evals after any prompt change), then decide whether production moves to v3.

### 2026-12-19: Evals: prompt v3 on test
- **Result (124 listings, run 20, 126 requests, $0):** level 95% (v2 94%), role family 87% (89%), cities 98% (96%), languages 95% (91%), stack 81% (69%; precision 96%, recall 83%), grad years 99% (98%), visa 100% (99%). 0 failed reads. Every miss: `evals/results/v3-test.md`. v3 is added to the README table; the by-language and by-country tables there are still v2's.
- **Role family is the open problem:** 108 of 124, 3 listings short of the 90% target, and 2 below v2. Dev said 96%, test says 87%: v3's role-family rules were written from dev misses, so dev flattered it. The 2-listing drop is within noise, but v3 didn't fix it either. German listings 76% (16/21), Spain 80% (12/15), Germany 80% (32/40).
- **Not done:** no v3 rules taken from the test misses (same rule as for v2). The target is unchanged.
- **Open:** whether production moves to v3, and how to get role family over 90% honestly (see the stop summary).

### 2026-12-19: Production moves to prompt v3
- **Decision:** `PROMPT_VERSION` in `lib/extract/config.ts` is now `v3` (Juan's call, after a clean health check: crawl and extraction both 0 failures). The scheduled extraction re-reads the 326 jobs v2 read, about 60 a run, as part of its normal queue; `job_extractions` keeps both versions' rows (primary key: job, prompt version), so v2's answers stay.
- **Why:** v3 is better on test in 5 of 7 fields (stack +12 points, languages +4), 2 listings worse on role family (within noise), and it reads job 6014. Free tier, $0.
- **Watch:** the `/back-to-work` extraction numbers over the next 2 days: "To read" should fall from 326 to 0, `jobs_failed_24h` stay near 0.
- **Effect on evals:** the sampler's pool is "jobs production's prompt has read", so right after the switch it is empty until the re-reads finish. A new dev set must be drawn from v2's rows (an option for `sample`, below).

### 2026-12-19: Evals: dev2, a second dev set, and a rule for eval-table schema changes
- **Decision (Juan's call):** one timeboxed attempt at role family. A second dev set, `dev2` (49 listings), drawn from jobs outside the first 174, is labelled with the same blind Claude pipeline. The guide's other vs growth_gtm boundary is tightened from dev2's misses only, v4 is written, and v4 is scored on test once. If role family is still under 90%, it is recorded as a known gap (like job 6014), step 5 is called done and step 6 starts. The test set isn't otherwise touched.
- **Why a new split, not more `dev`:** the first dev's misses already shaped v3. A rule written from a fresh set can be checked on test without both having been tuned on the same listings.
- **The pick** (`pickExtra`, `npm run eval -- sample --extra dev2 --pool-prompt v2`): 49 listings, GB 3, ES 4, DE 25 (12 German), FR 16, NL 1. The pool is the 326 jobs prompt v2 read on their current text, since production's v3 hadn't re-read them yet; every one of the 174 in `eval_listings` is excluded, and so is any listing with the same company and text as one (including closed jobs). At most 3 per company. Checked after saving: no dev2 listing shares company and text with any dev or test one. It's smaller than 50 and thin in GB, ES and NL because the first sample had taken nearly everything there; German is the weak spot, so DE got the most.
- **Schema:** migration `20261219150000` widens `eval_listings.split`'s check to allow `dev2` (additive; no rows changed). `sample --replace` now refuses once a dev2 set exists.
- **New Autonomy rule (Juan's call):** additive changes to the private eval tables (new columns, new allowed values, new eval tables) need no approval. Production tables, anything that deletes or alters existing data, and anything public still do.

### 2026-12-19: Evals: v3 on dev2, and role family recorded as a known gap
- **Result (dev2, 49 listings, run 22, $0):** level 98%, role family 94% (46/49), cities 94%, languages 92%, stack 71%, grad years 100%, visa 98%. 0 failed reads. `evals/results/v3-dev2.md`. dev2's labels were made like the others': 5 fresh blind Claude subagents, no review pass (no disagreement settling was needed to compare prompts on a dev set).
- **Role-family misses on dev2:** 3 (job 5921 label `growth_gtm`, v3 `fde_solutions`; 8759 `other` / `ai`; 9998 `other` / `swe`). **None on the other vs growth_gtm boundary**, which is 7 of v3's 16 test misses (5 label `other`, v3 `growth_gtm`; 2 the reverse) and 1 of 3 on dev. dev2 has 19 `other` and 15 `growth_gtm` labels, so the boundary was in the set; v3 just got it right there.
- **Decision (Juan's plan, applied):** the rule was to tighten the boundary from dev2's misses only. dev2 has none on it, so there is nothing to tighten from, and a v4 would equal v3. No v4 is written and the test set isn't run again. Writing a rule from the test misses would raise the test score without making the prompt better (the rule for v2 and v3 too).
- **Known gap, like job 6014:** role family is 87% on test (108/124), 3 listings short of the 90% target; level is met (95%). Step 5 is called done with this gap on the record, and the README says so. Across dev, dev2 and test together v3 is 202/223 (90.6%), but dev and v3's rules are tuned on each other, so only the test number counts.
- **Two readings of why dev2 and test differ,** not settled: dev2 is mostly DE (25) and FR (16) with 19 `other` labels, a different mix from test; and test labels were never hand-checked, so some `other` labels may be a judgement call the model reasonably disagrees with. Both are for the Aug–Sep 2027 sample (250 listings) to test.
- **`eval run` change:** it no longer refuses production's own prompt. It now skips listings production has already answered on the frozen text (`answeredHashes` reads `job_extractions` as well as `eval_answers`), which is how v3 could be scored on dev2 while production was still re-reading. A failed production read counts as answered, so an eval run can't retry it: it stays an error row and scores wrong on every field (job 6014 was one, under v2). A stale eval row also hides a matching production row, which costs a repeat request, never a wrong answer. A run is refused while another is going (a scheduled run was: the first attempt read nothing, and its all-failed score file was deleted before commit).

### 2026-12-19: Step 6: Gemini's terms re-read, and the free tier carries on
- **Decision (Juan's pre-decision, applied):** the project stays fully free with no billing. The terms were re-read on 19 Dec (robots.txt of `aistudio.google.com` first: nothing blocks `/docs/terms`; `ai.google.dev/gemini-api/terms` redirects there). "Gemini API Additional Terms of Service", effective 23 Mar 2026. The free tier carries on for the batch extraction job behind the public pages.
- **The clause:** "You may use only Paid Services when making API Clients available to users … in the European Economic Area, Switzerland, or the United Kingdom." Under "Unpaid Services": the paid tier's data terms apply to UK/EEA use even of the free quota; "Do not submit sensitive, confidential, or personal information to the Unpaid Services"; Google may let "human reviewers … read, annotate, and process your API input and output". Nothing in the page limits storing or publishing generated content; it asks for attribution only "where applicable law requires it" and no competing models.
- **Reading:** an "API Client" is a website, application or service through which the Services are used. Ours is the extraction job: a scheduled backend batch that no visitor can trigger. The public pages read stored rows and never call the API. So the free tier isn't "made available to users" in the EEA/UK. The text doesn't say so in terms (the subagent that read it called the point "unclear, leaning forbidden"), so there is real doubt.
- **Why carry on despite the doubt:** nothing is public until Juan says "go public"; the model sits behind `PROVIDER`/`MODEL` in `config.ts`, so changing it is cheap; and if wrong, the likely cost is a suspended key, not harm to data (the inputs are public listings with emails and phone numbers removed).
- **Not covered:** step 8's match agent, where users trigger the model, is clearly "making API Clients available to users": it needs a free alternative or a paid tier on its own terms. Decide at step 8.
- **Re-check** the terms at "go public", and if a project ever gets billing (then it's Paid Services anyway).
- **Also (Juan, 19 Dec):** the Surrey email check is dropped from the build plan; no domain for now (build on the `vercel.app` address); read-only public access through a view or RLS policies is approved; every page is `noindex` with a `robots.txt` blocking crawlers until "go public".

### 2026-12-19: Step 6: the public jobs view
- **Decision (Juan approved read-only public access through a view or RLS policies):** migration `20261219170000` gives the public key three things: column-level `select` on `job_extractions`'s answer columns (not tokens, cost, run id, provider or model) with an RLS policy that hides error rows; and a view `public_jobs`: one row per open job in our five countries with its newest usable answer, plus the company's name, slug and category. `jobs` already allowed its columns to the public key, minus `description`; that is unchanged.
- **Options considered:** a security-definer view (the Supabase default pattern: runs with the owner's rights, skips RLS, and Supabase's advisor flags it); a security-invoker view over column grants and a policy (chosen: RLS stays in force, and the view can only show what the grants allow); an API route using the secret key (no database rule protects it, and the secret key must stay off the public path).
- **Checked with the public key after applying:** reads the view (325 open jobs); refused on `job_extractions.cost_usd` and `jobs.description`; error rows invisible; the view has no description column.
- **What the pages never show:** job descriptions. Companies wrote them, and the apply link goes to the company's own posting. Pages show the AI-read facts (level, cities, languages, visa, deadline, stack, pay) and say they can be wrong.
- **Seen, then fixed the same day (Juan: "now, not at go-public"):** `companies` gave the public key every privilege (writes were stopped only by RLS) and exposed its internal `notes` column; the new view had the same all-privileges default, which Supabase gives every new object in `public`. Migration `20261219180000` revokes all on both and grants select only: on `companies` just id, name, slug, website, category, countries. Checked with the public key: reads of those columns and the view work; `notes`, `ats_board_id`, insert, update and delete are refused (401). The crawler and extraction use the secret key and are unaffected. Lesson for new tables and views: check `role_table_grants` after creating them, since the default is wide open at the privilege level and only RLS protects.

### 2026-12-19: Step 6: pages and their addresses
- **Decision:** `/` and `/jobs` (roles with their biggest cities), `/jobs/<role>` (a role's cities), `/jobs/<role>/<city>` (the role × city page: numbers, filters, list), `/companies/<slug>` (the company page). Six role slugs are fixed (`lib/public/jobs.ts`); cities and companies come from the data.
- **Filters** ("can I apply?") are a plain HTML form in the address: `?level=&year=&lang=&visa=1&mode=&sort=`. No JavaScript, and every filtered list has its own link. Level, graduation year (a job that states other years is hidden; one that states none stays), languages you speak (every required language must be one of them), visa (only jobs that say they sponsor), way of working, sort by deadline (default: soonest first, then undated jobs, newest first) or newest. Jobs whose deadline has passed are hidden. Level `other` is never shown.
- **Numbers per page** (before filters, so they don't move): open roles, companies, by level, the most asked-for tools, and the pay range of the jobs that state it.
- **Data and caching (Next.js Cache Components):** one cached read of the whole view (`getPublicJobs`, a few minutes), filtered in memory: 325 rows today, and a few thousand would still be fine. The header and numbers are built ahead of time (`generateStaticParams`: 79 role × city pages and 73 company pages today); the form and list render per request under `<Suspense>`. If the database can't be read during a build, the build fails and the last good deployment stays live: shipping a site with no jobs would be worse. (A first draft fell back to a sample page; the code review showed the pages still read the database while building, so it only hid the cause.) Jobs whose deadline has passed are dropped when the data is read, so each page's count and list agree. Every link from a feed goes through `safeHttpUrl` (http and https only): a `javascript:` address in a job link would otherwise run in the visitor's browser.
- **Testing:** `tests/public/jobs.test.ts` (slugs, cities, every filter, sorting, numbers, formatting). Dates use fixed month names: `toLocaleDateString` printed "Sept" on this Node and would differ elsewhere.
- **Known, to settle before "go public":** an address that doesn't exist (a made-up city or company) answers HTTP 200 and shows the not-found page, because Partial Prefetching serves the page shell before the check runs (documented behaviour). Search engines treat that as a soft 404. Options: `dynamicParams = false` plus a redeploy when new cities appear, or a check in `proxy.ts`. Nothing is indexed now, so it does no harm yet.

### 2026-12-19: Step 6: not indexed yet
- **Decision (Juan, 19 Dec):** every page is `noindex` and `robots.txt` blocks all crawlers until he says "go public". Three layers: the `robots` meta tag (`app/layout.tsx`), an `X-Robots-Tag: noindex, nofollow` header (`next.config.ts`) and `app/robots.ts` (`Disallow: /`). There is no sitemap yet. To go public, change all three together, add the sitemap, and check the list under "Known" above.
- **Why three:** each covers a different way of being found. A robots.txt block stops a well-behaved crawler fetching a page, but a blocked page can still be listed if another site links to it; the meta tag and header cover that once a page is fetched.
- **Where it runs:** built on a branch (`step-6`), so Vercel makes a protected Preview deployment first; the live `vercel.app` address only changes when the branch is merged. No domain is bought (Juan's call).

### 2026-12-19: Step 6: go-public changes prepared (still noindex)
- **Decision (Juan):** prepare the sitemap, a real 404 and canonical URLs now, but keep every page noindex. Nothing here makes a page indexable.
- **One switch:** `INDEXABLE` in `lib/public/site.ts` (today `false`). It drives the three noindex layers and the sitemap. `false`: meta `noindex, nofollow` (`app/layout.tsx`), `X-Robots-Tag: noindex, nofollow` header (`next.config.ts`, which imports the const; that works), `robots.txt` says `Disallow: /`, and `/sitemap.xml` is an empty list (nothing advertises noindex pages). `true`: meta `index, follow`, no header, `robots.txt` allows `/` and names `/sitemap.xml`, and the sitemap lists every page (152 addresses today: `/`, `/jobs`, the 6 roles, the role × city pages and the company pages). `SITE_URL` (the production address, overridable with `NEXT_PUBLIC_SITE_URL`) feeds the sitemap, robots.txt and `metadataBase`.
- **Canonical URLs:** each page sets `alternates.canonical` to its own clean path; `metadataBase` in the layout makes it absolute. A filtered list (`?level=…`) points at the unfiltered page. Checked in the built HTML. Canonical plus noindex is not a conflict in the docs (canonical says which address is the main one, noindex says don't list it); no openGraph/twitter added.
- **Hard 404, option chosen: `proxy.ts`.** Next.js docs say a 404 must be decided before streaming starts, and with Cache Components + Partial Prefetching a check inside the page runs after the shell is sent, so the status stays 200 (confirmed: all unknown addresses answered 200). Proxy runs earlier. `proxy.ts` (matcher: `/jobs/:role`, `/jobs/:role/:city`, `/companies/:slug`) asks `lib/public/known-paths.ts` whether the address exists and, if not, rewrites to an address no page matches, so Next serves its not-found page with status 404. The check reads a slim copy of `public_jobs` (6 columns) and keeps it in memory for 60 s per server instance, using the same rules as the pages and sitemap (`lib/public/paths.ts`). New cities and companies work within a minute of the crawl, with no redeploy. If the database can't be read, the check lets the request through (the page then decides), so a database blip doesn't 404 the site.
- **Rejected:** `dynamicParams = false` (the build fails: not supported with Cache Components; and it would need a redeploy for every new city). A build-time list in the proxy (same redeploy problem). Calling `notFound()` only in the page (status stays 200: the soft 404).
- **Side effect (revised 19 Dec, Juan):** first draft 404'd a company with no early-career jobs. Changed: a company that is in our `companies` table always answers 200. With no roles the page says "No open early-career roles right now." plus how many other (non-early-career) open roles it has, and no filter form. Why: the page is real and the gap is temporary; a 404 would drop it from search and it would have to be re-found when roles return. Only an unknown slug is a 404. The proxy now also reads `companies` (id, slug; the public key can read nothing else there). The sitemap still lists only companies with early-career jobs, so empty pages aren't advertised. "Past stats": closed jobs aren't in the public view, so none are shown; the page uses only what is visible.
- **Caveats:** the proxy runs on every request to those three routes, so prerendered pages are no longer served straight from the CDN; cost is one in-memory lookup, plus one query per minute per instance. Unverified here: behaviour on Vercel itself (tested only with `next start`).
- **To go public:** (1) re-read Gemini's terms (decision a); (2) set `INDEXABLE = true` in `lib/public/site.ts`; (3) deploy; (4) in Search Console, add the property and submit `/sitemap.xml`; (5) URL-inspect one page (a role × city page): it should say "URL is on Google" eligible, canonical as expected, no `noindex`; (6) check `/robots.txt` and one unknown address (404).

### 2026-12-19: Step 6: Gemini stays on v3 for the public site; step 8 needs a different free model
- **Decision (Juan, 19 Dec):** proceed on prompt v3 with Gemini's free tier. The public site only shows stored results; visitors never trigger a Gemini call. Extraction stays a scheduled backend batch. No second terms re-read at go-public beyond the 19 Dec one (Juan chose to proceed; the doubt recorded in "Gemini's terms re-read" stands).
- **Step 8 (match agent) lets users trigger model calls**, which is "making API Clients available to users" in the UK/EEA under the Gemini terms. It must therefore use a **different free model** whose terms allow it (checked the same way: robots.txt and terms first, then a dev-set comparison), not Gemini's free tier. If no free model allows it, stop and ask Juan (Autonomy rule 1).

### 2026-12-19: Step 6: go public
- **Decision (Juan, 19 Dec):** after the Vercel checks passed (valid pages 200, unknown addresses 404, time to first byte 0.1–1.0 s on production), set `INDEXABLE = true` in `lib/public/site.ts`. That flips together: meta robots `index, follow`, no `X-Robots-Tag` header, `robots.txt` allows everything and names the sitemap, and the sitemap lists every page.
- **Left to Juan (needs his Google login):** add the site to Google Search Console and submit `/sitemap.xml`.
- **Still true:** job descriptions are never shown; the apply link goes to the company's own posting; pages say the AI-read fields can be wrong. To pull back: set `INDEXABLE` to `false` and deploy; Search Console's removals tool speeds up removing pages already indexed.

## Rename to RoleSnipe, new address (19 Dec 2026)
- **Decision:** Product renamed from "Job Radar (working name)" to RoleSnipe. Vercel project renamed `job-radar` → `rolesnipe`; the address is now `https://rolesnipe.vercel.app` (it was free). The old `job-radar-beryl-three.vercel.app` stays attached to the project and redirects (308, permanent) to the new host. `SITE_URL` in `lib/public/site.ts` points at the new host, so the sitemap, robots.txt and canonical URLs use it.
- **Options:** keep the old name until a domain is bought (rejected: Juan hasn't set up Search Console yet, so changing now costs no indexing history); buy a domain now (rejected earlier: no spend).
- **Why:** the earlier the host changes, the less indexing is lost. A permanent redirect passes the old address's signals to the new one.
- **Kept on purpose:** the local Supabase CLI `project_id` is unchanged; older entries in these docs keep the old name as history.

## Rename the GitHub repo, add Search Console verification (19 Dec 2026)
- **Decision:** GitHub repo `juan-dm/job-radar` → `juan-dm/rolesnipe` (`gh repo rename`; `gh` installed with Homebrew and logged in by Juan). The git remote is `git@github.com:juan-dm/rolesnipe.git` (SSH, as before). Both `USER_AGENT` lines (`lib/crawler/fetch.ts`, `scripts/check-boards.ts`) now link to the new repo URL, so the contact URL in the crawler's user agent is current. Search Console ownership is proved with a meta tag through Next.js `metadata.verification.google` in `app/layout.tsx`.
- **Options:** leave the repo name (rejected: GitHub redirects the old URL, but the user agent's contact link should be the real one); verify by DNS or an HTML file (rejected: no custom domain, and the meta tag is one line).
- **Why:** one name everywhere, before the site is indexed.

## Evals: the GitHub Action (19 Dec 2026)
- **Decision (Juan, 19 Dec):** build the dev-set eval as a GitHub Action (`.github/workflows/eval-dev.yml`), with these rules: secrets set with `gh secret set` from `.env.local` (never printed); triggers only `workflow_dispatch` and a push to main that changes extraction or eval code; no `pull_request` or `pull_request_target`, so a fork never runs with secrets; Gemini use small enough not to eat into the scheduled extraction's free day.
- **What it checks:** a fixed sample of 20 of the 50 dev listings (every 2nd–3rd by job id, `fixedSample` in `lib/eval/run.ts`), read with production's prompt (`PROMPT_VERSION`). Fails if fewer than 15 are answered, or level or role family score under 80% on the sample. It is a smoke test for a broken prompt, model or parser, not the README's score: 20 listings move a score 5 points each. The full dev set (50) and the test set stay manual runs.
- **Numbers:** 20 requests a run, about 3,700 tokens each, $0 on the free tier; at 15 requests a minute, about 2 minutes. Against the 500 a day: 4%. The CI run stops at 300 requests used that day, counting every run (the by-hand evals stop at 350), so the scheduled extraction always keeps at least 200. It runs one at a time (`concurrency`).
- **Nothing replaces the baseline:** CI mode (`npm run eval -- run --ci --out FILE`) does not write `eval_answers`; the answers go to a file on the runner and `score.py --answers FILE --sample` scores them. v3's stored dev answers stay as scored. Each CI run is still logged in `extraction_runs` (trigger `eval`) with its tokens and cost, which is also how the day's request count is kept.
- **Read-only database role: not doable, so it uses the secret key.** The run must write `extraction_runs` (the hard rule: log tokens and cost on every run; the limiter also counts requests there). A custom Postgres role would need its own signed token through PostgREST, and Supabase's new API keys don't mint one. The secret key stays in GitHub's secrets, only on the two steps that need it (not on `npm ci` or the tests). To rotate: make a new key in Supabase, `gh secret set SUPABASE_SECRET_KEY`.
- **Public repo, so public logs:** the log shows job ids, the model's level and role family, counts and the score table; no listing text and no titles in CI mode. The frozen text is exported to `evals/data/` on the runner (gitignored), never uploaded. Actions are pinned to commit SHAs.
- **Cap guard, seen on the first run:** the first run (push of `a8b4f06`) read 2 of 20 listings, because 298 requests were already used that day by the v3 re-read of production's 326 jobs, and the run stopped at its 300 cap. Scoring refused (under 15 answered) and the run went red. That is the guard doing its job; the red run says why. A push while production is catching up shows red; run it again after the daily reset (09:00 in Spain in winter). Once the re-read is done, production uses 25–55 requests a day and there's room.
- **Review findings fixed before the push:** `.env.local` is optional in `scripts/eval.ts` (CI has none); secrets moved from the job to the two steps; the log drops titles in CI mode.

### 2026-12-19: Evals: the GitHub Action skips, not fails, when the day's cap is used up
- **Decision (Juan, 19 Dec):** when the daily request cap stops the CI eval before its sample is read, the job ends as a pass with a warning annotation ("quota cap reached, eval not run"), not red. It stays red only when the eval really runs and level or role family score under 80%, or when Gemini or a script really errors.
- **How:** `evalCi` (`scripts/eval.ts`) reads the day's request count first (`planEval`). If the cap (300) is already used up, or the run hits the daily limit before answering all 20 sampled listings, `ciSkipped` (`lib/eval/run.ts`, tested in `tests/eval/run.test.ts`) says skip: it prints a `::warning::` annotation, sets the step output `skipped=true` and exits 0. The workflow's "Score it" step has `if: steps.read.outputs.skipped != 'true'`.
- **Still red on purpose:** another run going (`runGoing`), a rate-limit or time-limit stop part-way (scoring then fails on fewer than 15 answers), a score under 80%, and any thrown error.
- **Cost of the choice:** a green run can now mean "not run". The warning annotation on the run page is the only sign, so a green badge isn't proof the eval ran today. The badge goes in the README only after a run that really scored.
