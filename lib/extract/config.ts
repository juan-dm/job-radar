/**
 * Settings for the AI extraction (build plan step 4), in one place.
 * Every stored answer records the provider, model and prompt version it
 * came from (job_extractions), and a job is read again when any of the
 * three changes. Decision: docs/decisions.md, "AI extraction on Gemini's
 * free tier, provider and model in one config file".
 */

/** Who runs the model. Only "gemini" so far: lib/extract/llm.ts picks the code for it. */
export const PROVIDER = "gemini";

/** The model, as the provider names it. */
export const MODEL = "gemini-3.5-flash-lite";

/** How much the model thinks before answering: "minimal", "low", "medium" or "high". Less is faster and uses fewer tokens. */
export const THINKING_LEVEL = "low";

/** The folder in lib/extract/prompts/ holding the instructions and output schema. */
export const PROMPT_VERSION = "v3";

/**
 * Free tier: nothing to pay, so cost_usd is 0. list_cost_usd still
 * records what the paid tier would have charged.
 */
export const FREE_TIER = true;

/**
 * The free tier's limits for this model and project. Google lists them
 * only in AI Studio (aistudio.google.com/rate-limit); the API states a
 * limit only in the 429 it sends when that limit is hit.
 *
 * Per minute: 15, confirmed 17 Dec 2026 by a 429 (quota
 * GenerateRequestsPerMinutePerProjectPerModel-FreeTier). Calls are
 * spaced 60 s ÷ 15 = 4 s apart.
 *
 * Per day: 500, confirmed 17 Dec 2026 by a 429 (quota
 * GenerateRequestsPerDayPerProjectPerModel-FreeTier). Resets at
 * midnight in DAILY_RESET_TIME_ZONE (09:00 in Spain in winter).
 * Both `npm run extract` and the scheduled function (app/api/extract)
 * log their requests in extraction_runs. Requests made any other way (a
 * test in AI Studio, say) aren't counted, so Google may refuse before our
 * own count reaches 500; the run then stops cleanly. It happened on
 * 17 Dec at 482.
 */
export const REQUESTS_PER_MINUTE = 15;
export const REQUESTS_PER_DAY = 500;
export const DAILY_RESET_TIME_ZONE = "America/Los_Angeles";

/**
 * The paid tier's prices in US dollars per million tokens, for
 * list_cost_usd. Thinking tokens are billed at the output price.
 * gemini-3.5-flash-lite, Google's pricing page, 17 Dec 2026.
 */
export const PRICES = { inputPerMTok: 0.3, outputPerMTok: 2.5 };
