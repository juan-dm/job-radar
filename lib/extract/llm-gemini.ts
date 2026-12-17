/**
 * Google's Gemini API through its official SDK, @google/genai (pinned to
 * 3.11.1). Uses `generateContent` with structured output: the model must
 * answer as JSON in the shape of `jsonSchema`.
 *
 * The SDK's own retries stay off (they run only when `retryOptions` is
 * set). Rate limits and retries are handled in rate-limit.ts, which needs
 * to tell a per-minute limit from a per-day one.
 */
import { ApiError, GoogleGenAI, ThinkingLevel, type GenerateContentResponse } from "@google/genai";
import { RateLimitError, TransientError, type Llm, type LlmReply } from "./llm";

/** Longest wait for one answer. */
const TIMEOUT_MS = 90_000;
/** Room for the answer plus the model's thinking. A v1 answer is a few hundred tokens. */
const MAX_OUTPUT_TOKENS = 8192;

const LEVELS: Record<string, ThinkingLevel> = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

export function createGeminiLlm(options: { apiKey: string; model: string; thinkingLevel: string }): Llm {
  const thinkingLevel = LEVELS[options.thinkingLevel];
  if (!thinkingLevel) throw new Error(`unknown thinking level "${options.thinkingLevel}" in lib/extract/config.ts`);
  const client = new GoogleGenAI({ apiKey: options.apiKey, httpOptions: { timeout: TIMEOUT_MS } });

  return {
    provider: "gemini",
    model: options.model,
    async generateJson({ system, user, jsonSchema }, call) {
      let response: GenerateContentResponse;
      try {
        response = await client.models.generateContent({
          model: options.model,
          contents: user,
          config: {
            // Replaces only the client's timeout for this request; the SDK keeps its other settings.
            httpOptions: { timeout: Math.min(TIMEOUT_MS, call?.timeoutMs ?? TIMEOUT_MS) },
            systemInstruction: system,
            responseMimeType: "application/json",
            responseJsonSchema: jsonSchema,
            thinkingConfig: { thinkingLevel },
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            // Off, so every request is one we counted and paced ourselves.
            automaticContinuation: false,
          },
        });
      } catch (err) {
        throw toNeutralError(err);
      }
      return toReply(response);
    },
  };
}

function toReply(response: GenerateContentResponse): LlmReply {
  const usage = {
    inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
    thinkingTokens: response.usageMetadata?.thoughtsTokenCount ?? 0,
  };
  const blocked = response.promptFeedback?.blockReason;
  if (blocked) return { text: null, problem: `the listing was blocked (${blocked})`, usage };
  const finish = response.candidates?.[0]?.finishReason;
  if (finish && finish !== "STOP") return { text: response.text ?? null, problem: `the answer stopped early (${finish})`, usage };
  return { text: response.text ?? null, problem: null, usage };
}

/**
 * Turns the SDK's errors into the extraction's own: RateLimitError for
 * 429, TransientError for timeouts, network and server errors. Anything
 * else (a wrong key, an unknown model, a request Gemini rejects) is
 * returned as a plain Error, which stops the run: trying again won't help.
 */
export function toNeutralError(err: unknown): Error {
  if (err instanceof ApiError) {
    const body = parseBody(err.message);
    const message = `Gemini ${err.status}: ${body?.error?.message ?? err.message}`.slice(0, 500);
    if (err.status === 429) return new RateLimitError(message, readRateLimit(body));
    if (err.status === 408 || err.status >= 500) return new TransientError(message);
    return new Error(message);
  }
  if (err instanceof Error) {
    // fetch failures and the SDK's timeout (an AbortError) arrive as plain errors.
    if (err.name === "AbortError" || err.name === "TimeoutError" || err.message.includes("fetch failed")) {
      return new TransientError(`Gemini request failed: ${err.message}`);
    }
    return err;
  }
  return new Error(String(err));
}

/** The JSON error body Google sends, as the SDK puts it in ApiError.message. */
type ErrorBody = {
  error?: {
    message?: string;
    details?: {
      "@type"?: string;
      retryDelay?: string;
      violations?: { quotaId?: string; quotaValue?: string }[];
    }[];
  };
};

function parseBody(message: string): ErrorBody | null {
  try {
    return JSON.parse(message) as ErrorBody;
  } catch {
    return null;
  }
}

/**
 * What a 429 body says about the limit. Google's errors carry a
 * QuotaFailure (which limit, and its value) and a RetryInfo (how long to
 * wait, e.g. "41s"). Both are optional, so every part may be null.
 */
export function readRateLimit(body: ErrorBody | null): ConstructorParameters<typeof RateLimitError>[1] {
  const details = body?.error?.details ?? [];
  const violation = details.find((d) => d["@type"]?.endsWith("QuotaFailure"))?.violations?.[0];
  const quotaId = violation?.quotaId ?? null;
  const limit = violation?.quotaValue !== undefined ? Number(violation.quotaValue) : null;
  const delay = details.find((d) => d["@type"]?.endsWith("RetryInfo"))?.retryDelay;
  const seconds = delay ? Number.parseFloat(delay) : NaN;
  const kind = quotaId?.includes("PerDay") ? "per_day" : quotaId?.includes("PerMinute") ? "per_minute" : "unknown";
  return {
    kind,
    quotaId,
    limit: Number.isFinite(limit) ? limit : null,
    retryAfterMs: Number.isFinite(seconds) ? Math.ceil(seconds * 1000) : null,
  };
}
