-- A second dev set, "dev2": listings drawn after prompt v3, outside the
-- first 174, so a rule written from dev2's misses isn't tuned on the
-- listings v3's rules came from. Only widens the allowed values; no row
-- changes. Decision: docs/decisions.md, "Evals: dev2".
alter table public.eval_listings drop constraint eval_listings_split_check;
alter table public.eval_listings
  add constraint eval_listings_split_check check (split in ('dev', 'dev2', 'test'));
