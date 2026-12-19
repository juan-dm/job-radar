-- Public key: read only, and only what the pages need (Juan, 19 Dec: do it
-- now, not at go-public).
--
-- Before: `companies` gave anon and authenticated every privilege (insert,
-- update, delete, truncate...) on every column, so only row level security
-- stopped writes, and the internal `notes` column was readable. The new
-- `public_jobs` view had the same all-privileges default.
-- After: select only. On `companies`, only the columns the pages and the
-- view use. The crawler and extraction use the secret key, which these
-- grants don't affect. No rows change.

revoke all on public.companies from anon, authenticated;
grant select (id, name, slug, website, category, countries)
  on public.companies to anon, authenticated;

revoke all on public.public_jobs from anon, authenticated;
grant select on public.public_jobs to anon, authenticated;
