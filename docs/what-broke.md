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
