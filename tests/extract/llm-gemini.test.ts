// Tests for how Gemini's errors are read (lib/extract/llm-gemini.ts),
// with made-up error bodies in Google's format. No request is sent.
// Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "@google/genai";
import { RateLimitError, TransientError } from "../../lib/extract/llm";
import { toNeutralError } from "../../lib/extract/llm-gemini";

/** A 429 body as Google sends it: QuotaFailure says which limit, RetryInfo how long to wait. */
function quotaBody(quotaId: string, quotaValue: string, retryDelay?: string) {
  const details: object[] = [
    { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId, quotaValue }] },
  ];
  if (retryDelay) details.push({ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay });
  return JSON.stringify({ error: { code: 429, message: "You exceeded your current quota.", status: "RESOURCE_EXHAUSTED", details } });
}

describe("toNeutralError", () => {
  test("a per-minute 429 says which limit, its value and the wait", () => {
    const err = toNeutralError(
      new ApiError({ status: 429, message: quotaBody("GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "15", "41.5s") }),
    );
    assert.ok(err instanceof RateLimitError);
    assert.equal(err.kind, "per_minute");
    assert.equal(err.limit, 15);
    assert.equal(err.retryAfterMs, 41_500);
    assert.match(err.message, /Gemini 429: You exceeded your current quota/);
  });

  test("a per-day 429 is told apart from a per-minute one", () => {
    const err = toNeutralError(new ApiError({ status: 429, message: quotaBody("GenerateRequestsPerDayPerProjectPerModel-FreeTier", "500") }));
    assert.ok(err instanceof RateLimitError);
    assert.equal(err.kind, "per_day");
    assert.equal(err.limit, 500);
    assert.equal(err.retryAfterMs, null);
  });

  test("a 429 without details is still a rate limit, of unknown kind", () => {
    const err = toNeutralError(new ApiError({ status: 429, message: "Too Many Requests" }));
    assert.ok(err instanceof RateLimitError);
    assert.equal(err.kind, "unknown");
  });

  test("server errors and timeouts may pass if tried again", () => {
    assert.ok(toNeutralError(new ApiError({ status: 503, message: "{}" })) instanceof TransientError);
    const timeout = new Error("The operation was aborted");
    timeout.name = "AbortError";
    assert.ok(toNeutralError(timeout) instanceof TransientError);
  });

  test("a rejected request (wrong key, unknown model) is a plain error that stops the run", () => {
    const err = toNeutralError(new ApiError({ status: 400, message: JSON.stringify({ error: { message: "API key not valid" } }) }));
    assert.ok(!(err instanceof RateLimitError) && !(err instanceof TransientError));
    assert.equal(err.message, "Gemini 400: API key not valid");
  });
});
