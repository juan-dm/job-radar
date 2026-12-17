/**
 * The AI extraction (build plan step 4), run from your own machine.
 *
 * Run: npm run extract -- --dry-run          (which jobs it would read; no AI call)
 *      npm run extract -- --dry-run --list   (the same, with each job's title and why it passed)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.
 * The secret key skips Row Level Security, so it's only read here and
 * never printed.
 */
import { loadEnvFile } from "node:process";
import { parseArgs } from "node:util";
import { findCandidates, type PassReason } from "../lib/extract/candidates";
import { MODEL, PROMPT_VERSION, PROVIDER } from "../lib/extract/config";
import { createAdminClient } from "../lib/supabase-admin";

async function main() {
  const { values } = parseArgs({ options: { "dry-run": { type: "boolean" }, list: { type: "boolean" } } });
  if (!values["dry-run"]) throw new Error("only --dry-run works so far: the AI call isn't built yet");

  loadEnvFile(".env.local");
  const db = createAdminClient();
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

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
