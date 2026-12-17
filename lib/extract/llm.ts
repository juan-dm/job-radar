/**
 * The one way the extraction talks to a language model, whichever
 * provider runs it. Each provider has its own file (llm-gemini.ts) that
 * turns its SDK's answers and errors into the types below, so the rest
 * of the extraction never changes when the provider does. Which provider
 * and model: lib/extract/config.ts; run.ts makes the client.
 */

/** Tokens used by one or more calls. Output and thinking are counted apart. */
export type Usage = { inputTokens: number; outputTokens: number; thinkingTokens: number };

export const NO_USAGE: Usage = { inputTokens: 0, outputTokens: 0, thinkingTokens: 0 };

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    thinkingTokens: a.thinkingTokens + b.thinkingTokens,
  };
}

export type LlmRequest = {
  /** Instructions: the prompt version's prompt.md. */
  system: string;
  /** The job listing as text. */
  user: string;
  /** The answer's shape, as JSON Schema. */
  jsonSchema: Record<string, unknown>;
};

export type LlmReply = {
  /** The answer as text (JSON), or null if there is none. */
  text: string | null;
  /** Why the answer can't be used (blocked, cut off), or null if it can. */
  problem: string | null;
  usage: Usage;
};

export type Llm = {
  provider: string;
  model: string;
  /**
   * `timeoutMs` shortens the wait for this one answer (the scheduled run
   * passes the time it has left); the provider's own limit still applies
   * when it's shorter. A request that runs out of time throws TransientError.
   */
  generateJson(request: LlmRequest, options?: { timeoutMs?: number }): Promise<LlmReply>;
};

/**
 * The provider said "too many requests" (HTTP 429). `kind` says which
 * limit, when the provider tells us: per minute (wait and try again) or
 * per day (stop until the daily reset).
 */
export class RateLimitError extends Error {
  kind: "per_minute" | "per_day" | "unknown";
  /** How long the provider says to wait, if it says. */
  retryAfterMs: number | null;
  /** The limit that was hit (e.g. 15 requests), if the provider says. */
  limit: number | null;
  /** The provider's name for the limit, e.g. "GenerateRequestsPerMinutePerProjectPerModel-FreeTier". */
  quotaId: string | null;

  constructor(
    message: string,
    details: { kind: RateLimitError["kind"]; retryAfterMs: number | null; limit: number | null; quotaId: string | null },
  ) {
    super(message);
    this.name = "RateLimitError";
    this.kind = details.kind;
    this.retryAfterMs = details.retryAfterMs;
    this.limit = details.limit;
    this.quotaId = details.quotaId;
  }
}

/** A failure that may pass if tried again: server error, timeout, network. */
export class TransientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransientError";
  }
}
