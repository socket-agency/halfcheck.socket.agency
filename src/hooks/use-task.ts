"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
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
export function useTask(scope: ProjectScope, taskId: string, initial: Task | null, onLoaded?: (task: Task) => void) {
  const onFresh = useEffectEvent((fresh: Task) => onLoaded?.(fresh));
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

  const savedSinceOpen = useRef(false);
  const openedWith = useRef(initial);

  useEffect(() => {
    let active = true;
    savedSinceOpen.current = false;
    apiFetch<{ task: Task }>(url)
      .then(({ task: fresh }) => {
        if (!active || savedSinceOpen.current) return;
        setError(null);
        const shown = openedWith.current;
        if (shown && Date.parse(String(fresh.updatedAt)) < Date.parse(String(shown.updatedAt))) return;
        setTask(fresh);
        onFresh(fresh);
      })
      .catch((failure: unknown) => {
        if (active && !savedSinceOpen.current) setError(describeFailure(failure));
      });
    return () => {
      active = false;
    };
  }, [url]);

  const update = useCallback(
    async (updates: UpdateTaskInput): Promise<Task> => {
      savedSinceOpen.current = true;
      try {
        const { task: updated } = await apiFetch<{ task: Task }>(url, { method: "PATCH", json: updates });
        setTask(updated);
        return updated;
      } catch (failure) {
        void refresh();
        throw failure;
      }
    },
    [url, refresh],
  );

  const remove = useCallback(async () => {
    await apiFetch(url, { method: "DELETE" });
  }, [url]);

  return { task, error, refresh, update, remove };
}
