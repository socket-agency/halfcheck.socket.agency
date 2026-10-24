import { Meter } from "./meter";

export interface DistributionRow {
  key: string;
  label: string;
  color: string;
  count: number;
}

export function Distribution({ title, rows, total }: { title: string; rows: DistributionRow[]; total: number }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="text-sm font-medium">{title}</h2>
      <ul className="mt-4 space-y-3">
        {rows.map((row) => (
          <li key={row.key}>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
              <span className="flex items-center gap-2 text-muted-foreground">
                <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: row.color }} />
                {row.label}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {row.count}
                {total > 0 ? <span className="ml-1 opacity-70">({Math.round((row.count / total) * 100)}%)</span> : null}
              </span>
            </div>
            <Meter value={row.count} max={total} color={row.color} label={`${row.label}: ${row.count} of ${total}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}
