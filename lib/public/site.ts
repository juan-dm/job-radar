/**
 * The go-public switch. This file has no imports so next.config.ts can read it.
 *
 * INDEXABLE = false (today): every page says noindex (meta tag in
 * app/layout.tsx and X-Robots-Tag header in next.config.ts), robots.txt blocks
 * all crawlers (app/robots.ts) and the sitemap is empty (app/sitemap.ts).
 *
 * To go public, change ONLY this to `true`. It then flips:
 *   1. the robots meta tag to index, follow;
 *   2. the X-Robots-Tag header: removed;
 *   3. robots.txt: allows everything and points at /sitemap.xml;
 *   4. the sitemap: lists every page.
 * Then follow the "To go public" list in docs/decisions.md.
 */
export const INDEXABLE = false;

/** The public address, without a trailing slash. Canonical URLs and the sitemap are built from it. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://job-radar-beryl-three.vercel.app").replace(/\/+$/, "");
