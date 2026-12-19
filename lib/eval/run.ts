/**
 * Eval runs (build plan step 5): reads the frozen eval listings
 * (eval_listings) with one prompt version and stores the answers in
 * eval_answers, for evals/score.py. `npm run eval -- run` calls it.
 *
 * It reads the way production does (extractJob, the free tier's limiter),
 * with three differences:
 * - the text is the frozen one, so every run of every prompt reads the same;
 * - the answers go in their own table, apart from production's;
 * - the run stops once EVAL_REQUESTS_PER_DAY requests are used that day,
 *   counting every run, so the scheduled extraction keeps the rest.
 * Each run is logged in extraction_runs with trigger 'eval' (requests,
 * tokens, cost). A run that stops early leaves the rest without an answer,
 * and the next run carries on from there.
 * Decision: docs/decisions.md, "Evals: eval runs and their own answers table".
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAll, throwIf } from "../crawler/store";
import { DAILY_RESET_TIME_ZONE, FREE_TIER, MODEL, PRICES, PROVIDER, REQUESTS_PER_MINUTE } from "../extract/config";
import { costUsd, listCostUsd } from "../extract/cost";
import { extractJob, type Extraction, type Listing } from "../extract/extract";
import { NO_USAGE, RateLimitError, TransientError } from "../extract/llm";
import { frozenProblem, loadPrompt } from "../extract/prompts";
import { DailyLimitReached, Limiter, startOfProviderDay } from "../extract/rate-limit";
import {
  createCountingLlm,
  NO_FIELDS,
  requestsSince,
  runGoing,
  shortMessage,
  startRun,
  updateRun,
  type ExtractSummary,
} from "../extract/run";

/**
 * An eval run stops once this many requests are used that day, counting
 * every run, out of the free tier's 500. Production needs about 25–55 a
 * day; the rest is headroom (docs/decisions.md, "Evals: which listings, …").
 */
export const EVAL_REQUESTS_PER_DAY = 350;

/** The GitHub Action's own, lower stop: it reads a fixed sample of this many dev listings (docs/decisions.md, "Evals: the GitHub Action"). */
export const CI_SAMPLE_SIZE = 20;
export const CI_REQUESTS_PER_DAY = 300;

export type Split = "dev" | "dev2" | "test";

/** An eval listing as the model is told it, with its id and the hash of its frozen description. */
export type EvalListing = Listing & { jobId: number; descriptionHash: string };

export type EvalOptions = {
  promptVersion: string;
  split: Split;
  /** Read at most this many listings. */
  limit?: number;
  /** Stop once this many requests are used today, counting every run. */
  cap?: number;
  /**
   * CI mode: read a fixed sample of this many listings, whether or not they have an answer,
   * and save nothing to eval_answers: each answer goes to `onAnswer` instead.
   */
  sample?: number;
  onAnswer?: (line: AnswerLine) => void;
  log?: (line: string) => void;
};

/** One answer as `npm run eval -- answers` writes it, for evals/score.py. */
export type AnswerLine = {
  job_id: number;
  prompt_version: string;
  provider: string;
  model: string;
  error: string | null;
  level: string | null;
  role_family: string | null;
  cities: string[];
  languages_required: string[];
  stack: string[];
  grad_year_min: number | null;
  grad_year_max: number | null;
  visa_sponsorship: string | null;
};

/**
 * `size` listings spread evenly over the list, the same ones every time while
 * the listings are the same: a fixed sample, so CI scores can be compared.
 */
export function fixedSample<T>(listings: T[], size: number): T[] {
  if (listings.length <= size) return listings;
  return Array.from({ length: size }, (_, i) => listings[Math.floor((i * listings.length) / size)]);
}

/**
 * Whether the CI eval should end as skipped (a warning, a passing job) because the day's
 * request cap kept it from reading the sample: the cap was already used up before it
 * started, or the run hit the daily limit before answering every sampled listing.
 * Not a prompt problem, so not a failure. Anything else that stops it still fails.
 */
export function ciSkipped(input: { usedBefore: number; cap: number; stopReason: string | null; answered: number; sample: number }): boolean {
  return input.usedBefore >= input.cap || (input.stopReason === "daily_limit" && input.answered < input.sample);
}

/** The answer line for a listing: the fields, or empty fields with the error for a failed read. */
export function answerLine(promptVersion: string, listing: EvalListing, result: Extraction): AnswerLine {
  const fields = result.ok ? result.fields : NO_FIELDS;
  return {
    job_id: listing.jobId,
    prompt_version: promptVersion,
    provider: PROVIDER,
    model: MODEL,
    error: result.ok ? null : result.error,
    level: fields.level,
    role_family: fields.role_family,
    cities: fields.cities,
    languages_required: fields.languages_required,
    stack: fields.stack,
    grad_year_min: fields.grad_year_min,
    grad_year_max: fields.grad_year_max,
    visa_sponsorship: fields.visa_sponsorship,
  };
}

export type EvalPlan = {
  /** Every listing in the split. */
  listings: EvalListing[];
  /** Those still to read with this prompt and model, after `limit`. */
  todo: EvalListing[];
  /** Requests to this provider and model since the provider's day began, every run counted. */
  usedToday: number;
  cap: number;
};

/**
 * The listings not yet read with this prompt and model on their frozen
 * text. `answered` maps a listing's id to the description hash its stored
 * answer read. A failed read counts as read, as in production: it keeps
 * its error row and counts as wrong on every field.
 */
export function toRead<T extends { jobId: number; descriptionHash: string }>(listings: T[], answered: Map<number, string>): T[] {
  return listings.filter((listing) => answered.get(listing.jobId) !== listing.descriptionHash);
}

/**
 * For `npm run eval -- answers`: one stored answer per eval listing. An
 * eval run's answer (eval_answers) comes first; production's
 * (job_extractions) fills in the rest, which is where prompt v2's answers
 * are. Only answers read on the frozen text count. Returned sorted by id,
 * with how many listings have no answer and how many only have one that
 * read other text.
 */
export function mergeAnswers<T extends { job_id: number; description_hash: string | null }>(
  frozen: Map<number, string>,
  evalRows: T[],
  productionRows: T[],
): { kept: { row: T; from: "eval" | "production" }[]; noAnswer: number; otherText: number } {
  const picked = new Map<number, { row: T; from: "eval" | "production" }>();
  for (const [rows, from] of [[productionRows, "production"], [evalRows, "eval"]] as const) {
    for (const row of rows) {
      if (frozen.has(row.job_id) && row.description_hash === frozen.get(row.job_id)) picked.set(row.job_id, { row, from });
    }
  }
  const answered = new Set([...productionRows, ...evalRows].map((row) => row.job_id).filter((id) => frozen.has(id)));
  return {
    kept: [...picked.values()].sort((a, b) => a.row.job_id - b.row.job_id),
    noAnswer: frozen.size - answered.size,
    otherText: [...answered].filter((id) => !picked.has(id)).length,
  };
}

/** What a run would read, without reading anything: for `--dry-run`, and the first step of a run. */
export async function planEval(db: SupabaseClient, options: EvalOptions): Promise<EvalPlan> {
  const listings = await loadEvalListings(db, options.split);
  const answered = await answeredHashes(db, options.promptVersion);
  const todo = options.sample
    ? fixedSample(listings, options.sample)
    : toRead(listings, answered).slice(0, options.limit ?? listings.length);
  const usedToday = await requestsSince(db, startOfProviderDay(new Date(), DAILY_RESET_TIME_ZONE));
  return { listings, todo, usedToday, cap: options.cap ?? EVAL_REQUESTS_PER_DAY };
}

/**
 * Reads the split's listings that have no answer yet with this prompt and
 * model. Returns null, having made no request, when another run is still
 * going, when nothing is left to read, or when the day's cap is used up.
 */
export async function runEval(db: SupabaseClient, options: EvalOptions): Promise<ExtractSummary | null> {
  const log = options.log ?? (() => {});
  // As in production: every stored answer must stay traceable to the exact prompt text.
  const problem = frozenProblem(options.promptVersion);
  if (problem) throw new Error(problem);
  const prompt = loadPrompt(options.promptVersion);

  const going = await runGoing(db);
  if (going) {
    log(`Run ${going.id} (${going.trigger}) is still going; not starting another.`);
    return null;
  }
  const plan = await planEval(db, options);
  log(
    `${options.split} set: ${plan.todo.length} of ${plan.listings.length} listings to read with prompt ${options.promptVersion}; ` +
      `${plan.usedToday} requests used today, this run stops at ${plan.cap}`,
  );
  if (plan.todo.length === 0) return null;
  if (plan.usedToday >= plan.cap) {
    log("The day's eval requests are used up: run again after the daily reset (09:00 in Spain in winter).");
    return null;
  }

  const { llm, usage } = createCountingLlm();
  const limiter = new Limiter({
    requestsPerMinute: REQUESTS_PER_MINUTE,
    requestsPerDay: plan.cap,
    usedToday: plan.usedToday,
    deadline: Infinity,
    log,
  });
  // No execution ID: only the scheduler sends one, so the insert can't come back as a repeat.
  const runId = await startRun(db, "eval", null, options.promptVersion);
  if (runId === null) throw new Error("the eval run couldn't be logged");
  const summary: ExtractSummary = {
    runId,
    toRead: plan.todo.length,
    jobsDone: 0,
    jobsFailed: 0,
    jobsPostponed: 0,
    requests: 0,
    usage: NO_USAGE,
    costUsd: 0,
    listCostUsd: 0,
    stopReason: null,
    rateLimits: limiter.rateLimits,
  };
  const update = () => {
    summary.requests = limiter.requests;
    summary.usage = usage();
    summary.costUsd = costUsd(summary.usage, PRICES, FREE_TIER);
    summary.listCostUsd = listCostUsd(summary.usage, PRICES);
  };

  try {
    for (const listing of plan.todo) {
      try {
        const result = await extractJob(listing, { llm, limiter, prompt });
        if (options.onAnswer) options.onAnswer(answerLine(options.promptVersion, listing, result));
        else await saveEvalAnswer(db, runId, options.promptVersion, listing, result);
        if (result.ok) summary.jobsDone++;
        else summary.jobsFailed++;
        log(`  ${listing.jobId}${options.onAnswer ? "" : ` ${listing.title}`} → ${result.ok ? `${result.fields.level}, ${result.fields.role_family}` : `failed: ${result.error}`}`);
      } catch (err) {
        if (err instanceof DailyLimitReached) {
          summary.stopReason = "daily_limit";
          break;
        }
        if (err instanceof RateLimitError) {
          summary.stopReason = "rate_limit";
          break;
        }
        if (err instanceof TransientError) {
          // Not the listing's fault: no row, so the next run tries it again.
          summary.jobsPostponed++;
          log(`  ${listing.jobId}${options.onAnswer ? "" : ` ${listing.title}`} → postponed: ${err.message}`);
          continue;
        }
        throw err;
      } finally {
        update();
        // A failed progress write mustn't hide the listing's own error; the final write still reports.
        await updateRun(db, summary, null).catch(() => {});
      }
    }
    update();
    await updateRun(db, summary, null, true);
    return summary;
  } catch (err) {
    update();
    await updateRun(db, summary, shortMessage(err), true).catch(() => {});
    throw err;
  }
}

/** The split's frozen listings, as the model is told them, by id. */
async function loadEvalListings(db: SupabaseClient, split: Split): Promise<EvalListing[]> {
  type Row = {
    job_id: number;
    title: string;
    company: string;
    location: string | null;
    countries: string[];
    employment_type: string | null;
    department: string | null;
    posted_at: string | null;
    description: string;
    description_hash: string;
  };
  const rows = await readAll<Row>("reading eval_listings", (from, to) =>
    db
      .from("eval_listings")
      .select("job_id, title, company, location, countries, employment_type, department, posted_at, description, description_hash")
      .eq("split", split)
      .order("job_id")
      .range(from, to),
  );
  if (rows.length === 0) throw new Error("eval_listings has no listings in that set: run `npm run eval -- sample` first");
  return rows.map((row) => ({
    jobId: row.job_id,
    title: row.title,
    company: row.company,
    location: row.location,
    countries: row.countries,
    employmentType: row.employment_type,
    department: row.department,
    postedAt: row.posted_at,
    description: row.description,
    descriptionHash: row.description_hash,
  }));
}

/**
 * Listing id → the description hash its stored answer read, for this prompt
 * and model: eval answers, and production's own (job_extractions). The
 * second matters when this prompt is production's and has only read part of
 * the jobs so far: a listing production answered on this text isn't read again.
 */
async function answeredHashes(db: SupabaseClient, promptVersion: string): Promise<Map<number, string>> {
  const answered = new Map<number, string>();
  const tables = ["job_extractions", "eval_answers"] as const; // eval last: its row wins
  for (const table of tables) {
    const rows = await readAll<{ job_id: number; description_hash: string | null }>(`reading ${table}`, (from, to) =>
      db
        .from(table)
        .select("job_id, description_hash")
        .eq("prompt_version", promptVersion)
        .eq("provider", PROVIDER)
        .eq("model", MODEL)
        .order("job_id")
        .range(from, to),
    );
    for (const row of rows) if (row.description_hash) answered.set(row.job_id, row.description_hash);
  }
  return answered;
}

/** Stores one listing's answer, or why there's none. Reading it again replaces the row. */
async function saveEvalAnswer(
  db: SupabaseClient,
  runId: number,
  promptVersion: string,
  listing: EvalListing,
  result: Extraction,
): Promise<void> {
  const answer: Record<string, unknown> = result.ok ? { ...result.fields, error: null } : { ...NO_FIELDS, error: result.error };
  const row = {
    job_id: listing.jobId,
    prompt_version: promptVersion,
    provider: PROVIDER,
    model: MODEL,
    run_id: runId,
    description_hash: listing.descriptionHash,
    extracted_at: new Date().toISOString(),
    ...answer,
    input_tokens: result.usage.inputTokens,
    output_tokens: result.usage.outputTokens,
    thinking_tokens: result.usage.thinkingTokens,
    cost_usd: costUsd(result.usage, PRICES, FREE_TIER),
    list_cost_usd: listCostUsd(result.usage, PRICES),
  };
  const { error } = await db.from("eval_answers").upsert(row, { onConflict: "job_id,prompt_version,provider,model" });
  throwIf(error, `saving the eval answer for listing ${listing.jobId}`);
}
