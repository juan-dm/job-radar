// Tests for the limiter (lib/extract/rate-limit.ts), with a fake clock:
// nothing really waits. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { RateLimitError, TransientError } from "../../lib/extract/llm";
import { DailyLimitReached, Limiter, MIN_REQUEST_MS, OutOfTime, startOfProviderDay } from "../../lib/extract/rate-limit";

/** A limiter whose sleep moves a fake clock forward and records each wait. The clock starts at 0. */
function fakeLimiter(
  options: { requestsPerMinute?: number; requestsPerDay?: number; usedToday?: number; deadline?: number } = {},
) {
  let clock = 0;
  const waits: number[] = [];
  const limiter = new Limiter({
    requestsPerMinute: options.requestsPerMinute ?? 10,
    requestsPerDay: options.requestsPerDay ?? 100,
    usedToday: options.usedToday ?? 0,
    deadline: options.deadline,
    now: () => clock,
    sleep: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
  });
  return { limiter, waits };
}

const perMinute = (retryAfterMs: number | null) =>
  new RateLimitError("429", { kind: "per_minute", retryAfterMs, limit: 15, quotaId: "PerMinute" });

/** A call that fails with the given errors in order, then succeeds. */
function failing(errors: Error[]) {
  let calls = 0;
  const call = async () => {
    calls++;
    const error = errors.shift();
    if (error) throw error;
    return "ok";
  };
  return { call, calls: () => calls };
}

describe("Limiter", () => {
  test("spaces calls evenly: 10 a minute means 6 s apart", async () => {
    const { limiter, waits } = fakeLimiter({ requestsPerMinute: 10 });
    await limiter.call(async () => "a");
    await limiter.call(async () => "b");
    await limiter.call(async () => "c");
    assert.deepEqual(waits, [6000, 6000]);
    assert.equal(limiter.requests, 3);
  });

  test("stops before the daily limit, counting today's earlier runs", async () => {
    const { limiter } = fakeLimiter({ requestsPerDay: 20, usedToday: 19 });
    await limiter.call(async () => "last one");
    await assert.rejects(limiter.call(async () => "one too many"), DailyLimitReached);
  });

  test("a per-minute 429 waits as long as the provider says, then tries again", async () => {
    const { limiter, waits } = fakeLimiter({ requestsPerMinute: 60 });
    const { call, calls } = failing([perMinute(41_000)]);
    assert.equal(await limiter.call(call), "ok");
    assert.equal(calls(), 2);
    assert.ok(waits.includes(41_000));
    assert.equal(limiter.rateLimits.length, 1);
  });

  test("a per-minute 429 that doesn't say how long waits 60 s", async () => {
    const { limiter, waits } = fakeLimiter({ requestsPerMinute: 60 });
    const { call } = failing([perMinute(null)]);
    await limiter.call(call);
    assert.ok(waits.includes(60_000));
  });

  test("three per-minute 429s in a row give up", async () => {
    const { limiter } = fakeLimiter();
    const { call, calls } = failing([perMinute(1000), perMinute(1000), perMinute(1000)]);
    await assert.rejects(limiter.call(call), RateLimitError);
    assert.equal(calls(), 3);
  });

  test("a per-day 429 stops at once", async () => {
    const { limiter } = fakeLimiter();
    const perDay = new RateLimitError("429", { kind: "per_day", retryAfterMs: null, limit: 20, quotaId: "PerDay" });
    const { call, calls } = failing([perDay]);
    await assert.rejects(limiter.call(call), DailyLimitReached);
    assert.equal(calls(), 1);
  });

  test("a server error is tried twice more, then thrown", async () => {
    const { limiter } = fakeLimiter();
    const { call, calls } = failing([new TransientError("503"), new TransientError("503"), new TransientError("503")]);
    await assert.rejects(limiter.call(call), TransientError);
    assert.equal(calls(), 3);
  });

  test("any other error is thrown at once", async () => {
    const { limiter } = fakeLimiter();
    const { call, calls } = failing([new Error("Gemini 400: bad request")]);
    await assert.rejects(limiter.call(call), /bad request/);
    assert.equal(calls(), 1);
  });
});

describe("Limiter with a deadline", () => {
  test("gives each request the time left as its timeout", async () => {
    const { limiter } = fakeLimiter({ requestsPerMinute: 10, deadline: 60_000 });
    const timeouts: (number | undefined)[] = [];
    await limiter.call(async (timeoutMs) => timeouts.push(timeoutMs));
    await limiter.call(async (timeoutMs) => timeouts.push(timeoutMs));
    assert.deepEqual(timeouts, [60_000, 54_000]); // the second came after the 6 s gap
  });

  test("without a deadline, requests get no timeout", async () => {
    const { limiter } = fakeLimiter();
    let timeout: number | undefined = 1;
    await limiter.call(async (timeoutMs) => (timeout = timeoutMs));
    assert.equal(timeout, undefined);
  });

  test("doesn't start a request that couldn't end before the deadline", async () => {
    // The second request would start at 6 s and needs MIN_REQUEST_MS: 1 ms too many.
    const { limiter, waits } = fakeLimiter({ requestsPerMinute: 10, deadline: 6_000 + MIN_REQUEST_MS - 1 });
    await limiter.call(async () => "first");
    await assert.rejects(limiter.call(async () => "second"), OutOfTime);
    assert.deepEqual(waits, []); // gave up without waiting
    assert.equal(limiter.requests, 1);
  });

  test("doesn't wait for a 429 retry that would end past the deadline", async () => {
    const { limiter, waits } = fakeLimiter({ requestsPerMinute: 60, deadline: 30_000 });
    const { call, calls } = failing([perMinute(41_000)]);
    await assert.rejects(limiter.call(call), OutOfTime);
    assert.equal(calls(), 1);
    assert.deepEqual(waits, []);
  });

  test("retries a server error only if the wait and a request fit before the deadline", async () => {
    // First wait after a server error is 5 s; 5 s + MIN_REQUEST_MS fits in the first limiter, not in the second.
    const fits = fakeLimiter({ requestsPerMinute: 60, deadline: 5_000 + MIN_REQUEST_MS });
    assert.equal(await fits.limiter.call(failing([new TransientError("503")]).call), "ok");

    const tooLate = fakeLimiter({ requestsPerMinute: 60, deadline: 5_000 + MIN_REQUEST_MS - 1 });
    const { call, calls } = failing([new TransientError("503")]);
    await assert.rejects(tooLate.limiter.call(call), OutOfTime);
    assert.equal(calls(), 1);
  });
});

describe("startOfProviderDay", () => {
  test("midnight in Los Angeles is 09:00 in Spain in winter", () => {
    const now = new Date("2026-12-17T14:30:00Z"); // 06:30 in Los Angeles
    assert.equal(startOfProviderDay(now, "America/Los_Angeles").toISOString(), "2026-12-17T08:00:00.000Z");
  });

  test("before midnight in Los Angeles it's still the day before", () => {
    const now = new Date("2026-12-17T07:59:00Z"); // 23:59 on the 16th in Los Angeles
    assert.equal(startOfProviderDay(now, "America/Los_Angeles").toISOString(), "2026-12-16T08:00:00.000Z");
  });
});
