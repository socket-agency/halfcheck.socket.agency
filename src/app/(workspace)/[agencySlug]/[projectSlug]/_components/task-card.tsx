"use client";

import type { ReactNode } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { formatDueDate, isOverdue } from "@/lib/dates";
import { priorityColors, priorityLabels, teamColors, teamLabels } from "@/lib/task-config";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useProject } from "./project-provider";

export function TaskCard({
  task,
  onOpen,
  dragging = false,
  handle,
}: {
  task: Task;
  onOpen: (taskId: string) => void;
  dragging?: boolean;
  /** A drag handle rendered beside the title; it owns the keyboard path for moving the card. */
  handle?: ReactNode;
}) {
  const { peopleById } = useProject();
  const assignee = task.assignedTo ? peopleById.get(task.assignedTo) : undefined;
  const due = formatDueDate(task.dueDate);
  const overdue = isOverdue(task.dueDate, task.status);

  return (
    <div
      className={cn(
        "group relative rounded-lg border border-border bg-card transition-colors hover:border-foreground/15 has-[button:focus-visible]:border-ring/60",
        task.status === "done" && "opacity-60",
        dragging && "opacity-50 shadow-lg shadow-black/40",
      )}
      style={{ borderLeftWidth: 3, borderLeftColor: priorityColors[task.priority] }}
    >
      <button
        type="button"
        onClick={() => onOpen(task.id)}
        className={cn(
          "block w-full rounded-lg p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          handle && "pr-8",
        )}
      >
        <p className="text-sm leading-snug">{task.title}</p>
        <div className="mt-2.5 flex min-w-0 items-center gap-2">
          <span
            className="rounded px-1.5 py-0.5 text-[11px] font-medium"
            style={{ color: priorityColors[task.priority], backgroundColor: `${priorityColors[task.priority]}1a` }}
          >
            {priorityLabels[task.priority]}
          </span>
          {task.team === "client" ? (
            <span
              className="rounded px-1.5 py-0.5 text-[11px] font-medium"
              style={{ color: teamColors.client, backgroundColor: `${teamColors.client}1a` }}
            >
              {teamLabels.client}
            </span>
          ) : null}
          <span className="flex-1" />
          {due ? (
            <span className={cn("text-[11px] tabular-nums", overdue ? "text-primary" : "text-muted-foreground")}>
              {due}
            </span>
          ) : null}
          {assignee ? <UserAvatar name={assignee.name} avatarUrl={assignee.avatarUrl} size="sm" /> : null}
        </div>
      </button>
      {handle}
    </div>
  );
}
