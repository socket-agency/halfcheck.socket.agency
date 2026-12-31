"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { projectApi, taskApi, type ProjectScope } from "@/lib/api-paths";
import { withHumanReview } from "@/lib/reviews";
import { applyMoveLocally, topOf, mergeColumn, restoreTask, type MoveTarget } from "@/lib/board-move";
import type { CreateTaskInput } from "@/lib/schemas/task";
import type { Task, TaskStatus } from "@/lib/types";

/** The board's task list. Starts from what the server rendered; mutations update it in place. */
export function useTasks(scope: ProjectScope, initialTasks: Task[]) {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [error, setError] = useState<string | null>(null);
  const base = projectApi(scope);
  const latestTasks = useRef(tasks);

  useEffect(() => {
    latestTasks.current = tasks;
  }, [tasks]);

  const currentTasks = useCallback(() => latestTasks.current, []);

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
   * the task alone goes back to where it was and the error is rethrown for the caller to show.
   */
  const moveTask = useCallback(
    async (taskId: string, target: MoveTarget) => {
      let original: Task | undefined;
      setTasks((prev) => {
        original = prev.find((candidate) => candidate.id === taskId);
        return applyMoveLocally(prev, taskId, target);
      });
      try {
        const { column } = await apiFetch<{ task: Task; column: Task[] }>(`${taskApi(scope, taskId)}/move`, {
          method: "PATCH",
          json: target,
        });
        setTasks((prev) => mergeColumn(prev, column));
      } catch (failure) {
        setTasks((prev) => (original ? restoreTask(prev, original) : prev));
        throw failure;
      }
    },
    [scope],
  );

  const setTaskStatus = useCallback(
    async (taskId: string, status: TaskStatus, deployNote?: string) => {
      let original: Task | undefined;
      setTasks((prev) => {
        original = prev.find((candidate) => candidate.id === taskId);
        return applyMoveLocally(prev, taskId, topOf(status));
      });
      try {
        const { task } = await apiFetch<{ task: Task }>(taskApi(scope, taskId), { method: "PATCH", json: { status, deployNote } });
        setTasks((prev) => restoreTask(prev, task));
      } catch (failure) {
        setTasks((prev) => (original ? restoreTask(prev, original) : prev));
        throw failure;
      }
    },
    [scope],
  );

  const savingHumanReview = useRef(new Set<string>());
  const setHumanReview = useCallback(
    async (taskId: string, passed: boolean) => {
      if (savingHumanReview.current.has(taskId)) return;
      savingHumanReview.current.add(taskId);
      const setHuman = (value: boolean) =>
        setTasks((prev) => prev.map((candidate) => (candidate.id === taskId ? withHumanReview(candidate, value) : candidate)));
      setHuman(passed);
      try {
        const { task } = await apiFetch<{ task: Task }>(taskApi(scope, taskId), { method: "PATCH", json: { reviews: { human: passed } } });
        setTasks((prev) =>
          prev.map((candidate) => (candidate.id === taskId ? { ...candidate, reviewsPassed: task.reviewsPassed } : candidate)),
        );
      } catch (failure) {
        setHuman(!passed);
        throw failure;
      } finally {
        savingHumanReview.current.delete(taskId);
      }
    },
    [scope],
  );

  const removeTask = useCallback((taskId: string) => {
    setTasks((prev) => prev.filter((candidate) => candidate.id !== taskId));
  }, []);

  return { tasks, error, refresh, createTask, moveTask, setTaskStatus, setHumanReview, currentTasks, replaceTask, removeTask, setTasks };
}
