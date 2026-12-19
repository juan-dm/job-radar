import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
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
  title: { default: "Job Radar", template: "%s | Job Radar" },
  description:
    "Internships, graduate and junior tech roles in the UK, Spain, Germany, France and the Netherlands.",
  // Not public yet: no search engine may list any page until Juan says "go
  // public". Three layers: this tag, an X-Robots-Tag header (next.config.ts)
  // and a robots.txt that blocks everything (app/robots.ts). To go public,
  // remove all three together (docs/decisions.md, "Step 6: not indexed yet").
  robots: { index: false, follow: false },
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
              Job Radar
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
