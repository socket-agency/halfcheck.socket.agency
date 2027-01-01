"use client";

import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { RepositoryLabel } from "@/components/repository-tag";
import { cellName, type Lane } from "@/lib/board-lanes";
import { taskStatuses, type Task, type TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const HEADER_CLASSES = "flex h-8 max-w-full min-w-0 items-center gap-2 rounded-md px-2 text-sm font-medium";

function LaneHeader({
  lane,
  open,
  cellsId,
  onToggle,
}: {
  lane: Lane<Task>;
  open: boolean;
  cellsId: string;
  onToggle?: () => void;
}) {
  const label = (
    <>
      <RepositoryLabel repository={lane.repository} />
      <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
        {lane.count}
        <span className="sr-only"> {lane.count === 1 ? "task" : "tasks"}</span>
      </span>
    </>
  );
  return (
    <h2 className="sticky left-0 mb-1 w-fit max-w-[calc(100vw-2rem)]">
      {onToggle ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={cellsId}
          onClick={onToggle}
          className={cn(
            HEADER_CLASSES,
            "outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11",
          )}
        >
          <ChevronRight
            aria-hidden
            className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-90")}
          />
          {label}
        </button>
      ) : (
        <span className={HEADER_CLASSES}>{label}</span>
      )}
    </h2>
  );
}

export function BoardLanes({
  lanes,
  collapsedLanes,
  draggedLaneId,
  onCollapse,
  renderHeader,
  renderCell,
}: {
  lanes: Lane<Task>[];
  collapsedLanes: readonly string[];
  draggedLaneId?: string;
  onCollapse: (laneId: string, collapsed: boolean) => void;
  renderHeader: (status: TaskStatus) => ReactNode;
  renderCell: (status: TaskStatus, lane: Lane<Task>) => ReactNode;
}) {
  const collapsible = lanes.length > 1;
  return (
    <div className="w-max min-w-full pb-16">
      <div className="sticky -top-4 z-10 -mt-4 flex gap-4 bg-background pt-4 pb-3 sm:-top-6 sm:-mt-6 sm:pt-6">
        {taskStatuses.map((status) => (
          <div key={status} className="w-72 shrink-0">
            {renderHeader(status)}
          </div>
        ))}
      </div>
      {lanes.map((lane) => {
        const { id, name } = lane.repository;
        const open = !collapsible || !collapsedLanes.includes(id);
        const cellsId = `lane-${id}-cells`;
        return (
          <section
            key={id}
            aria-label={name}
            className={cn(
              "border-t border-border py-2 transition-opacity first-of-type:border-t-0 first-of-type:pt-0 motion-reduce:transition-none",
              draggedLaneId !== undefined && draggedLaneId !== id && "opacity-40",
            )}
          >
            <LaneHeader
              lane={lane}
              open={open}
              cellsId={cellsId}
              onToggle={collapsible ? () => onCollapse(id, open) : undefined}
            />
            <div id={cellsId} className={open ? "flex gap-4" : "hidden"}>
              {taskStatuses.map((status) => (
                <div
                  key={status}
                  role="group"
                  aria-label={cellName(status, lane.repository)}
                  className="flex w-72 shrink-0 flex-col"
                >
                  {renderCell(status, lane)}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
