"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api-client";
import { taskApi, type ProjectScope } from "@/lib/api-paths";
import type { UpdateTaskInput } from "@/lib/schemas/task";
import type { Task } from "@/lib/types";

const describeFailure = (failure: unknown): string =>
  failure instanceof ApiError && failure.status === 404
    ? "This task no longer exists."
    : failure instanceof Error
      ? failure.message
      : "Could not load the task";

/** One task for the detail dialog. `initial` (from the board) avoids a loading flash. */
export function useTask(scope: ProjectScope, taskId: string, initial: Task | null) {
  const [task, setTask] = useState<Task | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const url = taskApi(scope, taskId);

  const refresh = useCallback(async () => {
    try {
      const { task: fresh } = await apiFetch<{ task: Task }>(url);
      setTask(fresh);
      setError(null);
    } catch (failure) {
      setError(describeFailure(failure));
    }
  }, [url]);

  useEffect(() => {
    if (initial !== null) return;
    let active = true;
    apiFetch<{ task: Task }>(url)
      .then(({ task: fresh }) => {
        if (!active) return;
        setTask(fresh);
        setError(null);
      })
      .catch((failure: unknown) => {
        if (active) setError(describeFailure(failure));
      });
    return () => {
      active = false;
    };
  }, [initial, url]);

  const update = useCallback(
    async (updates: UpdateTaskInput): Promise<Task> => {
      const { task: updated } = await apiFetch<{ task: Task }>(url, { method: "PATCH", json: updates });
      setTask(updated);
      return updated;
    },
    [url],
  );

  const remove = useCallback(async () => {
    await apiFetch(url, { method: "DELETE" });
  }, [url]);

  return { task, error, refresh, update, remove };
}
