import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { INDEXABLE, SITE_URL } from "../lib/public/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Makes each page's relative canonical address absolute.
  metadataBase: new URL(SITE_URL),
  title: { default: "RoleSnipe", template: "%s | RoleSnipe" },
  description:
    "Internships, graduate and junior tech roles in the UK, Spain, Germany, France and the Netherlands.",
  // Not public yet: no search engine may list any page until Juan says "go
  // public". Three layers (this tag, the X-Robots-Tag header in next.config.ts
  // and robots.txt in app/robots.ts), all driven by INDEXABLE (lib/public/site.ts).
  // Google Search Console ownership check: renders <meta name="google-site-verification">.
  verification: { google: "xgiU_r40DRBWAXj4XLPnsx7VJk-UVjZoQboS21wG__g" },
  robots: INDEXABLE ? { index: true, follow: true } : { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <header className="border-b border-foreground/15">
          <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <Link href="/" className="font-semibold tracking-tight">
              RoleSnipe
            </Link>
            <Link href="/jobs" className="text-sm hover:underline">
              Browse roles
            </Link>
          </nav>
        </header>
        <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</div>
        <footer className="border-t border-foreground/15 px-4 py-6 text-center text-xs opacity-70">
          Listings come from companies&apos; own public job boards. Details such as level, languages and visa were read from
          each posting by an AI and can be wrong: check the posting before you apply.
        </footer>
      </body>
    </html>
  );
}
