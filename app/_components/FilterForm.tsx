// The "can I apply?" filters. A plain HTML form that reloads the same page
// with the choices in the address (?level=intern&year=2027&lang=en…), so it
// needs no JavaScript and every filtered list has its own shareable link.
import Link from "next/link";
import { EARLY_LEVELS, isFiltered, LANGUAGE_NAMES, LEVEL_LABELS, WORK_MODES, type Filters } from "../../lib/public/jobs";

const MODE_LABELS = { onsite: "On site", hybrid: "Hybrid", remote: "Remote" } as const;

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-medium">{title}</legend>
      <div className="flex flex-col gap-1 text-sm">{children}</div>
    </fieldset>
  );
}

function Check({ name, value, label, checked }: { name: string; value: string; label: string; checked: boolean }) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" name={name} value={value} defaultChecked={checked} className="size-4" />
      {label}
    </label>
  );
}

export function FilterForm({ filters, path, thisYear }: { filters: Filters; path: string; thisYear: number }) {
  const years = Array.from({ length: 6 }, (_, i) => thisYear + i);
  return (
    <form method="get" action={path} className="rounded-lg border border-foreground/15 p-4">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
        <Group title="Level">
          {EARLY_LEVELS.map((level) => (
            <Check key={level} name="level" value={level} label={LEVEL_LABELS[level]} checked={filters.levels.includes(level)} />
          ))}
        </Group>
        <Group title="I graduate in">
          <select name="year" defaultValue={filters.gradYear ?? ""} className="rounded border border-foreground/30 bg-background px-2 py-1">
            <option value="">Any year</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
          <span className="text-xs opacity-60">Hides jobs that state other years.</span>
        </Group>
        <Group title="I speak">
          {Object.entries(LANGUAGE_NAMES).map(([code, name]) => (
            <Check key={code} name="lang" value={code} label={name} checked={filters.languages.includes(code)} />
          ))}
        </Group>
        <Group title="Work">
          {WORK_MODES.map((mode) => (
            <Check key={mode} name="mode" value={mode} label={MODE_LABELS[mode as keyof typeof MODE_LABELS]} checked={filters.modes.includes(mode)} />
          ))}
          <Check name="visa" value="1" label="I need visa sponsorship" checked={filters.needsVisa} />
          <span className="text-xs opacity-60">These two only show jobs that say so.</span>
        </Group>
        <Group title="Sort by">
          <select name="sort" defaultValue={filters.sort} className="rounded border border-foreground/30 bg-background px-2 py-1">
            <option value="deadline">Deadline</option>
            <option value="newest">Newest</option>
          </select>
        </Group>
      </div>
      <div className="mt-4 flex items-center gap-4">
        <button type="submit" className="rounded bg-foreground px-4 py-1.5 text-sm font-medium text-background">
          Show jobs
        </button>
        {isFiltered(filters) && (
          <Link href={path} className="text-sm underline">
            Reset
          </Link>
        )}
      </div>
    </form>
  );
}
