"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDownWideNarrow, ChevronDown, GripVertical } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cellId } from "@/lib/board-lanes";
import { columnSortLabels, columnSorts, type ColumnSort } from "@/lib/column-sort";
import { statusColors, statusLabels } from "@/lib/task-config";
import type { Task, TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ColumnNewTask, type AddToColumn } from "./column-new-task";
import { TaskCard } from "./task-card";

function SortableCard({
  task,
  onOpen,
  onMoveNext,
  onToggleHumanReview,
  showRepository,
  showFeature,
  showSession,
  draggable,
  droppable,
}: {
  task: Task;
  onOpen: (taskId: string) => void;
  onMoveNext?: (taskId: string) => void;
  onToggleHumanReview?: (taskId: string, passed: boolean) => void;
  showRepository: boolean;
  showFeature: boolean;
  showSession: boolean;
  draggable: boolean;
  droppable: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { task },
    disabled: { draggable: !draggable, droppable: !droppable },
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
        showRepository={showRepository}
        showFeature={showFeature}
        showSession={showSession}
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

const keepCardsInPlace = () => null;

export interface ColumnHeaderProps {
  status: TaskStatus;
  count: number;
  sort: ColumnSort;
  onSortChange: (sort: ColumnSort) => void;
}

export function ColumnHeader({ status, count, sort, onSortChange }: ColumnHeaderProps) {
  const headingId = `column-${status}`;
  const sortHintId = `column-${status}-sort-hint`;
  return (
    <div className="flex items-center gap-2 rounded-lg bg-card py-1 pr-3 pl-1 text-sm font-medium">
      <DropdownMenu>
        <div className="group/sort relative flex max-w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 hover:bg-accent has-[button:focus-visible]:ring-3 has-[button:focus-visible]:ring-ring/50 has-data-popup-open:bg-accent">
          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: statusColors[status] }} />
          <h2 id={headingId} className="truncate">
            {statusLabels[status]}
          </h2>
          {sort === "manual" ? (
            <ChevronDown
              aria-hidden
              className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/sort:opacity-100 group-has-[button:focus-visible]/sort:opacity-100 group-has-data-popup-open/sort:opacity-100 [@media(hover:none)]:opacity-100"
            />
          ) : (
            <span className="flex min-w-0 items-center gap-1 text-xs font-normal text-muted-foreground">
              <ArrowDownWideNarrow aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{columnSortLabels[sort]}</span>
            </span>
          )}
          <DropdownMenuTrigger
            aria-label={`${statusLabels[status]}: order of the cards, ${columnSortLabels[sort]}`}
            className="absolute inset-0 rounded-md outline-none"
          />
        </div>
        <DropdownMenuContent align="start" className="min-w-52">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Order of the cards</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={sort}
              onValueChange={(value) => onSortChange(value as ColumnSort)}
              aria-describedby={sortHintId}
            >
              {columnSorts.map((option) => (
                <DropdownMenuRadioItem key={option} value={option}>
                  {columnSortLabels[option]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
          <p id={sortHintId} className="max-w-52 px-2 pt-1 pb-1.5 text-xs text-muted-foreground">
            {sort === "manual"
              ? "Drag cards to arrange them. Another order only changes what you see in this browser."
              : "A card dropped here takes its place by this order. Choose Manual order to arrange cards by hand."}
          </p>
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
        {count}
      </span>
    </div>
  );
}

export interface ColumnCardsProps {
  status: TaskStatus;
  name: string;
  tasks: Task[];
  sort: ColumnSort;
  onOpen: (taskId: string) => void;
  onMoveNext?: (taskId: string) => void;
  onToggleHumanReview?: (taskId: string, passed: boolean) => void;
  onAddTask?: AddToColumn;
  showRepository: boolean;
  showFeature: boolean;
  showSession: boolean;
  draggable: boolean;
  laneId?: string;
  droppable: boolean;
  highlighted?: boolean;
  emptyLabel?: string;
  scrolls?: boolean;
}

export function ColumnCards({
  status,
  name,
  tasks,
  sort,
  onOpen,
  onMoveNext,
  onToggleHumanReview,
  onAddTask,
  showRepository,
  showFeature,
  showSession,
  draggable,
  laneId,
  droppable,
  highlighted = false,
  emptyLabel = "Nothing here yet.",
  scrolls = false,
}: ColumnCardsProps) {
  const { setNodeRef } = useDroppable({ id: cellId(status, laneId), disabled: !droppable });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex-1 rounded-lg p-1 transition-colors",
        highlighted && "bg-primary/5",
        scrolls && "min-h-[8rem] scroll-pb-12 overflow-y-auto",
      )}
    >
      <ul className="flex flex-col gap-2.5">
        <SortableContext
          items={tasks.map((task) => task.id)}
          strategy={sort === "manual" ? verticalListSortingStrategy : keepCardsInPlace}
        >
          {tasks.map((task) => (
            <SortableCard
              key={task.id}
              task={task}
              onOpen={onOpen}
              onMoveNext={onMoveNext}
              onToggleHumanReview={onToggleHumanReview}
              showRepository={showRepository}
              showFeature={showFeature}
              showSession={showSession}
              draggable={draggable}
              droppable={droppable}
            />
          ))}
        </SortableContext>
        {tasks.length === 0 ? <li className="px-2 py-3 text-xs text-muted-foreground">{emptyLabel}</li> : null}
      </ul>
      {onAddTask ? <ColumnNewTask columnName={name} onAdd={onAddTask} pinned={scrolls} /> : null}
    </div>
  );
}

export function Column({ header, cards }: { header: ColumnHeaderProps; cards: ColumnCardsProps }) {
  return (
    <section aria-labelledby={`column-${header.status}`} className="flex w-72 shrink-0 flex-col gap-3">
      <ColumnHeader {...header} />
      <ColumnCards {...cards} scrolls />
    </section>
  );
}
