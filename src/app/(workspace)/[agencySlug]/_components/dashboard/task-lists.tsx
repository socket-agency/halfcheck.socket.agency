import Link from "next/link";
import type { BoardSummary, StaleTask } from "@/lib/data/summary";
import { formatRelativeTime } from "@/lib/dates";
import { stalenessConfig } from "@/lib/staleness";
import { priorityLabels, statusLabels } from "@/lib/task-config";

type HrefFor = (task: { id: string; projectId: string }) => string | null;

function TaskRow({ href, children }: { href: string | null; children: React.ReactNode }) {
  const className =
    "flex items-center justify-between gap-3 rounded-lg px-3 py-2 outline-none transition-colors hover:bg-accent focus-visible:bg-accent";
  return href ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

export function RecentlyCompleted({ items, hrefFor }: { items: BoardSummary["recentlyCompleted"]; hrefFor: HrefFor }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="text-sm font-medium">Recently completed</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nothing finished yet.</p>
      ) : (
        <ul className="mt-3 -mx-3 space-y-1">
          {items.map((task) => (
            <li key={task.id}>
              <TaskRow href={hrefFor(task)}>
                <span className="truncate text-sm">{task.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatRelativeTime(task.updatedAt)}</span>
              </TaskRow>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function StaleTasks({ items, hrefFor }: { items: StaleTask[]; hrefFor: HrefFor }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="text-sm font-medium">Stale tasks</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Every open task was touched in the last week.</p>
      ) : (
        <ul className="mt-3 -mx-3 space-y-1">
          {items.map((task) => {
            const level = stalenessConfig[task.stalenessLevel];
            return (
              <li key={task.id}>
                <TaskRow href={hrefFor(task)}>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span
                        className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium"
                        style={{ color: level.color, backgroundColor: `${level.color}1a` }}
                      >
                        {level.label}
                      </span>
                      <span className="truncate text-sm">{task.title}</span>
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">
                      {statusLabels[task.status]}, {priorityLabels[task.priority].toLowerCase()} priority
                    </span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{task.daysSinceUpdate}d</span>
                </TaskRow>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
