---
name: wrap-up
description: End a Job Radar work session. Reviews the changes, updates the status notes, writes a one-page build note when a build step is finished, then commits and pushes. Use when Juan says "wrap up", "let's stop" or runs /wrap-up.
---

# Wrap up

1. **Review.** If there are uncommitted code changes, run the `code-reviewer` subagent on them. Fix anything it marks as a must-fix, and tell Juan about the rest.
2. **Update `docs/status.md`:**
   - Date of this session.
   - Current step.
   - What got done (bullets).
   - The single next action.
   - Anything blocking.
   - The "Before step 6" list.
   Remove items that are done. Keep the file under one page. It's public, so nothing private goes in it: no career targets and no keys.
3. **Log** significant decisions in `docs/decisions.md` and real failures in `docs/what-broke.md`, using the templates in those files.
4. **If a build step's "Done when" was met:**
   - Move the current step on in `docs/status.md`.
   - Update the "Current step" line in `CLAUDE.local.md`.
   - Write `docs/build-notes/step-N.md`, at most one page, in plain words:
     - **What we built:** 2–3 sentences.
     - **How it fits:** what talks to what, as a short arrow chain.
     - **Files:** each new or changed file, and what it does in one line.
     - **Concepts:** each new technical term, with a one-line definition.
     - **Decisions:** the main choices, the alternatives considered, and why.
     - **Questions to be able to answer:** 5 questions about this step, with 2–3 line answers.
5. **Commit and push.** Make small commits with clear messages, then `git push`, so the other computer gets everything. Never commit `.env.local`, `CLAUDE.local.md` or `private/`.
6. **Tell Juan in 3 lines:** what was pushed, the next action, and whether a build note was written.
