/**
 * One extraction run (build plan step 4): finds the jobs the keyword
 * screen passes that haven't been read yet (candidates.ts), reads each
 * with the model (extract.ts) and stores the answer in job_extractions.
 * The run itself, with its requests, tokens and cost, is logged in
 * extraction_runs (CLAUDE.md: log token use and cost on every run).
 *
 * A run stops early, cleanly, when the provider's daily limit is used up,
 * when rate limits keep coming, or when its time runs out: it stops
 * starting new jobs after `budgetMs`, and with `hardLimitMs` no wait or
 * request runs past that. Jobs it didn't reach have no row, so the next
 * run picks them up.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireEnv } from "../env";
import { chunks, throwIf } from "../crawler/store";
import { findCandidates } from "./candidates";
import {
  DAILY_RESET_TIME_ZONE,
  FREE_TIER,
  MODEL,
  PRICES,
  PROMPT_VERSION,
  PROVIDER,
  REQUESTS_PER_DAY,
  REQUESTS_PER_MINUTE,
  THINKING_LEVEL,
} from "./config";
import { costUsd, listCostUsd } from "./cost";
import { extractJob, type Extraction, type Listing } from "./extract";
import { addUsage, NO_USAGE, RateLimitError, TransientError, type Llm, type Usage } from "./llm";
import { createGeminiLlm } from "./llm-gemini";
import { frozenProblem, loadPrompt } from "./prompts";
import { DailyLimitReached, Limiter, OutOfTime, startOfProviderDay } from "./rate-limit";

export type StopReason = "daily_limit" | "rate_limit" | "time_limit";

/** Who started a run: the schedule, `npm run extract`, or `npm run eval -- run` (lib/eval/run.ts). */
export type RunTrigger = "schedule" | "manual" | "eval";

export type ExtractOptions = {
  trigger: "schedule" | "manual";
  /** The scheduler's ID for this run. A run whose ID is already logged does nothing. */
  executionId?: string;
  /** Read at most this many jobs. */
  limit?: number;
  /** Stop starting new jobs this many milliseconds after the run starts. */
  budgetMs?: number;
  /**
   * No wait or request may run past this many milliseconds after the run
   * starts: the job in progress is left for the next run. For the
   * scheduled function, which Vercel stops at 300 s. Leave it out for no limit.
   */
  hardLimitMs?: number;
  /** Where progress lines go (the terminal, or the function's log). */
  log?: (line: string) => void;
};

export type ExtractSummary = {
  runId: number;
  /** Jobs the screen passed that weren't read yet with this prompt and model. */
  toRead: number;
  jobsDone: number;
  jobsFailed: number;
  /** Jobs left for the next run after a server error or timeout. */
  jobsPostponed: number;
  requests: number;
  usage: Usage;
  costUsd: number;
  listCostUsd: number;
  stopReason: StopReason | null;
  /** Every 429 the provider sent: which limit, its value, how long to wait. */
  rateLimits: RateLimitError[];
};

/** Jobs whose text is loaded from the database at a time. */
const LISTINGS_PER_QUERY = 50;

/**
 * A run that hasn't finished counts as still going if it wrote its counts
 * this recently. It writes after every job; a scheduled run's jobs all end
 * within its 270 s limit. A crashed or stopped run (Ctrl-C) stops counting
 * as going after this long.
 */
const RUN_ALIVE_MS = 6 * 60_000;

/** The model named in config.ts, with its API key. The key is read here and never printed. */
export function createLlm(): Llm {
  switch (PROVIDER) {
    case "gemini":
      return createGeminiLlm({ apiKey: requireEnv("GEMINI_API_KEY"), model: MODEL, thinkingLevel: THINKING_LEVEL });
    default:
      throw new Error(`unknown provider "${PROVIDER}" in lib/extract/config.ts`);
  }
}

/**
 * The model, with every reply's tokens added up, including tries that
 * later fail: `usage()` is the run's total so far.
 */
export function createCountingLlm(): { llm: Llm; usage: () => Usage } {
  let total = NO_USAGE;
  const model = createLlm();
  const llm: Llm = {
    ...model,
    async generateJson(request, call) {
      const reply = await model.generateJson(request, call);
      total = addUsage(total, reply.usage);
      return reply;
    },
  };
  return { llm, usage: () => total };
}

/**
 * Returns null, having done nothing, when another run is still going (two
 * at once would read the same jobs and share the per-minute limit) or when
 * the scheduler delivers a run that already ran.
 */
export async function runExtraction(db: SupabaseClient, options: ExtractOptions): Promise<ExtractSummary | null> {
  const started = Date.now();
  const log = options.log ?? (() => {});
  // A real run must use a frozen prompt: stored answers have to stay traceable to the exact text.
  const problem = frozenProblem(PROMPT_VERSION);
  if (problem) throw new Error(problem);
  const prompt = loadPrompt(PROMPT_VERSION);

  const going = await runGoing(db);
  if (going) {
    log(`Run ${going.id} (${going.trigger}) is still going; not starting another.`);
    return null;
  }

  const { llm, usage } = createCountingLlm();

  // The screen has no time limit of its own, but its time counts towards hardLimitMs. It grows with the jobs table.
  const screenStarted = Date.now();
  const { candidates } = await findCandidates(db, { promptVersion: PROMPT_VERSION, provider: PROVIDER, model: MODEL });
  const screenSeconds = ((Date.now() - screenStarted) / 1000).toFixed(1);
  const todo = candidates.slice(0, options.limit ?? candidates.length);
  const usedToday = await requestsSince(db, startOfProviderDay(new Date(), DAILY_RESET_TIME_ZONE));
  const limiter = new Limiter({
    requestsPerMinute: REQUESTS_PER_MINUTE,
    requestsPerDay: REQUESTS_PER_DAY,
    usedToday,
    deadline: started + (options.hardLimitMs ?? Infinity),
    log,
  });
  log(
    `${todo.length} of ${candidates.length} jobs to read (screen took ${screenSeconds} s); ` +
      `${usedToday} of ${REQUESTS_PER_DAY} requests already used today`,
  );

  const runId = await startRun(db, options.trigger, options.executionId ?? null);
  if (runId === null) {
    log(`Run ${options.executionId} already ran; nothing to do.`);
    return null;
  }
  const summary: ExtractSummary = {
    runId,
    toRead: candidates.length,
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
  const stopStarting = started + (options.budgetMs ?? Infinity);

  try {
    reading: for (const batch of chunks(todo, LISTINGS_PER_QUERY)) {
      const listings = await loadListings(
        db,
        batch.map((job) => job.id),
      );
      for (const job of batch) {
        if (Date.now() > stopStarting) {
          summary.stopReason = "time_limit";
          break reading;
        }
        const listing = listings.get(job.id);
        if (!listing) continue; // closed or removed since the screen ran
        try {
          const result = await extractJob(listing, { llm, limiter, prompt });
          await saveExtraction(db, runId, job.id, listing.descriptionHash, result);
          if (result.ok) summary.jobsDone++;
          else summary.jobsFailed++;
          log(`  ${job.id} ${listing.title} → ${result.ok ? `${result.fields.level}, ${result.fields.role_family}` : `failed: ${result.error}`}`);
        } catch (err) {
          if (err instanceof DailyLimitReached) {
            summary.stopReason = "daily_limit";
            break reading;
          }
          if (err instanceof RateLimitError) {
            summary.stopReason = "rate_limit";
            break reading;
          }
          if (err instanceof OutOfTime) {
            // The hard limit: this job gets no row, so the next run reads it.
            summary.stopReason = "time_limit";
            summary.jobsPostponed++;
            log(`  ${job.id} ${listing.title} → postponed: ${err.message}`);
            break reading;
          }
          if (err instanceof TransientError) {
            // Not the job's fault: no row, so the next run tries it again.
            summary.jobsPostponed++;
            log(`  ${job.id} ${listing.title} → postponed: ${err.message}`);
            continue;
          }
          throw err;
        } finally {
          update();
          // A failed progress write mustn't hide the job's own error; the final write still reports.
          await updateRun(db, summary, null).catch(() => {});
        }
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

/** The jobs' text for the model, by id. Jobs closed since the screen ran are left out. */
async function loadListings(db: SupabaseClient, ids: number[]): Promise<Map<number, Listing & { descriptionHash: string | null }>> {
  const { data, error } = await db
    .from("jobs")
    .select("id, title, location, countries, employment_type, department, posted_at, description, description_hash, companies(name)")
    .in("id", ids)
    .is("closed_at", null);
  throwIf(error, "reading job descriptions");
  type Row = {
    id: number;
    title: string;
    location: string | null;
    countries: string[];
    employment_type: string | null;
    department: string | null;
    posted_at: string | null;
    description: string | null;
    description_hash: string | null;
    companies: { name: string } | null;
  };
  return new Map(
    (data as unknown as Row[]).map((row) => [
      row.id,
      {
        title: row.title,
        company: row.companies?.name ?? "",
        location: row.location,
        countries: row.countries,
        employmentType: row.employment_type,
        department: row.department,
        postedAt: row.posted_at,
        description: row.description,
        descriptionHash: row.description_hash,
      },
    ]),
  );
}

/** A failed answer still overwrites every field, so an older answer for the job can't linger next to the error. */
export const NO_FIELDS = {
  level: null,
  role_family: null,
  cities: [],
  work_mode: null,
  grad_year_min: null,
  grad_year_max: null,
  languages_required: [],
  duration_months: null,
  start_date: null,
  visa_sponsorship: null,
  student_agreement: null,
  deadline: null,
  salary_min: null,
  salary_max: null,
  salary_currency: null,
  salary_period: null,
  stack: [],
};

/**
 * Stores one job's answer, or why there's none. A job read again (its
 * description changed) replaces its row for this prompt and model.
 */
async function saveExtraction(
  db: SupabaseClient,
  runId: number,
  jobId: number,
  descriptionHash: string | null,
  result: Extraction,
): Promise<void> {
  const answer: Record<string, unknown> = result.ok
    ? { ...result.fields, error: null }
    : { ...NO_FIELDS, error: result.error };
  const row = {
    job_id: jobId,
    prompt_version: PROMPT_VERSION,
    provider: PROVIDER,
    model: MODEL,
    run_id: runId,
    description_hash: descriptionHash,
    extracted_at: new Date().toISOString(),
    ...answer,
    input_tokens: result.usage.inputTokens,
    output_tokens: result.usage.outputTokens,
    thinking_tokens: result.usage.thinkingTokens,
    cost_usd: costUsd(result.usage, PRICES, FREE_TIER),
    list_cost_usd: listCostUsd(result.usage, PRICES),
  };
  const { error } = await db.from("job_extractions").upsert(row, { onConflict: "job_id,prompt_version,provider,model" });
  throwIf(error, `saving the extraction for job ${jobId}`);
}

/** Requests to this provider and model since `since`, from earlier runs' logs (eval runs included). */
export async function requestsSince(db: SupabaseClient, since: Date): Promise<number> {
  const { data, error } = await db
    .from("extraction_runs")
    .select("requests")
    .eq("provider", PROVIDER)
    .eq("model", MODEL)
    .gte("started_at", since.toISOString());
  throwIf(error, "reading today's requests");
  return (data as { requests: number }[]).reduce((sum, run) => sum + run.requests, 0);
}

/** The newest run that hasn't finished and wrote its counts in the last RUN_ALIVE_MS, if any. */
export async function runGoing(db: SupabaseClient): Promise<{ id: number; trigger: string } | null> {
  const { data, error } = await db
    .from("extraction_runs")
    .select("id, trigger")
    .is("finished_at", null)
    .gte("updated_at", new Date(Date.now() - RUN_ALIVE_MS).toISOString())
    .order("id", { ascending: false })
    .limit(1);
  throwIf(error, "checking for a run still going");
  return (data as { id: number; trigger: string }[])[0] ?? null;
}

/** Logs the run's start. Null if this execution ID is already logged: the scheduler delivered the run twice. */
export async function startRun(
  db: SupabaseClient,
  trigger: RunTrigger,
  executionId: string | null,
  promptVersion: string = PROMPT_VERSION,
): Promise<number | null> {
  const { data, error } = await db
    .from("extraction_runs")
    .insert({ trigger, execution_id: executionId, provider: PROVIDER, model: MODEL, prompt_version: promptVersion })
    .select("id")
    .single();
  // 23505 is Postgres's "unique violation": execution_id is unique.
  if (error?.code === "23505") return null;
  throwIf(error, "logging the start of the run");
  return (data as { id: number }).id;
}

/**
 * Writes the run's counts so far. Called after every job, so the requests
 * and cost are logged even if the process dies mid-run, and a run that
 * starts meanwhile counts them towards the daily limit and sees this one
 * is still going (updated_at).
 */
export async function updateRun(db: SupabaseClient, summary: ExtractSummary, error: string | null, finished = false) {
  const { error: writeError } = await db
    .from("extraction_runs")
    .update({
      updated_at: new Date().toISOString(),
      jobs_done: summary.jobsDone,
      jobs_failed: summary.jobsFailed,
      requests: summary.requests,
      input_tokens: summary.usage.inputTokens,
      output_tokens: summary.usage.outputTokens,
      thinking_tokens: summary.usage.thinkingTokens,
      cost_usd: summary.costUsd,
      list_cost_usd: summary.listCostUsd,
      stop_reason: summary.stopReason,
      error,
      ...(finished ? { finished_at: new Date().toISOString() } : {}),
    })
    .eq("id", summary.runId);
  throwIf(writeError, "logging the run's counts");
}

/** An error as one short line. */
export function shortMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.length > 300 ? `${message.slice(0, 300)}…` : message;
}
