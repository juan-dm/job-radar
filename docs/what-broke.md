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
