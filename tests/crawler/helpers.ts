// Shared by the reader tests: saved feed samples, and a stand-in for the
// network so tests never make real requests.
import { readFileSync } from "node:fs";
import type { Get } from "../../lib/crawler/types";

/** A saved sample feed from tests/crawler/fixtures/, as text. */
export function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}

/** The same sample, parsed as JSON. */
export function jsonFixture(name: string): unknown {
  return JSON.parse(fixture(name));
}

/**
 * A fake `get`: answers each URL from `routes` (a status number, or a
 * body to send with 200) and records every URL asked for. Unknown URLs
 * answer 404.
 */
export function fakeGet(routes: Record<string, number | string>): { get: Get; urls: string[] } {
  const urls: string[] = [];
  const get: Get = async (url) => {
    urls.push(url);
    const route = routes[url];
    if (route === undefined) return new Response("not found", { status: 404 });
    if (typeof route === "number") return new Response("error", { status: route });
    return new Response(route, { status: 200 });
  };
  return { get, urls };
}
