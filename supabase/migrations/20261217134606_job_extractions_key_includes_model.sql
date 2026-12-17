-- job_extractions: one row per job per prompt version *and model*, not
-- per prompt version only. Step 5 compares models on the same prompt
-- version, and switching the model in lib/extract/config.ts must lead to
-- the jobs being read again (docs/decisions.md, "Extraction results in
-- their own tables"). Found in code review before any row was written,
-- so the table is empty and changing the key costs nothing.
alter table public.job_extractions drop constraint job_extractions_pkey;

-- job_id stays the first column, so this index still serves lookups by
-- job_id and the foreign key to jobs needs no other index.
alter table public.job_extractions add primary key (job_id, prompt_version, provider, model);
