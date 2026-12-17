/**
 * Settings for the AI extraction (build plan step 4), in one place.
 * Every stored answer records the provider, model and prompt version it
 * came from (job_extractions), and a job is read again when any of the
 * three changes. Decision: docs/decisions.md, "AI extraction on Gemini's
 * free tier, provider and model in one config file".
 */

/** Who runs the model. Only "gemini" so far. */
export const PROVIDER = "gemini";

/** The model, as the provider names it. Free tier, 17 Dec 2026. */
export const MODEL = "gemini-3.5-flash-lite";

/** The folder in lib/extract/prompts/ holding the instructions and output schema. */
export const PROMPT_VERSION = "v1";
