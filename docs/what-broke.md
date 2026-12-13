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
