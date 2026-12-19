// Homepage ("/"): what the site is, and the way in to the role pages.
import type { Metadata } from "next";
import { Suspense } from "react";
import { RoleGrid } from "./_components/RoleGrid";
import { getPublicJobs } from "../lib/public/queries";

async function Roles() {
  return <RoleGrid jobs={await getPublicJobs()} />;
}

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <main className="flex flex-col gap-8">
      <section>
        <h1 className="text-3xl font-semibold tracking-tight">Early-career tech roles in Europe</h1>
        <p className="mt-2 max-w-2xl opacity-80">
          Internships, graduate schemes and junior roles in the UK, Spain, Germany, France and the Netherlands, taken
          straight from company job boards. For each one we work out who can apply: graduation year, languages, visa and
          deadline.
        </p>
      </section>
      <Suspense fallback={<p className="text-sm opacity-70">Loading roles…</p>}>
        <Roles />
      </Suspense>
    </main>
  );
}
