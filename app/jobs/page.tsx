// /jobs: every role with its biggest cities.
import type { Metadata } from "next";
import { Suspense } from "react";
import { RoleGrid } from "../_components/RoleGrid";
import { getPublicJobs } from "../../lib/public/queries";

async function Roles() {
  return <RoleGrid jobs={await getPublicJobs()} />;
}

export const metadata: Metadata = { title: "Browse early-career roles", alternates: { canonical: "/jobs" } };

export default function JobsIndex() {
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Browse roles</h1>
      <Suspense fallback={<p className="text-sm opacity-70">Loading roles…</p>}>
        <Roles />
      </Suspense>
    </main>
  );
}
