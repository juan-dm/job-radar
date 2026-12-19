/**
 * The AI extraction (build plan step 4), run from your own machine.
 *
 * Run: npm run extract -- --dry-run          (which jobs it would read; no AI call)
 *      npm run extract -- --dry-run --list   (the same, with each job's title and why it passed)
 *      npm run extract -- --limit 5          (read 5 jobs with the model and store the answers)
 *      npm run extract                       (read every job that passes the screen)
 *      npm run extract -- --freeze           (freeze the prompt version in config.ts before its first real run)
 *      npm run extract -- --freeze --prompt v3  (freeze another version, to try it in the evals before production uses it)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and (except for
 * --dry-run) GEMINI_API_KEY in .env.local. The keys are only read here,
 * never printed.
 */
import { loadEnvFile } from "node:process";
import { parseArgs } from "node:util";
import { findCandidates, type PassReason } from "../lib/extract/candidates";
import { MODEL, PROMPT_VERSION, PROVIDER, REQUESTS_PER_DAY, REQUESTS_PER_MINUTE } from "../lib/extract/config";
import { freeze } from "../lib/extract/prompts";
import { runExtraction } from "../lib/extract/run";
import { createAdminClient } from "../lib/supabase-admin";

async function main() {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean" },
      list: { type: "boolean" },
      limit: { type: "string" },
      freeze: { type: "boolean" },
      prompt: { type: "string" },
    },
  });

  if (values.freeze) {
    const version = values.prompt ?? PROMPT_VERSION;
    freeze(version);
    console.log(`Prompt ${version} frozen in lib/extract/prompts/frozen.json. Commit that file.`);
    return;
  }

  loadEnvFile(".env.local");
  const db = createAdminClient();
  if (!values["dry-run"]) {
    const limit = values.limit === undefined ? undefined : Number(values.limit);
    if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) throw new Error("--limit needs a whole number above 0");
    await realRun(db, limit);
    return;
  }

  const report = await findCandidates(db, { promptVersion: PROMPT_VERSION, provider: PROVIDER, model: MODEL });
  const { candidates } = report;
  const passedBy = (reason: PassReason) => candidates.filter((job) => job.reason === reason).length;
  const withoutDescription = candidates.filter((job) => job.description_hash === null).length;
  const byCountry = new Map<string, number>();
  for (const job of candidates) {
    for (const country of job.countries) byCountry.set(country, (byCountry.get(country) ?? 0) + 1);
  }

  console.log(`${PROVIDER} ${MODEL}, prompt ${PROMPT_VERSION}. Open jobs in our 5 countries: ${report.open}.`);
  console.log(`Already read with this model and prompt, description unchanged: ${report.alreadyRead}.`);
  console.log(
    `To read: ${candidates.length} (title ${passedBy("title")}, board ${passedBy("board")}, ` +
      `description ${passedBy("description")}), of which ${withoutDescription} have no description.`,
  );
  console.log(
    `Skipped: ${report.skipped["senior title"]} with a senior title, ` +
      `${report.skipped["no early-career words"]} with no early-career words.`,
  );
  console.log(
    `To read by country (a job can be in more than one): ` +
      [...byCountry]
        .sort((a, b) => b[1] - a[1])
        .map(([country, count]) => `${country} ${count}`)
        .join(", "),
  );
  if (values.list) {
    console.log("");
    for (const job of candidates) console.log(`${job.id}  [${job.reason}: ${job.terms.join(", ")}]  ${job.title}`);
  }
}

async function realRun(db: ReturnType<typeof createAdminClient>, limit: number | undefined) {
  console.log(
    `${PROVIDER} ${MODEL}, prompt ${PROMPT_VERSION}. Pace: ${REQUESTS_PER_MINUTE} requests a minute, ` +
      `at most ${REQUESTS_PER_DAY} a day.`,
  );
  const started = Date.now();
  const summary = await runExtraction(db, { trigger: "manual", limit, log: (line) => console.log(line) });
  if (!summary) return; // runExtraction said why: another run is still going
  const minutes = ((Date.now() - started) / 60_000).toFixed(1);
  const { usage } = summary;

  console.log("");
  console.log(`Run ${summary.runId} took ${minutes} min. Stopped early: ${summary.stopReason ?? "no"}.`);
  console.log(
    `Jobs read: ${summary.jobsDone}, failed: ${summary.jobsFailed}, postponed: ${summary.jobsPostponed} ` +
      `(${summary.toRead} were waiting).`,
  );
  console.log(
    `Requests: ${summary.requests}. Tokens: ${usage.inputTokens} in, ${usage.outputTokens} out, ` +
      `${usage.thinkingTokens} thinking.`,
  );
  console.log(`Cost: $${summary.costUsd.toFixed(4)} (the paid tier would have charged $${summary.listCostUsd.toFixed(4)}).`);
  for (const limitHit of summary.rateLimits) {
    console.log(
      `429: ${limitHit.kind}, limit ${limitHit.limit ?? "not given"} (${limitHit.quotaId ?? "no quota id"}), ` +
        `wait ${limitHit.retryAfterMs === null ? "not given" : `${limitHit.retryAfterMs / 1000} s`}`,
    );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
