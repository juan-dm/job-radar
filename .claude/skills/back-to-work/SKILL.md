---
name: back-to-work
description: Start a Job Radar work session. Syncs with GitHub, loads the status notes and current step, checks the local setup, and states the single next action. Use when Juan says "let's get back to work" or runs /back-to-work.
---

# Back to work

Run these in order. Don't write or change any project code during this skill.

1. **Sync first.** Run `git pull --ff-only`, then `git status --short`. If there are uncommitted changes, list them.
2. **Load context.** Read `docs/status.md`. It's the source of truth for the current step and the next action, and it syncs between Juan's Mac and PC through GitHub. The build plan is already loaded through CLAUDE.local.md. If CLAUDE.local.md's "Current step" line disagrees with docs/status.md, docs/status.md wins.
3. **Local setup.**
   - If `node_modules/` is missing, run `npm install`.
   - Check that `.env.local` exists and contains the variable names listed in `.env.example`. Never print the values.
4. **Report to Juan in 8 lines or fewer:**
   - Where we are: current step, and what was done last time.
   - Anything blocking, for example a missing `.env.local` variable, uncommitted work, or a paused Supabase project (give the dashboard link: https://supabase.com/dashboard/project/vosaysttcucknfvttyvt).
   - The single next action, and the plan for it in 2–3 plain sentences.
5. **Wait** for Juan to say go before writing any code.
