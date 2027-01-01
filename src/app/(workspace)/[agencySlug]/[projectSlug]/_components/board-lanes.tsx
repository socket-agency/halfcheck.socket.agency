"use client";

import type { ReactNode } from "react";
import { RepositoryLabel } from "@/components/repository-tag";
import { cellName, type Lane } from "@/lib/board-lanes";
import { taskStatuses, type Task, type TaskStatus } from "@/lib/types";

export function BoardLanes({
  lanes,
  renderHeader,
  renderCell,
}: {
  lanes: Lane<Task>[];
  renderHeader: (status: TaskStatus) => ReactNode;
  renderCell: (status: TaskStatus, lane: Lane<Task>) => ReactNode;
}) {
  return (
    <div className="w-max min-w-full pb-16">
      <div className="sticky top-0 z-10 -mt-2 flex gap-4 bg-background pt-2 pb-3">
        {taskStatuses.map((status) => (
          <div key={status} className="w-72 shrink-0">
            {renderHeader(status)}
          </div>
        ))}
      </div>
      {lanes.map((lane) => {
        const headingId = `lane-${lane.repository.id}`;
        return (
          <section key={lane.repository.id} aria-labelledby={headingId} className="border-t border-border py-2 first-of-type:border-t-0 first-of-type:pt-0">
            <div className="sticky left-4 mb-1 flex h-8 w-fit max-w-[calc(100vw-2rem)] items-center gap-2 px-2 text-sm font-medium sm:left-6">
              <h2 id={headingId} className="min-w-0">
                <RepositoryLabel repository={lane.repository} />
              </h2>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {lane.count}
                <span className="sr-only"> {lane.count === 1 ? "task" : "tasks"}</span>
              </span>
            </div>
            <div className="flex gap-4">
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
