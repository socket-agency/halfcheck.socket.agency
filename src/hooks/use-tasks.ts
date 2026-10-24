"use client";

import { useCallback, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { projectApi, type ProjectScope } from "@/lib/api-paths";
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

  const removeTask = useCallback((taskId: string) => {
    setTasks((prev) => prev.filter((candidate) => candidate.id !== taskId));
  }, []);

  return { tasks, error, refresh, createTask, replaceTask, removeTask, setTasks };
}
