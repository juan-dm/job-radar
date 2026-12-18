# Labelling guide

**Guide version 2** (19 Dec 2026). Every label records the guide version it followed. If a rule changes, the version goes up, and the labels made under the old rule are checked again.

Version 2 changed two rules: nice-to-haves count in the stack, and cities come from both the `Location:` line and the text. All 50 dev labels were checked again against them (docs/decisions.md, "Evals: labelling guide v2").

These labels are the "right answers" the AI extraction is scored against (build plan step 5). A score is only as good as the labels, so consistency matters more than speed: the same listing should get the same label whoever labels it, on any day.

## How to label

The labels are made by Claude and checked by hand where Claude and the model disagree (docs/decisions.md, "Evals: Claude labels, checked by hand where Claude and v2 disagree"). Hand labelling still works, the same way, for single listings.

1. `npm run eval -- export` writes the listings to `evals/data/listings.jsonl`. That file is gitignored, because companies wrote the text; run the export again on each machine.
2. **Claude labels** a set of listings by following `evals/claude-labelling.md`: fresh subagents get this guide and the listings' text, nothing else. Their labels carry `labeller: "claude"`.
3. `npm run eval -- answers` writes the model's stored answers to `evals/data/answers-v2.jsonl` (gitignored). Run it only after step 2, so no answer is on disk while Claude labels.
4. **The review**, with `python3 evals/label.py --review`. It asks three kinds of question, listing by listing:
   - **Two answers** (Claude and the model disagree): pick `1` or `2`, or type your own answer as in labelling (`-` for none). Whose each answer was is shown only after you pick.
   - **Label it yourself** (the model has no answer, or a spot-check field where both agree): type your answer without seeing theirs. If it differs, the other answer is shown: keep yours or take it.
   - Stacks are compared without the "doesn't count" items below, since prompt v2 included them.

   Every answer is saved at once with `labeller: "juan"`. Stop with `q` and run it again to go on; `skip` leaves a question for next time. `--review --summary` shows counts and progress, and who answered; `--review --list` shows each disagreement with both answers, so look at it only after the review.

   On the dev set Juan answered 10 questions this way, and a second blind Claude pass answered the rest (`evals/claude-review.md`, `labeller: "claude-review"`). The hardest 10 of those were checked in a separate Claude chat (`labeller: "claude-chat"`). docs/decisions.md, "Evals: disagreements settled by a second blind Claude pass".
5. **By hand:** `python3 evals/label.py` shows the next listing that has no label, dev set first. `--split dev` labels only the dev set; `--job 6014` labels one listing again. Labels are saved after every listing to `evals/data/labels.jsonl`, which is committed. Stop at any time with `q`; the listing you were on isn't saved.

On the PC, type `python` or `py` instead of `python3`. Tests: `python3 -m unittest discover evals`.

Rules for the whole job:

- **Blind.** Never look at the model's answer for a listing before labelling it (in Supabase or in a results file). Knowing it pulls your label towards it. The review shows the model's answer on purpose, after the label is made, and without saying which answer is whose until you pick.
- **Label from the text shown, nothing else.** It's exactly what the model saw. Don't open the posting online, and don't use what you know about the company.
- **Only what the listing states or clearly implies.** If it doesn't say, the label is "not stated". The model works by the same rule, so the labels mustn't be more generous than it is allowed to be.
- **Rules marked [beyond v2]** settle cases prompt v2 doesn't cover, or cover differently on purpose. A miss on one of them is a gap in v2's rules more than a model error; they're listed together at the end, and prompt v3 adopts them.
- **Unsure? Decide, then write a note.** Pick the answer the rules below point to and add a short note ("level: open to junior and mid"). Notes are how the rules get better.

`label.py` colours the words that usually decide a field: level words, languages, graduation years and visa words. The colours are a help, not an answer: read the sentence around them.

## The fields

### Level
One of `intern`, `graduate`, `junior`, `other`.

- **intern**: for people who are still studying. Internships, placements, Praktikum, Pflichtpraktikum, Werkstudent / working student, stage, stagiaire, alternance and apprentissage (French work-study for students), prácticas, becario, stagiair, afstudeerstage.
- **graduate**: a graduate programme or scheme, or a role explicitly for recent or new graduates ("New Grad", "Graduate Sales Development Representative", Celonis' Orbit programme for recent graduates).
- **junior**: an entry-level or junior role for people with little experience (about 0–2 years) that isn't specifically for graduates ("Junior Account Executive", "0–2 years of experience").
- **other**: everything else: mid-level and senior roles, roles that ask for 3+ years, vocational apprenticeships for school leavers (Ausbildung), and **talent pools and open applications** ("Open Application", "Initiativbewerbung", "Future Opportunities"), which aren't one role **[beyond v2]**.

Edge cases:
- **A listing open to several levels** ("Junior/Senior", "Junior or mid-level"): label the most junior level it accepts. The site's question is "can I apply?", and a junior can. **[beyond v2]**
- **An internship only for people who have already graduated** ("Graduated Internship", prácticas para titulados): `graduate`. A student can't apply. **[beyond v2]**
- **"Associate" in the title** says nothing by itself. Decide from the experience asked: a programme for recent graduates → `graduate`; 0–2 years → `junior`; more → `other`.
- **"Founders Associate"**: the same: an intern version → `intern`; otherwise by the experience asked.

### Role family
One of `swe`, `ai`, `data`, `product`, `fde_solutions`, `growth_gtm`, `other`.

- **swe**: software engineering: backend, frontend, full-stack, mobile, infrastructure, DevOps, security engineering, QA, embedded.
- **ai**: machine learning or AI: ML engineering, AI research, applied AI, applied or AI scientist, ML-focused data science.
- **data**: data analysis, data engineering, business intelligence, analytics, data science that isn't mainly ML.
- **product**: product management, product design, UX/UI design, product operations.
- **fde_solutions**: forward deployed engineer, solutions engineer or architect, sales engineer, customer engineer, technical consultant who builds for clients. Also solution consultants **[beyond v2]**.
- **growth_gtm**: sales, SDR/BDR, account management, marketing (including product marketing and brand), growth, partnerships, customer success. Also value engineers, by default: they build ROI and business cases for sales **[beyond v2]**.
- **other**: everything else: finance, accounting, HR and recruiting, legal and compliance, operations, strategy, founders associate, procurement, hardware and aerospace engineering, science outside AI. Customer support and service agents go here, with operations **[beyond v2]**.

Edge cases:
- **Two families in one role** ("AI & Management Consulting"): label the one the day-to-day work is mostly about; if it's an even split, the more technical one. **[beyond v2]**
- **Implementation or onboarding specialists, and value engineers**: one test for both. `fde_solutions` if the job builds or configures the product for clients (integrations, scripts, technical set-up); otherwise `growth_gtm` (training and supporting customers; ROI and business cases for sales). **[beyond v2]**
- **Talent pools**: the family they're for, if stated ("Open Application – Engineering" → `swe`); otherwise `other`. **[beyond v2]**

### Cities
The cities where this job is based, in their usual English form: "Munich", "Cologne", "The Hague", "Seville". Comma-separated in `label.py`; empty if none is given.

- Take them from the `Location:` line **and** from what the text says about this job, both, even when they name different places: "Location: Paris" with "Lieu de travail : Levallois-Perret" → `Paris, Levallois-Perret`. **[beyond v2]** Cities outside our five countries count too (Dublin, Belgrade).
- Not a city: "Remote", a country or region alone ("Spain", "DACH", "EMEA") → leave them out. A fully remote job with no city → empty.
- Offices the company has elsewhere ("we have offices in London, Paris and Berlin") don't count unless the job can be done from them.

### Languages required
Languages the candidate must speak, as two-letter codes: `en`, `de`, `fr`, `es`, `nl`, `it` … Empty if none is stated.

- **Required:** "fluent", "native", "business-level", "excellent", "C1", "working proficiency", "German speaking" in the title, or a stated working language of the team ("our working language is English").
- **Not required:** "a plus", "nice to have", "ideally", "von Vorteil", "un plus", "se valorará".
- **The language a listing is written in doesn't count on its own.** A listing in German with no word about languages → empty.

### Stack
Named technologies the job uses or asks for, in their usual names. Comma-separated, most important first; no limit.

- **Required or nice-to-have, both count** ("a plus", "bonus points", "would be great", "von Vorteil"). Unlike languages, where a nice-to-have doesn't count. **[beyond v2]**

- **Counts:** programming languages (Python, TypeScript, SQL), frameworks and libraries (React, PyTorch), databases (PostgreSQL), cloud and infrastructure (AWS, Kubernetes, Terraform), data and ML tools (Databricks, Snowflake, dbt), and named software for the job's own work (Salesforce, HubSpot, SAP, Figma, Jira, Tableau, Outreach).
- **Doesn't count:**
  - general office and communication tools: Excel, Word, PowerPoint, Microsoft Office, Google Workspace, Google Sheets, Slack, Teams, Zoom, Notion
  - social networks used as channels: LinkedIn, Instagram, TikTok
  - categories, not products: "CRM", "ERP", "AI tools", "cloud", "BI tools"
- **Usual names:** Salesforce (not SFDC), Google Cloud (not GCP), PostgreSQL (not Postgres), Microsoft Azure → Azure, JavaScript.
- Only what the listing names. "Experience with modern frontend frameworks" names nothing → don't add React.

**[beyond v2]** This rule is stricter than prompt v2's "tools such as Figma or Salesforce", on purpose: v2 put LinkedIn, Excel, "CRM" and Google Workspace in the stack. The scores show how far v2 is from it; prompt v3 adopts it.

### Graduation years (quick field)
The range of graduation years the listing accepts, as two years: `2027` means 2027 to 2027, `2026-2028` a range. Empty if not stated. Most listings state none: if `label.py` finds no graduation words, press Enter.

- "graduating in 2027 or 2028" → `2027-2028`; "class of 2026" → `2026`; "graduating between December 2026 and August 2027" → `2026-2027`.
- A window you can turn into years from the listing itself: "graduated in the last 2 years" in a listing posted in 2026 → `2024-2026`.
- **A start year isn't a graduation year.** "Software Engineering Intern (2027 Start)" or "Summer 2027" → empty, unless graduation is stated too.
- "Final-year student" or "recent graduate" with no year → empty.

### Visa (quick field)
`y` yes, `n` no, Enter for not stated.

- **yes:** the listing says the company sponsors visas or work permits, or is open to candidates who need sponsorship.
- **no:** the listing says candidates must already have the right to work there, or that it can't sponsor ("EU work permit required", "must be eligible to work in the UK", "we are unable to sponsor").
- **not stated:** anything else. Relocation support alone doesn't mean visa sponsorship.

### Listing language
The language the job description is mainly written in. `label.py` suggests its guess; press Enter if it's right. A listing with an English "About us" and a German job description is `de`.

## Label-only fields (not scored)

Each label also records `listing_language`, `note`, `labeller` (`juan` or `claude`; each review entry has its own: `juan`, `claude-review` or `claude-chat`), `seconds` (time spent; empty for Claude's labels), `labelled_at`, `guide_version` and `split`. They help read the scores (by language, by doubt) and time the labelling; the model has no field to compare them with.

## Where this guide goes beyond prompt v2

Every rule marked **[beyond v2]** above, in one place. When the scores show v2 missing on these, it's the rules that differ, not only the model:

1. Level: a listing open to several levels → the most junior one.
2. Level: an internship only for graduates → `graduate`.
3. Level: talent pools and open applications → `other`; their role family from their focus, or `other`.
4. Role family: solution consultants → `fde_solutions`; value engineers → `growth_gtm`, unless they build or configure the product for clients (the same test as 7).
5. Role family: customer support and service agents → `other`.
6. Role family: two families in one role → the day-to-day one, or the more technical if even.
7. Role family: implementation specialists and value engineers split by whether they build or configure the product for clients.
8. Stack: named technologies and job software only (office and chat tools, social networks and categories left out), in their usual names.
9. Stack: nice-to-haves count as well as requirements (guide v2).
10. Cities: from both the `Location:` line and the text, even when they differ (guide v2).

Prompt v3 states each of these, so from v3 on, guide and prompt agree.

## What isn't labelled (yet)

`work_mode`, `duration_months`, `start_date`, `salary`, `student_agreement` and `deadline`. At 18 Dec 2026, v2 said "not stated" for over 80% of the 325 jobs in our countries it answered for (each job counted once) on salary, student agreement and deadline (a deadline in 2 jobs, and none of the 174 eval listings), and the others aren't in the step 5 brief's label columns. Graduation years and visa are over 80% too, but kept as quick fields: they're two of the site's "can I apply?" filters. They can be added later with a new guide version.
