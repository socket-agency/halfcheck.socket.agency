"use client";

import { useFollowedList } from "@/hooks/use-followed-list";
import { taskApi, type ProjectScope } from "@/lib/api-paths";
import type { TaskEventWithActor } from "@/lib/types";

export function useTaskEvents(scope: ProjectScope, taskId: string) {
  const { items: events, loading, error, current, refresh, follow } = useFollowedList<TaskEventWithActor>({
    url: `${taskApi(scope, taskId)}/events`,
    field: "events",
    failureText: "Could not load activity",
  });
  return { events, loading, error, currentEvents: current, refresh, follow };
}
