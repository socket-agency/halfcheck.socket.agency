"use client";

import { useCallback, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { projectApi, taskApi, type ProjectScope } from "@/lib/api-paths";
import { applyMoveLocally, mergeColumn, type MoveTarget } from "@/lib/board-move";
import type { CreateTaskInput } from "@/lib/schemas/task";
import type { Task } from "@/lib/types";

/** The board's task list. Starts from what the server rendered; mutations update it in place. */
export function useTasks(scope: ProjectScope, initialTasks: Task[]) {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [error, setError] = useState<string | null>(null);
  const base = projectApi(scope);

  const refresh = useCallback(async () => {
    try {
      const { tasks: fresh } = await apiFetch<{ tasks: Task[] }>(`${base}/tasks`);
      setTasks(fresh);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load tasks");
    }
  }, [base]);

  const createTask = useCallback(
    async (input: Partial<CreateTaskInput> & { title: string }): Promise<Task> => {
      const { task } = await apiFetch<{ task: Task }>(`${base}/tasks`, { json: input });
      setTasks((prev) => [...prev, task]);
      return task;
    },
    [base],
  );

  const replaceTask = useCallback((task: Task) => {
    setTasks((prev) => prev.map((candidate) => (candidate.id === task.id ? task : candidate)));
  }, []);

  /**
   * Optimistically places the task, then asks the server to do it for real.
   * The server answers with the whole target column, which wins; on failure
   * the previous list is restored and the error is rethrown for the caller to show.
   */
  const moveTask = useCallback(
    async (taskId: string, target: MoveTarget) => {
      let previous: Task[] = [];
      setTasks((prev) => {
        previous = prev;
        return applyMoveLocally(prev, taskId, target);
      });
      try {
        const { column } = await apiFetch<{ task: Task; column: Task[] }>(`${taskApi(scope, taskId)}/move`, {
          method: "PATCH",
          json: target,
        });
        setTasks((prev) => mergeColumn(prev, column));
      } catch (failure) {
        setTasks(previous);
        throw failure;
      }
    },
    [scope],
  );

  const removeTask = useCallback((taskId: string) => {
    setTasks((prev) => prev.filter((candidate) => candidate.id !== taskId));
  }, []);

  return { tasks, error, refresh, createTask, moveTask, replaceTask, removeTask, setTasks };
}
