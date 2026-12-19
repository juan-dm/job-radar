/**
 * The evals (build plan step 5), run from your own machine.
 *
 * Run: npm run eval -- sample --dry-run          (which listings it would pick; writes nothing)
 *      npm run eval -- sample --dry-run --list   (the same, with each listing's title)
 *      npm run eval -- sample                    (pick them and freeze their text in eval_listings)
 *      npm run eval -- sample --replace          (delete the sample and pick again: only before labelling starts)
 *      npm run eval -- sample --extra dev2 --pool-prompt v2 [--dry-run] [--list]
 *                                                (add a second dev set of about 50 new listings, drawn from the jobs
 *                                                 prompt v2 read; touches nothing already in eval_listings)
 *      npm run eval -- export                    (write the frozen listings to evals/data/listings.jsonl for label.py)
 *      npm run eval -- answers                   (write the stored answers for those listings, for label.py --review)
 *      npm run eval -- answers --prompt v3       (the same for another prompt version, for score.py)
 *      npm run eval -- run --prompt v3 --split dev --dry-run   (what a run would read; no requests)
 *      npm run eval -- run --prompt v3 --split dev [--limit N] (read them with the model, then write the answers)
 *      npm run eval -- run --ci --out evals/data/answers-ci.jsonl
 *                                                (the GitHub Action's check: a fixed sample of 20 dev listings read
 *                                                 with production's prompt; nothing goes to eval_answers, the answers
 *                                                 go to --out for `score.py --answers ... --sample`)
 *
 * The pool is every open job in our 5 countries that the current prompt
 * and model (lib/extract/config.ts) have read on the text it has now, so
 * the first scores need no new requests to the model. Which listings and
 * why: lib/eval/sample.ts and docs/decisions.md, "Evals".
 *
 * `run` reads the frozen listings with a prompt version (lib/eval/run.ts),
 * stores the answers in eval_answers and stops at 350 requests used that
 * day. Use the test set only for a version that ships.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local, and
 * GEMINI_API_KEY for `run`. The keys are only read here, never printed.
 */
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { loadEnvFile } from "node:process";
import { parseArgs } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chunks, readAll, throwIf } from "../lib/crawler/store";
import { CI_REQUESTS_PER_DAY, CI_SAMPLE_SIZE, ciSkipped, mergeAnswers, planEval, runEval, type AnswerLine, type Split } from "../lib/eval/run";
import { guessLanguage, pickExtra, pickSample, COUNTRIES, LANGUAGES, PER_COMPANY, type Language, type Picked } from "../lib/eval/sample";
import { MODEL, PROMPT_VERSION, PROVIDER } from "../lib/extract/config";
import { listingText } from "../lib/extract/extract";
import { frozenProblem } from "../lib/extract/prompts";
import { createAdminClient } from "../lib/supabase-admin";

/** A job as eval_listings stores it: what the model is told, and the hash of its description. */
type JobText = {
  id: number;
  company_id: number;
  title: string;
  company: string;
  location: string | null;
  countries: string[];
  employment_type: string | null;
  department: string | null;
  posted_at: string | null;
  description: string;
  description_hash: string;
  language: Language;
};

type Pool = {
  jobs: JobText[];
  /** Read by this prompt and model, but left out of the pool, by reason. */
  leftOut: { closed: number; noCountry: number; noDescription: number; textChanged: number };
};

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean" },
      list: { type: "boolean" },
      replace: { type: "boolean" },
      extra: { type: "string" },
      "pool-prompt": { type: "string" },
      prompt: { type: "string" },
      split: { type: "string" },
      limit: { type: "string" },
      ci: { type: "boolean" },
      out: { type: "string" },
    },
  });
  const command = positionals[0];
  if (command !== "sample" && command !== "export" && command !== "answers" && command !== "run") {
    throw new Error(
      "Usage: npm run eval -- sample [--dry-run] [--list] [--replace]  |  npm run eval -- export  |  " +
        "npm run eval -- answers [--prompt v3]  |  npm run eval -- run --prompt v3 --split dev|dev2|test [--limit N] [--dry-run]",
    );
  }

  // On your machine the keys are in .env.local; in the GitHub Action they are already environment variables.
  if (existsSync(".env.local")) loadEnvFile(".env.local");
  const db = createAdminClient();
  if (command === "export") {
    await exportListings(db);
    return;
  }
  if (command === "answers") {
    await exportAnswers(db, values.prompt ?? PROMPT_VERSION);
    return;
  }
  if (command === "run") {
    await evalRun(db, values);
    return;
  }
  if (values.extra !== undefined) {
    await sampleExtra(db, values);
    return;
  }
  const pool = await loadPool(db, PROMPT_VERSION);
  const sample = pickSample(
    pool.jobs.map((job) => ({
      ...job,
      // The company's id, not its name: two companies could share a name.
      company: String(job.company_id),
      sameTextKey: `${job.company_id}\n${job.description_hash}`,
    })),
  );
  const byId = new Map(pool.jobs.map((job) => [job.id, job]));
  report(pool, sample, byId, values.list ?? false);

  if (values["dry-run"]) {
    console.log("\nDry run: nothing written.");
    return;
  }
  await save(db, sample, byId, values.replace ?? false);
}

/**
 * Open jobs in our countries that this prompt and model read on the text
 * they have now. Starts from job_extractions (a few hundred rows), so only
 * those jobs' descriptions are downloaded.
 *
 * A failed read (a row with an error, like job 6014 on 18 Dec) stays in
 * the pool on purpose: production fails on it too, so the scores count it
 * as a wrong answer rather than hiding it.
 */
async function loadPool(db: SupabaseClient, promptVersion: string): Promise<Pool> {
  const read = await readAll<{ job_id: number; description_hash: string | null }>("reading job_extractions", (from, to) =>
    db
      .from("job_extractions")
      .select("job_id, description_hash")
      .eq("prompt_version", promptVersion)
      .eq("provider", PROVIDER)
      .eq("model", MODEL)
      .order("job_id")
      .range(from, to),
  );
  const readHash = new Map(read.map((row) => [row.job_id, row.description_hash]));

  type Row = Omit<JobText, "company" | "language" | "description" | "description_hash"> & {
    description: string | null;
    description_hash: string | null;
    closed_at: string | null;
    companies: { name: string } | null;
  };
  const rows: Row[] = [];
  for (const piece of chunks([...readHash.keys()])) {
    const { data, error } = await db
      .from("jobs")
      .select(
        "id, company_id, title, location, countries, employment_type, department, posted_at, description, description_hash, closed_at, companies(name)",
      )
      .in("id", piece);
    throwIf(error, "reading jobs");
    rows.push(...(data as unknown as Row[]));
  }

  const pool: Pool = { jobs: [], leftOut: { closed: 0, noCountry: 0, noDescription: 0, textChanged: 0 } };
  for (const row of rows) {
    if (row.closed_at !== null) pool.leftOut.closed++;
    else if (row.countries.length === 0) pool.leftOut.noCountry++;
    else if (!row.description || row.description_hash === null) pool.leftOut.noDescription++;
    else if (readHash.get(row.id) !== row.description_hash) pool.leftOut.textChanged++;
    else {
      pool.jobs.push({
        id: row.id,
        company_id: row.company_id,
        title: row.title,
        company: row.companies?.name ?? "",
        location: row.location,
        countries: row.countries,
        employment_type: row.employment_type,
        department: row.department,
        posted_at: row.posted_at,
        description: row.description,
        description_hash: row.description_hash,
        language: guessLanguage(row.description),
      });
    }
  }
  return pool;
}

function report(pool: Pool, sample: Picked[], byId: Map<number, JobText>, list: boolean) {
  const { closed, noCountry, noDescription, textChanged } = pool.leftOut;
  console.log(`${PROVIDER} ${MODEL}, prompt ${PROMPT_VERSION}.`);
  console.log(
    `Pool: ${pool.jobs.length} open jobs in our countries read on their current text ` +
      `(left out: ${closed} closed, ${noCountry} no longer in our countries, ${noDescription} without a description, ` +
      `${textChanged} read on older text).`,
  );
  console.log(
    `Picked: ${sample.length}. Listings with the same text at the same company count once, ` +
      `and a company has at most ${PER_COMPANY} in a country (lib/eval/sample.ts).\n`,
  );
  console.log("country  listings  dev  test  languages (guessed)");
  for (const country of COUNTRIES) {
    const picked = sample.filter((job) => job.country === country);
    const dev = picked.filter((job) => job.split === "dev").length;
    const languages = LANGUAGES.map((language) => [language, picked.filter((job) => job.language === language).length] as const)
      .filter(([, count]) => count > 0)
      .map(([language, count]) => `${language} ${count}`)
      .join(", ");
    console.log(
      `${country.padEnd(9)}${String(picked.length).padEnd(10)}${String(dev).padEnd(5)}${String(picked.length - dev).padEnd(6)}${languages}`,
    );
  }

  const byCompany = new Map<string, Picked[]>();
  for (const job of sample) {
    const company = byId.get(job.id)?.company ?? "";
    byCompany.set(company, [...(byCompany.get(company) ?? []), job]);
  }
  const top = [...byCompany].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, 5);
  console.log(`\nCompanies: ${byCompany.size}. Most listings:`);
  for (const [company, jobs] of top) {
    const where = COUNTRIES.map((country) => [country, jobs.filter((job) => job.country === country).length] as const)
      .filter(([, count]) => count > 0)
      .map(([country, count]) => `${country} ${count}`)
      .join(", ");
    console.log(`  ${company}: ${jobs.length} (${where})`);
  }

  const lengths = sample.map((job) => byId.get(job.id)?.description.length ?? 0).sort((a, b) => a - b);
  const median = lengths[Math.floor(lengths.length / 2)] ?? 0;
  console.log(
    `\nDescription length: median ${median.toLocaleString("en-GB")} characters, ` +
      `longest ${(lengths.at(-1) ?? 0).toLocaleString("en-GB")}.`,
  );

  if (list) {
    console.log("");
    for (const job of sample) {
      const text = byId.get(job.id);
      console.log(`${job.id}  ${job.country} ${job.language} ${job.split.padEnd(4)}  ${text?.company} | ${text?.title}`);
    }
  }
}

/** One eval_listings row: the job's text as the model is told it, frozen with its hash. */
function listingRow(picked: Picked, byId: Map<number, JobText>) {
  const job = byId.get(picked.id);
  if (!job) throw new Error(`job ${picked.id} is in the sample but not in the pool`);
  return {
    job_id: job.id,
    split: picked.split,
    country: picked.country,
    language_guess: picked.language,
    title: job.title,
    company: job.company,
    location: job.location,
    countries: job.countries,
    employment_type: job.employment_type,
    department: job.department,
    posted_at: job.posted_at,
    description: job.description,
    description_hash: job.description_hash,
    sampled_at: new Date().toISOString(),
  };
}

/**
 * `sample --extra dev2 --pool-prompt v2`: adds the second dev set. The pool
 * is the jobs an earlier prompt read (production's own is still catching
 * up after a switch). Nothing already in eval_listings is picked or
 * changed: rows are only added, so this needs no --replace.
 */
async function sampleExtra(db: SupabaseClient, values: { extra?: string; "pool-prompt"?: string; list?: boolean; "dry-run"?: boolean }) {
  if (values.extra !== "dev2") throw new Error('--extra takes "dev2"');
  const poolPrompt = values["pool-prompt"];
  if (!poolPrompt) throw new Error("--extra needs --pool-prompt, e.g. --pool-prompt v2 (the prompt whose answers define the pool)");
  const have = await readAll<{ job_id: number; split: string }>("reading eval_listings", (from, to) =>
    db.from("eval_listings").select("job_id, split").order("job_id").range(from, to),
  );
  if (have.some((row) => row.split === "dev2")) throw new Error("eval_listings already has a dev2 set; it is made once");

  // Same company and text as a listing already in the eval set, whether that
  // job's text is the frozen one or has changed since, and even if it closed.
  const known = await readAll<{ job_id: number; description_hash: string; jobs: { company_id: number; description_hash: string | null } | null }>(
    "reading eval_listings' jobs",
    (from, to) =>
      db.from("eval_listings").select("job_id, description_hash, jobs(company_id, description_hash)").order("job_id").range(from, to),
  );
  const excludeTexts = new Set<string>();
  for (const row of known) {
    if (!row.jobs) continue;
    excludeTexts.add(`${row.jobs.company_id}\n${row.description_hash}`);
    if (row.jobs.description_hash) excludeTexts.add(`${row.jobs.company_id}\n${row.jobs.description_hash}`);
  }

  const pool = await loadPool(db, poolPrompt);
  const sample = pickExtra(
    pool.jobs.map((job) => ({ ...job, company: String(job.company_id), sameTextKey: `${job.company_id}\n${job.description_hash}` })),
    new Set(have.map((row) => row.job_id)),
    excludeTexts,
  );
  const byId = new Map(pool.jobs.map((job) => [job.id, job]));
  console.log(`${PROVIDER} ${MODEL}, pool from prompt ${poolPrompt}: ${pool.jobs.length} open jobs read on their current text.`);
  console.log(`${have.length} listings are in eval_listings already and can't be picked. Picked for dev2: ${sample.length}.\n`);
  console.log("country  picked  languages (guessed)");
  for (const country of COUNTRIES) {
    const picked = sample.filter((job) => job.country === country);
    const languages = LANGUAGES.map((language) => [language, picked.filter((job) => job.language === language).length] as const)
      .filter(([, count]) => count > 0)
      .map(([language, count]) => `${language} ${count}`)
      .join(", ");
    console.log(`${country.padEnd(7)}  ${String(picked.length).padStart(6)}  ${languages}`);
    if (values.list) for (const job of picked) console.log(`           ${job.id} ${byId.get(job.id)?.company} | ${byId.get(job.id)?.title}`);
  }
  if (values["dry-run"]) {
    console.log("\nDry run: nothing written.");
    return;
  }
  const rows = sample.map((picked) => listingRow(picked, byId));
  for (const piece of chunks(rows, 50)) {
    const { error } = await db.from("eval_listings").insert(piece);
    throwIf(error, "saving the dev2 set");
  }
  console.log(`\nSaved ${rows.length} listings in eval_listings as dev2.`);
}

/**
 * Freezes the sample in eval_listings. Refuses to touch an existing one
 * unless asked. With --replace, the new rows are written first (upsert on
 * job_id) and only then are the old rows outside the new sample deleted,
 * so a failure part-way never leaves the table empty: run it again.
 */
async function save(db: SupabaseClient, sample: Picked[], byId: Map<number, JobText>, replace: boolean) {
  const { count, error } = await db.from("eval_listings").select("job_id", { count: "exact", head: true });
  throwIf(error, "counting eval_listings");
  const existing = count ?? 0;
  if (replace) {
    const { count: later, error: laterError } = await db
      .from("eval_listings")
      .select("job_id", { count: "exact", head: true })
      .eq("split", "dev2");
    throwIf(laterError, "counting dev2 listings");
    if ((later ?? 0) > 0) throw new Error("--replace would delete the dev2 set, which is added after the first sample and is labelled: it only works before labelling starts");
  }
  if (existing > 0 && !replace) {
    throw new Error(
      `eval_listings already has ${existing} listings. --replace swaps in a new sample: ` +
        "only before labelling starts, since labels are keyed by job id.",
    );
  }

  const rows = sample.map((picked) => listingRow(picked, byId));
  for (const piece of chunks(rows, 50)) {
    const { error: writeError } = await db.from("eval_listings").upsert(piece, { onConflict: "job_id" });
    throwIf(writeError, "saving the sample");
  }

  if (existing > 0) {
    const keep = new Set(rows.map((row) => row.job_id));
    const old = await readAll<{ job_id: number }>("reading the old sample", (from, to) =>
      db.from("eval_listings").select("job_id").order("job_id").range(from, to),
    );
    const drop = old.map((row) => row.job_id).filter((id) => !keep.has(id));
    for (const piece of chunks(drop)) {
      const { error: deleteError } = await db.from("eval_listings").delete().in("job_id", piece);
      throwIf(deleteError, "deleting the old sample");
    }
    console.log(`Replaced the old sample (${existing} listings; ${drop.length} of them not in the new one).`);
  }
  console.log(`Saved ${rows.length} listings in eval_listings.`);
}

/** Where `export` writes the listings for evals/label.py. Gitignored: companies wrote the text. */
const LISTINGS_FILE = "evals/data/listings.jsonl";

/**
 * Writes the frozen listings to LISTINGS_FILE, one JSON object per line:
 * dev set first, then by country and id. `text` is exactly what the model
 * is sent (listingText: the labelled lines, the description, emails and
 * phone numbers removed), so the labels are made from the same text the
 * model read.
 */
async function exportListings(db: SupabaseClient) {
  type Row = {
    job_id: number;
    split: "dev" | "dev2" | "test";
    country: (typeof COUNTRIES)[number];
    language_guess: Language;
    title: string;
    company: string;
    location: string | null;
    countries: string[];
    employment_type: string | null;
    department: string | null;
    posted_at: string | null;
    description: string;
  };
  const rows = await readAll<Row>("reading eval_listings", (from, to) =>
    db
      .from("eval_listings")
      .select(
        "job_id, split, country, language_guess, title, company, location, countries, employment_type, department, posted_at, description",
      )
      .order("job_id")
      .range(from, to),
  );
  if (rows.length === 0) throw new Error("eval_listings is empty: run `npm run eval -- sample` first");

  const order = (row: Row) => [["dev", "dev2", "test"].indexOf(row.split), COUNTRIES.indexOf(row.country), row.job_id];
  rows.sort((a, b) => {
    const [x, y] = [order(a), order(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  const lines = rows.map((row) =>
    JSON.stringify({
      job_id: row.job_id,
      split: row.split,
      country: row.country,
      language_guess: row.language_guess,
      company: row.company,
      title: row.title,
      text: listingText({
        title: row.title,
        company: row.company,
        location: row.location,
        countries: row.countries,
        employmentType: row.employment_type,
        department: row.department,
        postedAt: row.posted_at,
        description: row.description,
      }),
    }),
  );
  mkdirSync(dirname(LISTINGS_FILE), { recursive: true });
  writeFileSync(LISTINGS_FILE, `${lines.join("\n")}\n`, "utf8");
  const count = (split: string) => rows.filter((row) => row.split === split).length;
  console.log(`Wrote ${rows.length} listings (dev ${count("dev")}, dev2 ${count("dev2")}, test ${count("test")}) to ${LISTINGS_FILE}. It's gitignored.`);
}

/**
 * `npm run eval -- run`: reads the split's listings that have no answer
 * yet with the prompt, then writes that prompt's answers file, so
 * `python3 evals/score.py --prompt <version>` can run straight away.
 */
async function evalRun(
  db: SupabaseClient,
  values: { prompt?: string; split?: string; limit?: string; "dry-run"?: boolean; ci?: boolean; out?: string },
) {
  if (values.ci) {
    await evalCi(db, values);
    return;
  }
  if (!values.prompt) throw new Error("run needs --prompt, e.g. --prompt v3");
  const problem = frozenProblem(values.prompt);
  if (problem) throw new Error(problem);
  if (values.split !== "dev" && values.split !== "dev2" && values.split !== "test") throw new Error("run needs --split dev, dev2 or test");
  const limit = values.limit === undefined ? undefined : Number(values.limit);
  if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) throw new Error("--limit takes a whole number above 0");
  const options = { promptVersion: values.prompt, split: values.split as Split, limit, log: (line: string) => console.log(line) };

  if (values["dry-run"]) {
    const plan = await planEval(db, options);
    console.log(
      `${options.split} set: ${plan.todo.length} of ${plan.listings.length} listings to read with prompt ${options.promptVersion} ` +
        `(${PROVIDER} ${MODEL}); ${plan.usedToday} requests used today, a run stops at ${plan.cap}.`,
    );
    console.log("Dry run: no requests, nothing written.");
    return;
  }
  const summary = await runEval(db, options);
  if (summary) {
    const tokens = summary.usage.inputTokens + summary.usage.outputTokens + summary.usage.thinkingTokens;
    console.log(
      `Run ${summary.runId}: ${summary.jobsDone} read, ${summary.jobsFailed} failed, ${summary.jobsPostponed} postponed; ` +
        `${summary.requests} requests, ${tokens} tokens, $${summary.costUsd.toFixed(4)} (paid tier: $${summary.listCostUsd.toFixed(4)})` +
        (summary.stopReason ? `; stopped: ${summary.stopReason}. Run it again later to carry on.` : "."),
    );
  }
  await exportAnswers(db, options.promptVersion);
}

/**
 * The GitHub Action's check (decisions.md, "Evals: the GitHub Action"): reads a
 * fixed sample of the dev set with production's prompt, and writes the answers to a
 * file instead of eval_answers, so the stored baseline answers are never replaced.
 * Stops at CI_REQUESTS_PER_DAY requests used that day, counting every run, so the
 * scheduled extraction keeps the rest of the free day. When that cap stops the run before
 * the sample is read, it ends as a skip (a warning, a passing job); real errors still fail.
 */
async function evalCi(db: SupabaseClient, values: { prompt?: string; out?: string }) {
  if (!values.out) throw new Error("--ci needs --out, the file the answers go to");
  const promptVersion = values.prompt ?? PROMPT_VERSION;
  const lines: AnswerLine[] = [];
  const options = {
    promptVersion,
    split: "dev" as const,
    sample: CI_SAMPLE_SIZE,
    cap: CI_REQUESTS_PER_DAY,
    onAnswer: (line: AnswerLine) => lines.push(line),
    log: (line: string) => console.log(line),
  };
  // Look at the day's count first: a used-up cap is a skip, not a failure.
  const usedBefore = (await planEval(db, options)).usedToday;
  if (ciSkipped({ usedBefore, cap: CI_REQUESTS_PER_DAY, stopReason: null, answered: 0, sample: CI_SAMPLE_SIZE })) {
    skipCi(`${usedBefore} requests are used today, the cap is ${CI_REQUESTS_PER_DAY}`);
    return;
  }
  const summary = await runEval(db, options);
  if (!summary) throw new Error("the CI eval checked nothing: see the line above (another run is going). Run it again later.");
  if (ciSkipped({ usedBefore, cap: CI_REQUESTS_PER_DAY, stopReason: summary.stopReason, answered: lines.length, sample: CI_SAMPLE_SIZE })) {
    skipCi(`the cap was reached after ${lines.length} of ${CI_SAMPLE_SIZE} listings`);
    return;
  }
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(values.out, lines.map((line) => JSON.stringify(line)).join("\n") + "\n", "utf8");
  const tokens = summary.usage.inputTokens + summary.usage.outputTokens + summary.usage.thinkingTokens;
  console.log(
    `CI run ${summary.runId}: ${summary.jobsDone} read, ${summary.jobsFailed} failed, ${summary.jobsPostponed} postponed; ` +
      `${summary.requests} requests, ${tokens} tokens, $${summary.costUsd.toFixed(4)}` +
      (summary.stopReason ? `; stopped: ${summary.stopReason}` : "") +
      `. ${lines.length} answers in ${values.out}.`,
  );
  setCiOutput("skipped", "false");
}

/**
 * The day's request cap kept the eval from reading its sample. Ends the step as a pass with a
 * warning annotation on the run, and tells the workflow to skip scoring (it would have too
 * few answers). Not a prompt problem; run it again after the daily reset (09:00 in Spain in winter).
 */
function skipCi(why: string) {
  console.log(`::warning title=eval-dev skipped::quota cap reached, eval not run (${why}). Run it again after the daily reset.`);
  setCiOutput("skipped", "true");
}

/** Sets a step output for the workflow (GitHub Actions' GITHUB_OUTPUT file); nothing on your own machine. */
function setCiOutput(name: string, value: string) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`, "utf8");
}

/** Where `answers` writes the stored answers: one file per prompt version. Gitignored, like the listings. */
const answersFile = (version: string) => `evals/data/answers-${version}.jsonl`;

/**
 * Writes a prompt version's stored answers, with the model in
 * lib/extract/config.ts, for every eval listing to answersFile(version),
 * one JSON object per line, sorted by job id. label.py --review and
 * score.py compare them with the labels.
 *
 * An eval run's answer (eval_answers) comes first; production's
 * (job_extractions) fills in the rest (lib/eval/run.ts, mergeAnswers).
 * Only answers read on the frozen text count: an answer whose
 * description_hash differs from the listing's read other text, so it's
 * left out and counted. A failed read keeps its row, with `error` set and
 * the fields empty, as production has it.
 *
 * Kept apart from `export` on purpose: labelling is done before any answer
 * is on disk, so the labels stay blind (evals/claude-labelling.md).
 */
async function exportAnswers(db: SupabaseClient, version: string) {
  const listings = await readAll<{ job_id: number; description_hash: string }>("reading eval_listings", (from, to) =>
    db.from("eval_listings").select("job_id, description_hash").order("job_id").range(from, to),
  );
  if (listings.length === 0) throw new Error("eval_listings is empty: run `npm run eval -- sample` first");
  const frozen = new Map(listings.map((listing) => [listing.job_id, listing.description_hash]));

  type Answer = {
    job_id: number;
    description_hash: string | null;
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
  const columns =
    "job_id, description_hash, error, level, role_family, cities, languages_required, stack, grad_year_min, grad_year_max, visa_sponsorship";
  const stored: Record<"eval_answers" | "job_extractions", Answer[]> = { eval_answers: [], job_extractions: [] };
  for (const table of ["eval_answers", "job_extractions"] as const) {
    for (const piece of chunks([...frozen.keys()])) {
      const { data, error } = await db
        .from(table)
        .select(columns)
        .eq("prompt_version", version)
        .eq("provider", PROVIDER)
        .eq("model", MODEL)
        .in("job_id", piece);
      throwIf(error, `reading ${table}`);
      stored[table].push(...(data as Answer[]));
    }
  }

  const { kept: picked, noAnswer, otherText } = mergeAnswers(frozen, stored.eval_answers, stored.job_extractions);
  const kept = picked.map(({ row }) => row);
  const fromEval = picked.filter(({ from }) => from === "eval").length;
  const lines = kept.map((row) =>
    JSON.stringify({
      job_id: row.job_id,
      prompt_version: version,
      provider: PROVIDER,
      model: MODEL,
      error: row.error,
      level: row.level,
      role_family: row.role_family,
      cities: row.cities,
      languages_required: row.languages_required,
      stack: row.stack,
      grad_year_min: row.grad_year_min,
      grad_year_max: row.grad_year_max,
      visa_sponsorship: row.visa_sponsorship,
    }),
  );
  const file = answersFile(version);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${lines.join("\n")}\n`, "utf8");
  const failed = kept.filter((row) => row.error !== null).length;
  console.log(
    `Wrote ${kept.length} answers from ${PROVIDER} ${MODEL}, prompt ${version} (${failed} failed reads; ` +
      `${fromEval} from eval runs, ${kept.length - fromEval} from production), to ${file}. ` +
      `Left out: ${noAnswer} listings with no answer, ${otherText} read on other text. It's gitignored.`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
