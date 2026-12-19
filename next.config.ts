import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The extraction reads its prompt files from disk while it runs
  // (lib/extract/prompts/index.ts): frozen.json, and each version's
  // prompt.md and schema.ts. Next's file tracing finds them today by
  // following `path.join(process.cwd(), ...)`, but only because it can
  // read that path from the code. This line keeps them in the scheduled
  // function's files whatever the code looks like; without them the run
  // would fail only on Vercel (docs/decisions.md, "Scheduled extraction").
  outputFileTracingIncludes: {
    "/api/extract": ["./lib/extract/prompts/**/*"],
  },
  // Not public yet: tell search engines not to list any page (with the robots
  // meta tag in app/layout.tsx and app/robots.ts). Remove all three to go public.
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
