/**
 * Answers a real HTTP 404 for role, city and company addresses that don't
 * exist. The pages can't do it themselves: with Partial Prefetching the page
 * shell is sent (status 200) before a page's own check runs, so a made-up
 * address would look like a normal page to Google (a "soft 404"). Proxy runs
 * before any of that (node_modules/next/dist/docs/01-app/03-api-reference/
 * 03-file-conventions/loading.md, "Status codes"). The check lives in
 * lib/public/known-paths.ts; the pages keep their own notFound() as a backup.
 */
import { NextResponse, type NextRequest } from "next/server";
import { pageExists } from "./lib/public/known-paths";

export async function proxy(request: NextRequest) {
  if (await pageExists(request.nextUrl.pathname)) return NextResponse.next();
  // Rewrite to an address no page matches: Next shows its not-found page with status 404.
  return NextResponse.rewrite(new URL("/not-found-404", request.url), { status: 404 });
}

export const config = {
  matcher: ["/jobs/:role", "/jobs/:role/:city", "/companies/:slug"],
};
