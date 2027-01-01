"use client";

import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cellName, type Lane, type LaneEntry } from "@/lib/board-lanes";
import { taskStatuses, type Task, type TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export const BESIDE_THE_LANES = "sticky left-0 w-fit max-w-[min(42rem,calc(100vw-2rem))]";
const HEADER_CLASSES = "flex h-8 max-w-full min-w-0 items-center gap-2 rounded-md px-2 text-sm font-medium";

function LaneHeader({
  lane,
  name,
  open,
  cellsId,
  onToggle,
}: {
  lane: Lane<Task>;
  name: ReactNode;
  open: boolean;
  cellsId: string;
  onToggle?: () => void;
}) {
  const label = (
    <>
      {name}
      <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
        {lane.count}
        <span className="sr-only"> {lane.count === 1 ? "task" : "tasks"}</span>
      </span>
    </>
  );
  return (
    <h2 className="min-w-0">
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

export interface BoardLanesProps {
  lanes: Lane<Task>[];
  intro?: ReactNode;
  footer?: ReactNode;
  collapsedLanes: readonly string[];
  draggedLaneId?: string | null;
  onCollapse: (laneId: string, collapsed: boolean) => void;
  renderLaneName: (entry: LaneEntry) => ReactNode;
  renderLaneHeading?: (entry: LaneEntry, heading: ReactNode) => ReactNode;
  renderHeader: (status: TaskStatus) => ReactNode;
  renderCell: (status: TaskStatus, lane: Lane<Task>) => ReactNode;
}

export function BoardLanes({
  lanes,
  intro,
  footer,
  collapsedLanes,
  draggedLaneId,
  onCollapse,
  renderLaneName,
  renderLaneHeading = (_, heading) => heading,
  renderHeader,
  renderCell,
}: BoardLanesProps) {
  const collapsible = lanes.length > 1;
  return (
    <div className="w-max min-w-full pb-16">
      {intro}
      {lanes.length > 0 ? (
        <div className="sticky -top-4 z-10 -mt-4 flex gap-4 bg-background pt-4 pb-3 sm:-top-6 sm:-mt-6 sm:pt-6">
          {taskStatuses.map((status) => (
            <div key={status} className="w-72 shrink-0">
              {renderHeader(status)}
            </div>
          ))}
        </div>
      ) : null}
      {lanes.map((lane) => {
        const { id, name } = lane.entry;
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
            <div className="sticky left-0 mb-1 w-fit max-w-[calc(100vw-2rem)]">
              {renderLaneHeading(
                lane.entry,
                <LaneHeader
                  lane={lane}
                  name={renderLaneName(lane.entry)}
                  open={open}
                  cellsId={cellsId}
                  onToggle={collapsible ? () => onCollapse(id, open) : undefined}
                />,
              )}
            </div>
            <div id={cellsId} className={open ? "flex gap-4" : "hidden"}>
              {taskStatuses.map((status) => (
                <div
                  key={status}
                  role="group"
                  aria-label={cellName(status, lane.entry)}
                  className="flex w-72 shrink-0 flex-col"
                >
                  {renderCell(status, lane)}
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {footer}
    </div>
  );
}
