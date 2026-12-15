/**
 * Loads data/companies.csv into the Supabase companies table.
 *
 * Run: npm run load-companies
 *
 * Each CSV row is inserted, or updated if a company with the same slug
 * is already in the table ("upsert"). All rows go in one request, which
 * Postgres runs as one statement: if any row breaks a table rule (a typo
 * in category, a duplicate board), nothing is saved.
 *
 * Companies that are in the table but no longer in the CSV are listed,
 * not deleted. Deleting will matter once jobs point at companies, so it
 * waits until then.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and
 * SUPABASE_SECRET_KEY in .env.local. The secret key skips Row Level
 * Security, so it is only ever used in scripts like this one, never in
 * the site, and never printed.
 */
import { loadEnvFile } from "node:process";
import { createClient } from "@supabase/supabase-js";
import { COMPANIES_CSV, readCompanies, type CompanyRow } from "../lib/company-csv";

/** Reads a variable from the environment; stops with its name (never its value) if it's missing. */
function requireEnv(name: string): string {
  // trim(): tolerates "KEY= value" with a space after the equals sign.
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is missing or empty in .env.local`);
  return value;
}

/** A CSV row (all text) as a companies table row: real types, empty cells as null. */
function toTableRow(row: CompanyRow) {
  const orNull = (value: string) => (value === "" ? null : value);

  let jobCount: number | null = null;
  if (row.board_job_count !== "") {
    jobCount = Number(row.board_job_count);
    // Without this check, "12a" would become NaN and be sent as null.
    if (!Number.isInteger(jobCount)) {
      throw new Error(`${row.name}: board_job_count "${row.board_job_count}" is not a whole number`);
    }
  }

  return {
    name: row.name,
    slug: row.slug,
    website: orNull(row.website),
    category: row.category,
    countries: row.countries.split("|").filter((country) => country !== ""),
    ats: row.ats,
    ats_board_id: orNull(row.ats_board_id),
    board_verified_at: orNull(row.board_verified_at),
    board_job_count: jobCount,
    source: orNull(row.source),
    notes: orNull(row.notes),
  };
}

async function main() {
  loadEnvFile(".env.local");
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const publishableKey = requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const secretKey = requireEnv("SUPABASE_SECRET_KEY");

  const rows = readCompanies().map(toTableRow);
  // A script has no browser session to keep, so turn that off.
  const options = { auth: { persistSession: false, autoRefreshToken: false } };

  // 1. Write every row with the secret key.
  const admin = createClient(url, secretKey, options);
  const { error } = await admin.from("companies").upsert(rows, { onConflict: "slug" });
  if (error) {
    throw new Error(`Load failed, nothing was saved: ${error.message}${error.details ? ` (${error.details})` : ""}`);
  }
  console.log(`Loaded ${rows.length} companies from ${COMPANIES_CSV}.`);

  // 2. List companies the CSV no longer has.
  const { data: inTable, error: listError } = await admin.from("companies").select("slug, name");
  if (listError) throw new Error(`Couldn't list the table: ${listError.message}`);
  const csvSlugs = new Set(rows.map((row) => row.slug));
  const extra = inTable.filter((row) => !csvSlugs.has(row.slug));
  if (extra.length > 0) {
    console.log(`\nIn the table but not in the CSV (${extra.length}), left as they are:`);
    for (const row of extra) console.log(`  - ${row.name} (${row.slug})`);
  }

  // 3. Count with the public key, which goes through Row Level Security:
  //    this is what the site will see.
  const site = createClient(url, publishableKey, options);
  const { count, error: countError } = await site.from("companies").select("*", { count: "exact", head: true });
  if (countError) throw new Error(`Couldn't count with the public key: ${countError.message}`);
  console.log(`The public key sees ${count} companies.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
