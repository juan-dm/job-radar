-- How many open jobs the company's board listed at its last check.
-- Null = never checked. 0 is suspicious: some systems (SmartRecruiters)
-- answer 200 with zero jobs even for a company that doesn't exist,
-- so the check script never marks a 0-job board as verified.
alter table public.companies
  add column board_job_count integer
    check (board_job_count >= 0);
