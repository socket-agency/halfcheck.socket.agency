"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { statusColors, statusLabels } from "@/lib/task-config";
import type { Task, TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { TaskCard } from "./task-card";

function SortableCard({
  task,
  onOpen,
  onMoveNext,
  onToggleHumanReview,
  draggable,
}: {
  task: Task;
  onOpen: (taskId: string) => void;
  onMoveNext?: (taskId: string) => void;
  onToggleHumanReview?: (taskId: string, passed: boolean) => void;
  draggable: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { task },
    disabled: !draggable,
  });
  // Pointer drags start anywhere on the card; the grip owns the keyboard path and the ARIA
  // attributes, so the card's own button is never nested inside another interactive element.
  // dnd-kit marks the native event once a sensor claims it, so the bubbled listener is a no-op.
  const pointerListeners = draggable ? listeners : undefined;
  const reducedMotion = usePrefersReducedMotion();
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition: reducedMotion ? undefined : transition }}
      {...pointerListeners}
    >
      <TaskCard
        task={task}
        onOpen={onOpen}
        onMoveNext={isDragging ? undefined : onMoveNext}
        onToggleHumanReview={isDragging ? undefined : onToggleHumanReview}
        dragging={isDragging}
        handle={
          draggable ? (
            <button
              ref={setActivatorNodeRef}
              type="button"
              aria-label={`Drag ${task.title}`}
              className={cn(
                "absolute top-2 right-1.5 flex size-6 cursor-grab touch-none items-center justify-center rounded text-muted-foreground/50 outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                isDragging && "cursor-grabbing",
              )}
              {...attributes}
              {...listeners}
            >
              <GripVertical aria-hidden className="size-4" />
            </button>
          ) : undefined
        }
      />
    </li>
  );
}

export function Column({
  status,
  tasks,
  onOpen,
  onMoveNext,
  onToggleHumanReview,
  draggable,
  highlighted = false,
  emptyLabel = "Nothing here yet.",
}: {
  status: TaskStatus;
  tasks: Task[];
  onOpen: (taskId: string) => void;
  onMoveNext?: (taskId: string) => void;
  onToggleHumanReview?: (taskId: string, passed: boolean) => void;
  draggable: boolean;
  highlighted?: boolean;
  emptyLabel?: string;
}) {
  const { setNodeRef } = useDroppable({ id: status, disabled: !draggable });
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
      <ul
        ref={setNodeRef}
        className={cn(
          "flex min-h-[8rem] flex-1 flex-col gap-2.5 overflow-y-auto rounded-lg p-1 transition-colors",
          highlighted && "bg-primary/5",
        )}
      >
        <SortableContext items={tasks.map((task) => task.id)} strategy={verticalListSortingStrategy}>
          {tasks.map((task) => (
            <SortableCard
              key={task.id}
              task={task}
              onOpen={onOpen}
              onMoveNext={onMoveNext}
              onToggleHumanReview={onToggleHumanReview}
              draggable={draggable}
            />
          ))}
        </SortableContext>
        {tasks.length === 0 ? <li className="px-2 py-3 text-xs text-muted-foreground">{emptyLabel}</li> : null}
      </ul>
    </section>
  );
}
