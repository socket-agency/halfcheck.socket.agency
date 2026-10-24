"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { taskApi, type ProjectScope } from "@/lib/api-paths";
import type { TaskEventWithActor } from "@/lib/types";

export function useTaskEvents(scope: ProjectScope, taskId: string) {
  const [events, setEvents] = useState<TaskEventWithActor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const url = `${taskApi(scope, taskId)}/events`;

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch<{ events: TaskEventWithActor[] }>(url);
      setEvents(data.events);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load activity");
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { events, loading, error, refresh };
}
