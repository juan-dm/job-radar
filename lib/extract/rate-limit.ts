/**
 * Keeps the extraction inside the provider's limits (build plan step 4):
 *   - spaces calls evenly: one every 60 s ÷ requests per minute;
 *   - stops before the daily limit, counting today's earlier runs too;
 *   - on a per-minute 429, waits as long as the provider says (or 60 s)
 *     and tries again, up to 3 tries;
 *   - on a per-day 429, stops: nothing works again until the daily reset;
 *   - on a server error, timeout or network failure, tries twice more.
 * A 429 or server error never becomes a failed job: the run stops or the
 * job waits for the next run (docs/decisions.md, "Which failures get a row").
 */
import { RateLimitError, TransientError } from "./llm";

/** The daily limit is used up, by this run or earlier ones today. */
export class DailyLimitReached extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DailyLimitReached";
  }
}

const RATE_LIMIT_TRIES = 3;
/** Wait after a 429 that doesn't say how long. */
const DEFAULT_RATE_LIMIT_WAIT_MS = 60_000;
/** Waits before the 2nd and 3rd try after a server error or timeout. */
const TRANSIENT_WAITS_MS = [5_000, 20_000];

export type LimiterOptions = {
  requestsPerMinute: number;
  requestsPerDay: number;
  /** Requests already made since the daily reset (extraction_runs.requests). */
  usedToday: number;
  /** For tests: a clock and a sleep that don't really wait. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
};

export class Limiter {
  /** Requests this limiter made, retries included (extraction_runs.requests). */
  requests = 0;
  usedToday: number;
  /** Every 429 seen, so the run can report the real limits. */
  readonly rateLimits: RateLimitError[] = [];

  private readonly gapMs: number;
  private readonly requestsPerDay: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly log: (line: string) => void;
  private lastStart = -Infinity;

  constructor(options: LimiterOptions) {
    this.gapMs = Math.ceil(60_000 / options.requestsPerMinute);
    this.requestsPerDay = options.requestsPerDay;
    this.usedToday = options.usedToday;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.log = options.log ?? (() => {});
  }

  /** Runs `call` (one request to the model) within the limits, trying again where that can help. */
  async call<T>(call: () => Promise<T>): Promise<T> {
    let rateLimited = 0;
    let transient = 0;
    for (;;) {
      if (this.usedToday >= this.requestsPerDay) {
        throw new DailyLimitReached(`daily limit of ${this.requestsPerDay} requests reached`);
      }
      await this.waitForTurn();
      this.requests++;
      this.usedToday++;
      try {
        return await call();
      } catch (err) {
        if (err instanceof RateLimitError) {
          this.rateLimits.push(err);
          if (err.kind === "per_day") throw new DailyLimitReached(err.message);
          if (++rateLimited >= RATE_LIMIT_TRIES) throw err;
          const wait = err.retryAfterMs ?? DEFAULT_RATE_LIMIT_WAIT_MS;
          this.log(`  rate limited (${err.quotaId ?? err.kind}); waiting ${Math.round(wait / 1000)} s`);
          await this.sleep(wait);
          continue;
        }
        if (err instanceof TransientError && transient < TRANSIENT_WAITS_MS.length) {
          const wait = TRANSIENT_WAITS_MS[transient++];
          this.log(`  ${err.message}; trying again in ${wait / 1000} s`);
          await this.sleep(wait);
          continue;
        }
        throw err;
      }
    }
  }

  /** Waits until at least gapMs has passed since the last request started. */
  private async waitForTurn(): Promise<void> {
    const wait = this.lastStart + this.gapMs - this.now();
    if (wait > 0) await this.sleep(wait);
    this.lastStart = this.now();
  }
}

/**
 * When the provider's day began: the last midnight in `timeZone`. Works
 * from the wall-clock time there, so on the two days a year the clocks
 * change it can be an hour off. That only shifts which day a few
 * requests count towards.
 */
export function startOfProviderDay(now: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const sinceMidnightMs = ((part("hour") * 60 + part("minute")) * 60 + part("second")) * 1000 + now.getMilliseconds();
  return new Date(now.getTime() - sinceMidnightMs);
}
