"use client";

import type { CSSProperties, ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { FeatureTag } from "@/components/feature-tag";
import { PriorityBadge } from "@/components/priority-badge";
import { RepositoryTag } from "@/components/repository-tag";
import { SessionTag } from "@/components/session-tag";
import { UserAvatar } from "@/components/user-avatar";
import { formatDueDate, isOverdue } from "@/lib/dates";
import { priorityCardClasses } from "@/lib/priority-card";
import { reviewsVisibleTo } from "@/lib/reviews";
import { openSession } from "@/lib/session-view";
import { nextStatus, priorityColors, statusColors, statusLabels, teamColors, teamLabels } from "@/lib/task-config";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useProject } from "./project-provider";
import { ReviewChecks } from "./review-marks";

export function TaskCard({
  task,
  onOpen,
  dragging = false,
  handle,
  onMoveNext,
  onToggleHumanReview,
  showRepository = true,
  showFeature = true,
  showSession = true,
}: {
  task: Task;
  onOpen: (taskId: string) => void;
  dragging?: boolean;
  /** A drag handle rendered beside the title; it owns the keyboard path for moving the card. */
  handle?: ReactNode;
  onMoveNext?: (taskId: string) => void;
  onToggleHumanReview?: (taskId: string, passed: boolean) => void;
  showRepository?: boolean;
  showFeature?: boolean;
  showSession?: boolean;
}) {
  const { peopleById, repositories, features, sessions, role } = useProject();
  const repository = showRepository ? repositories.find((candidate) => candidate.id === task.repositoryId) : undefined;
  const feature = showFeature ? features.find((candidate) => candidate.id === task.featureId) : undefined;
  const session = showSession ? openSession(task.sessionId, sessions) : undefined;
  const inReview = task.status === "in_review";
  const assignee = task.assignedTo ? peopleById.get(task.assignedTo) : undefined;
  const due = formatDueDate(task.dueDate);
  const overdue = isOverdue(task.dueDate, task.status);
  const next = onMoveNext ? nextStatus(task.status) : null;

  return (
    <div
      className={cn(
        "group relative rounded-lg border border-border bg-card transition-colors hover:border-foreground/15 has-[button:focus-visible]:border-ring/60 has-[[data-open-task]:focus-visible]:ring-3 has-[[data-open-task]:focus-visible]:ring-ring/50",
        priorityCardClasses(task.priority),
        task.status === "done" && "opacity-60",
        dragging && "opacity-50 shadow-lg shadow-black/40",
      )}
      style={{ "--priority": priorityColors[task.priority] } as CSSProperties}
    >
      <button
        type="button"
        data-open-task={task.id}
        onClick={() => onOpen(task.id)}
        className={cn(
          "block w-full rounded-lg p-3 text-left outline-none",
          handle && "pr-8",
          inReview && "pb-2",
        )}
      >
        <p className="text-sm leading-snug">{task.title}</p>
        {task.status === "to_deploy" && task.deployNote ? (
          <p className="mt-1 truncate text-xs text-muted-foreground">{task.deployNote}</p>
        ) : null}
        {repository || feature || session ? (
          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {repository ? <RepositoryTag repository={repository} /> : null}
            {feature ? <FeatureTag feature={feature} /> : null}
            {session ? <SessionTag session={session} /> : null}
          </div>
        ) : null}
        <div className="mt-2.5 flex min-w-0 items-center gap-2">
          <PriorityBadge priority={task.priority} />
          {task.team === "client" ? (
            <span
              className="rounded px-1.5 py-0.5 text-[11px] font-medium"
              style={{ color: teamColors.client, backgroundColor: `${teamColors.client}1a` }}
            >
              {teamLabels.client}
            </span>
          ) : null}
          <span className="flex-1" />
          <span
            className={cn(
              "flex min-w-0 items-center gap-2",
              next &&
                "transition-opacity group-hover:opacity-0 [@media(hover:hover)]:group-has-[[data-move-next]:focus-visible]:opacity-0 motion-reduce:transition-none",
            )}
          >
            {due ? (
              <span className={cn("text-[11px] tabular-nums", overdue ? "text-primary" : "text-muted-foreground")}>
                {due}
              </span>
            ) : null}
            {assignee ? <UserAvatar name={assignee.name} avatarUrl={assignee.avatarUrl} size="sm" /> : null}
          </span>
        </div>
      </button>
      {inReview ? (
        <div className="px-3 pb-2.5">
          <ReviewChecks
            size="card"
            kinds={reviewsVisibleTo(role)}
            passed={task.reviewsPassed}
            humanLabel={`Human review of ${task.title}`}
            onToggleHuman={onToggleHumanReview ? (passed) => onToggleHumanReview(task.id, passed) : undefined}
          />
        </div>
      ) : null}
      {handle}
      {next ? (
        <button
          type="button"
          data-move-next
          aria-label={`Move ${task.title} to ${statusLabels[next]}`}
          onClick={(event) => {
            if (event.detail <= 1) onMoveNext?.(task.id);
          }}
          style={{ "--next-status": statusColors[next] } as CSSProperties}
          className={cn(
            "absolute right-2 flex h-7 w-fit items-center gap-1.5 rounded-full border border-input bg-popover px-2.5 text-xs font-medium whitespace-nowrap opacity-0 outline-none transition-[opacity,background-color,border-color,color,scale] group-hover:opacity-100 hover:border-(--next-status) hover:bg-(--next-status) hover:text-background focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.96] motion-reduce:transition-none [@media(hover:none)]:static [@media(hover:none)]:mr-3 [@media(hover:none)]:mb-2.5 [@media(hover:none)]:ml-auto [@media(hover:none)]:opacity-100",
            inReview ? "bottom-10.5" : "bottom-2",
          )}
        >
          {statusLabels[next]}
          <ArrowRight aria-hidden className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}
