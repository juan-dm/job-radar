/**
 * Polite requests to job boards: our bot's name with a contact URL on
 * every request, a gap between requests, and a time limit on each.
 * The crawler and scripts/check-boards.ts both use it.
 */
import { setTimeout as sleep } from "node:timers/promises";
import type { Get } from "./types";

// Tells board owners who is calling and where to find out more.
export const USER_AGENT = "RoleSnipeBot/0.1 (+https://github.com/juan-dm/rolesnipe)";
// Smallest gap between any two requests.
const GAP_MS = 1000;
// Bigger gaps for systems that need them: Workable answered
// 429 Too Many Requests when called about once a second.
const SYSTEM_GAP_MS: Record<string, number> = { workable: 5000 };
const TIMEOUT_MS = 20_000;

/**
 * Makes a fetcher that keeps requests GAP_MS apart overall, and
 * SYSTEM_GAP_MS apart for the same system. One per run: its memory of
 * the last request is what spaces them out. Each call books its time
 * slot before waiting, so calls started together are spaced out too.
 * Usage: const polite = politeFetcher(); const get = polite("lever");
 */
export function politeFetcher(): (system: string) => Get {
  let lastAt = 0;
  const lastBySystem = new Map<string, number>();
  return (system) => async (url) => {
    const readyAt = Math.max(
      Date.now(),
      lastAt + GAP_MS,
      (lastBySystem.get(system) ?? 0) + (SYSTEM_GAP_MS[system] ?? GAP_MS),
    );
    lastAt = readyAt;
    lastBySystem.set(system, readyAt);
    const wait = readyAt - Date.now();
    if (wait > 0) await sleep(wait);
    return fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  };
}

/** The board doesn't exist at this address (HTTP 404). */
export class BoardNotFoundError extends Error {
  constructor(url: string) {
    super(`board not found (404): ${url}`);
    this.name = "BoardNotFoundError";
  }
}

/** Fetches a URL and returns the response, or throws if it isn't 200-299. */
export async function getOk(get: Get, url: string): Promise<Response> {
  const res = await get(url);
  if (res.ok) return res;
  // We won't read the error page, so let the connection go.
  await res.body?.cancel();
  if (res.status === 404) throw new BoardNotFoundError(url);
  throw new Error(`HTTP ${res.status} from ${url}`);
}

/** Throws if a feed's answer isn't the shape we expect, so a changed API shows up as an error instead of wrong data. */
export function expectList<T>(value: unknown, what: string): T[] {
  if (!Array.isArray(value)) throw new Error(`unexpected response shape: ${what} is not a list`);
  return value as T[];
}

/** A job's ID or link must be there: without them we can't track the job. */
export function required(value: unknown, what: string): string {
  if ((typeof value !== "string" && typeof value !== "number") || String(value).trim() === "") {
    throw new Error(`unexpected response shape: a job has no ${what}`);
  }
  return String(value).trim();
}

/**
 * For systems that put the board ID in the web address itself
 * (https://<board>.recruitee.com): the ID must be letters, digits and
 * hyphens, or it could point the request at a different address.
 */
export function boardSubdomain(boardId: string): string {
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(boardId)) throw new Error(`board ID "${boardId}" can't be part of a web address`);
  return boardId.toLowerCase();
}

/**
 * A job's link must be a web address (http or https): the site will show
 * it as an "Apply" button, so a "javascript:" link must never get through.
 */
export function webUrl(value: unknown, what: string): string {
  const url = required(value, what);
  if (!/^https?:\/\//i.test(url)) throw new Error(`unexpected response shape: a job's ${what} isn't a web address`);
  return url;
}
