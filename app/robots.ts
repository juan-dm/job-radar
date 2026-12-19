// robots.txt. Blocks every crawler until Juan says "go public"; then this
// file, the meta tag in app/layout.tsx and the header in next.config.ts
// change together (docs/decisions.md, "Step 6: not indexed yet").
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
