# Job Radar (working name)

Early-career tech job radar for the UK, Spain, Germany, France and the Netherlands. It pulls internship, graduate and junior listings straight from company job-board feeds, and an AI agent works out who can apply to each one.

**Status:** early setup. The full README (demo, architecture, decisions, eval results) comes later.

## Eval results

The AI agent reads each listing and fills in fields. This table scores those fields against reference labels on a fixed test set: 124 listings in the five countries, with their text frozen so every prompt and model reads the same thing.

| Field | Prompt v2 (Gemini 3.5 Flash-Lite) | Prompt v3 (same model) |
|---|---|---|
| Level (intern, graduate, junior, other) | 94% (117/124) | 95% (118/124) |
| Role family | 89% (110/124) | 87% (108/124) |
| Cities | 96% (119/124) | 98% (121/124) |
| Languages required | 91% (113/124) | 95% (118/124) |
| Stack | 69% (86/124) | 81% (100/124) |
| Graduation years | 98% (122/124) | 99% (123/124) |
| Visa sponsorship | 99% (123/124) | 100% (124/124) |

A listing counts as right only when the whole field matches (for lists, the same items). The stack isn't filtered: office tools and other items the guide leaves out (Excel, Slack, LinkedIn) count against the model. Target: 90% on level and role family; role family is short with both prompts (v2 by 2 listings, v3 by 3). Prompt v3's rules came from the labelling guide and from misses on the 50-listing dev set, none from the test set; its dev score rose more (role family 92% to 96%) than its test score, which is the gap to expect from tuning on dev. **Known gap:** role family stays under the 90% target on test (87%). 7 of v3's 16 misses there are `other` against `growth_gtm`, mostly roles the label calls `other` that v3 reads as marketing or sales. A second, untouched dev set of 49 listings (`dev2`) scored 94% (46/49) with none of its 3 misses on that boundary, so it gave nothing to tighten the rule from, and no v4 was written; the gap is recorded, not closed ([`evals/results/v3-dev2.md`](evals/results/v3-dev2.md)). Item-level precision and recall, and every miss: [`evals/results/v2-test.md`](evals/results/v2-test.md), [`evals/results/v3-test.md`](evals/results/v3-test.md).

**By the language the listing is written in, and by country (prompt v2; prompt v3's are in its results file).** Groups under 20 listings are marked *too small*: one listing moves their score by more than 5 points, so they can't be compared. No listing in the sample is written in Spanish or Dutch, so those two languages aren't tested yet.

| Field | English (89) | German (21) | French (14, *too small*) |
|---|---|---|---|
| Level | 96% (85/89) | 95% (20/21) | 86% (12/14) |
| Role family | 92% (82/89) | 67% (14/21) | 100% (14/14) |
| Cities | 99% (88/89) | 95% (20/21) | 79% (11/14) |
| Languages required | 92% (82/89) | 95% (20/21) | 79% (11/14) |
| Stack | 69% (61/89) | 76% (16/21) | 64% (9/14) |
| Graduation years | 98% (87/89) | 100% (21/21) | 100% (14/14) |
| Visa sponsorship | 99% (88/89) | 100% (21/21) | 100% (14/14) |

| Field | DE (40) | FR (40) | GB (18, *too small*) | ES (15, *too small*) | NL (11, *too small*) |
|---|---|---|---|---|---|
| Level | 98% (39/40) | 90% (36/40) | 94% (17/18) | 93% (14/15) | 100% (11/11) |
| Role family | 80% (32/40) | 92% (37/40) | 100% (18/18) | 80% (12/15) | 100% (11/11) |
| Cities | 95% (38/40) | 92% (37/40) | 100% (18/18) | 100% (15/15) | 100% (11/11) |
| Languages required | 95% (38/40) | 82% (33/40) | 89% (16/18) | 100% (15/15) | 100% (11/11) |
| Stack | 70% (28/40) | 60% (24/40) | 89% (16/18) | 80% (12/15) | 55% (6/11) |
| Graduation years | 100% (40/40) | 98% (39/40) | 94% (17/18) | 100% (15/15) | 100% (11/11) |
| Visa sponsorship | 100% (40/40) | 100% (40/40) | 94% (17/18) | 100% (15/15) | 100% (11/11) |

**How the labels were made.** Claude labelled every listing blind, from a written guide ([`evals/labelling-guide.md`](evals/labelling-guide.md)) and the listing's text, without seeing the model's answers. Where Claude's label and the model's answer disagreed (68 fields), a second blind Claude pass picked between them, not knowing which was which. It sided with Claude's label 65 times (the 3 it gave to the model were all low-confidence calls): either the labels are better, or two Claude passes share the same habits, and with no hand check there's no telling which. It also labelled 20 fields where the two agreed and gave the same answer on all 20, which only shows that Claude agrees with itself. **Nobody checked the test labels by hand**, so these scores measure agreement with Claude's reading of the guide: a fair way to compare prompts and models, a rougher measure of plain accuracy, and mistakes Claude and the model share aren't caught. On the separate 50-listing dev set, used for trying prompt changes, 20 of the second pass's calls were also checked by hand or in a separate chat, and 2 came out differently. Details: [`docs/decisions.md`](docs/decisions.md), the "Evals" entries.

**Rerun** (for the repo owner: it needs the frozen listings in the project's Supabase, `SUPABASE_SECRET_KEY` and, for new answers, `GEMINI_API_KEY`; the listing text stays out of git, since companies wrote it): `npm run eval -- export` and `npm run eval -- answers --prompt v2`, then `python3 evals/score.py --split test`. A new prompt is tried on the dev set with `npm run eval -- run --prompt v3 --split dev` and `python3 evals/score.py --prompt v3`. Only a version that ships is run on the test set (`--split test`) and added to the table.

## Run locally

Needs Node.js 24 (`package.json` pins `24.x`; `nvm use` reads `.nvmrc`).

```bash
npm install
npm run dev   # then open http://localhost:3000
```
