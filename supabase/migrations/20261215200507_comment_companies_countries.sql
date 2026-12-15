-- countries now comes from each company's live job feed (scripts/check-boards.ts),
-- not from where its offices are. Comments show up in the Supabase dashboard
-- and in generated types, so the meaning travels with the column.
comment on column public.companies.countries is
  'Countries (GB/ES/DE/FR/NL) with open jobs, any role, at the last board check. '
  'When notes contains "countries guessed", the value is a guess, not from a feed.';
