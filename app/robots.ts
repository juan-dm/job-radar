// robots.txt. Blocks every crawler until Juan says "go public"; the switch is
// INDEXABLE in lib/public/site.ts (docs/decisions.md, "Step 6: go-public changes prepared").
import type { MetadataRoute } from "next";
import { INDEXABLE, SITE_URL } from "../lib/public/site";

export default function robots(): MetadataRoute.Robots {
  if (!INDEXABLE) return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
