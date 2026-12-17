/**
 * What a model call cost, in US dollars (CLAUDE.md: log token use and
 * cost on every extraction run). On a free tier the real cost is 0, and
 * list cost is what the paid tier would have charged for the same
 * tokens, so step 5 can compare models fairly. Thinking tokens are
 * billed at the output price. Prices: lib/extract/config.ts.
 */
import type { Usage } from "./llm";

export type Prices = { inputPerMTok: number; outputPerMTok: number };

/** What the paid tier charges for `usage`, rounded to 6 decimals (the database column's precision). */
export function listCostUsd(usage: Usage, prices: Prices): number {
  const dollars =
    (usage.inputTokens * prices.inputPerMTok + (usage.outputTokens + usage.thinkingTokens) * prices.outputPerMTok) /
    1_000_000;
  return Math.round(dollars * 1_000_000) / 1_000_000;
}

/** What we actually pay for `usage`: nothing on a free tier. */
export function costUsd(usage: Usage, prices: Prices, freeTier: boolean): number {
  return freeTier ? 0 : listCostUsd(usage, prices);
}
