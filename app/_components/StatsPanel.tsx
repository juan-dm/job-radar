// The live numbers at the top of a page: how many roles are open, who is
// hiring, what the jobs ask for and what the ones that state pay offer.
// They count the whole page (before the filters), so they don't jump around.
import { formatPay, type Stats } from "../../lib/public/jobs";

function Figure({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-sm opacity-70">{label}</div>
    </div>
  );
}

export function StatsPanel({ stats }: { stats: Stats }) {
  return (
    <section aria-label="Numbers for this page" className="rounded-lg border border-foreground/15 p-4">
      <div className="flex flex-wrap gap-x-10 gap-y-3">
        <Figure value={stats.open} label="open roles" />
        <Figure value={stats.companies} label={stats.companies === 1 ? "company" : "companies"} />
        <Figure value={stats.byLevel.intern} label="internships" />
        <Figure value={stats.byLevel.graduate} label="graduate" />
        <Figure value={stats.byLevel.junior} label="junior" />
      </div>
      {stats.topStack.length > 0 && (
        <p className="mt-4 text-sm">
          <span className="font-medium">Most asked for: </span>
          {stats.topStack.map((item) => `${item.name} (${item.count})`).join(", ")}
        </p>
      )}
      <p className="mt-2 text-sm">
        <span className="font-medium">Posted pay: </span>
        {stats.pay
          ? `${formatPay(stats.pay)}, in ${stats.pay.count} ${stats.pay.count === 1 ? "listing" : "listings"} that state it`
          : "no listing here states pay"}
      </p>
    </section>
  );
}
