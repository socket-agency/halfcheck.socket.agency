"use client";

import { statusColors, statusLabels } from "@/lib/task-config";
import type { Task, TaskStatus } from "@/lib/types";
import { TaskCard } from "./task-card";

export function Column({
  status,
  tasks,
  onOpen,
}: {
  status: TaskStatus;
  tasks: Task[];
  onOpen: (taskId: string) => void;
}) {
  const headingId = `column-${status}`;
  return (
    <section aria-labelledby={headingId} className="flex w-72 shrink-0 flex-col">
      <h2 id={headingId} className="mb-3 flex items-center gap-2 rounded-lg bg-card px-3 py-2 text-sm font-medium">
        <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: statusColors[status] }} />
        {statusLabels[status]}
        <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
          {tasks.length}
        </span>
      </h2>
      <ul className="flex min-h-[8rem] flex-1 flex-col gap-2.5 overflow-y-auto rounded-lg p-1">
        {tasks.map((task) => (
          <li key={task.id}>
            <TaskCard task={task} onOpen={onOpen} />
          </li>
        ))}
        {tasks.length === 0 ? (
          <li className="px-2 py-3 text-xs text-muted-foreground">Nothing here yet.</li>
        ) : null}
      </ul>
    </section>
  );
}
