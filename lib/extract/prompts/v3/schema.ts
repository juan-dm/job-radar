/**
 * Prompt v3's output: the fields the model fills for one job listing.
 * The same fields and allowed values as v2, with one difference:
 * start_date also accepts a full date ("2027-09-01"), because the model
 * wrote one twice for job 6014 and v2 refused it. tidy() in extract.ts
 * cuts it to "2027-09" before anything is stored, since the database
 * only takes year and month.
 * The model is told to answer in exactly this shape (structured output),
 * and every reply is checked against it again here before it's stored.
 * The fields, names and allowed values match the job_extractions table
 * (supabase/migrations/20261217132840_create_job_extractions.sql).
 *
 * Frozen once used: a change means a new folder (v3/). See
 * docs/decisions.md, "Prompt versions are frozen folders".
 */
import { z } from "zod";

export const Fields = z.object({
  level: z.enum(["intern", "graduate", "junior", "other"]),
  role_family: z.enum(["swe", "ai", "data", "product", "fde_solutions", "growth_gtm", "other"]),
  cities: z.array(z.string()),
  work_mode: z.enum(["onsite", "hybrid", "remote", "not_stated"]),
  grad_year_min: z.int().min(2000).max(2100).nullable(),
  grad_year_max: z.int().min(2000).max(2100).nullable(),
  // Lowercased after checking, so "DE" is accepted and stored as "de".
  languages_required: z.array(z.string().regex(/^[a-zA-Z]{2}$/)),
  duration_months: z.int().min(1).max(60).nullable(),
  start_date: z
    .string()
    .regex(/^(\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?|asap)$/)
    .nullable(),
  visa_sponsorship: z.enum(["yes", "no", "not_stated"]),
  student_agreement: z.enum(["required", "not_required", "not_stated"]),
  deadline: z.iso.date().nullable(),
  salary_min: z.number().min(0).max(10_000_000).nullable(),
  salary_max: z.number().min(0).max(10_000_000).nullable(),
  // Uppercased after checking, so "eur" is accepted and stored as "EUR".
  salary_currency: z
    .string()
    .regex(/^[a-zA-Z]{3}$/)
    .nullable(),
  salary_period: z.enum(["year", "month", "week", "day", "hour"]).nullable(),
  stack: z.array(z.string()),
});

export type Fields = z.infer<typeof Fields>;
