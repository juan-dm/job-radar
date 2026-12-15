/**
 * Reading and writing data/companies.csv, the source of truth for the
 * companies table. Shared by scripts/check-boards.ts (which updates the
 * CSV) and scripts/load-companies.ts (which copies it into Supabase).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";

export const COMPANIES_CSV = "data/companies.csv";

// Same names as the columns of the companies table. countries is stored
// as "GB|DE" here; the load script turns it into a Postgres array.
export const COLUMNS = [
  "name",
  "slug",
  "website",
  "category",
  "countries",
  "ats",
  "ats_board_id",
  "board_verified_at",
  "board_job_count",
  "source",
  "notes",
] as const;

// Every cell is text in a CSV; the load script converts types.
export type CompanyRow = Record<(typeof COLUMNS)[number], string>;

/** Reads the CSV and checks that every expected column is there. */
export function readCompanies(path = COMPANIES_CSV): CompanyRow[] {
  const rows: CompanyRow[] = parse(readFileSync(path, "utf8"), {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
  const header = Object.keys(rows[0] ?? {});
  const missing = COLUMNS.filter((column) => !header.includes(column));
  if (missing.length > 0) throw new Error(`${path} is missing columns: ${missing.join(", ")}`);
  return rows;
}

/** Writes rows back with the columns in the standard order. */
export function writeCompanies(rows: CompanyRow[], path = COMPANIES_CSV) {
  writeFileSync(path, stringify(rows, { header: true, columns: [...COLUMNS] }));
}
