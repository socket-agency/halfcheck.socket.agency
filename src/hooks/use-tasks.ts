"use client";

import { useCallback, useRef } from "react";
import { useFollowedList } from "@/hooks/use-followed-list";
import { apiFetch } from "@/lib/api-client";
import { projectApi, taskApi, type ProjectScope } from "@/lib/api-paths";
import { withHumanReview } from "@/lib/reviews";
import { applyMoveLocally, topOf, mergeColumn, restoreTask, type MoveTarget } from "@/lib/board-move";
import type { PlacedCreateTaskInput } from "@/lib/schemas/task";
import type { Task, TaskStatus } from "@/lib/types";

/** The board's task list. Starts from what the server rendered; mutations update it in place. */
export function useTasks(scope: ProjectScope, initialTasks: Task[]) {
  const url = `${projectApi(scope)}/tasks`;
  const {
    items: tasks,
    error,
    guard,
    current: currentTasks,
    setItems: setTasks,
    refresh,
    follow,
  } = useFollowedList<Task>({ url, field: "tasks", failureText: "Could not load tasks", initial: initialTasks });

  const createTask = useCallback(
    (input: Partial<PlacedCreateTaskInput> & { title: string }): Promise<Task> =>
      guard.whileSaving(async () => {
        const { task } = await apiFetch<{ task: Task }>(url, { json: input });
        setTasks((prev) => [...prev, task]);
        return task;
      }),
    [url, guard, setTasks],
  );

  const replaceTask = useCallback((task: Task) => {
    setTasks((prev) => prev.map((candidate) => (candidate.id === task.id ? task : candidate)));
  }, [setTasks]);

  /**
   * Optimistically places the task, then asks the server to do it for real.
   * The server answers with the whole target column, which wins; on failure
   * the task alone goes back to where it was and the error is rethrown for the caller to show.
   */
  const moveTask = useCallback(
    (taskId: string, target: MoveTarget) =>
      guard.whileSaving(async () => {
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
      }),
    [scope, guard, setTasks],
  );

  const setTaskStatus = useCallback(
    (taskId: string, status: TaskStatus, deployNote?: string) =>
      guard.whileSaving(async () => {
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
      }),
    [scope, guard, setTasks],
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
        const { task } = await guard.whileSaving(() =>
          apiFetch<{ task: Task }>(taskApi(scope, taskId), { method: "PATCH", json: { reviews: { human: passed } } }),
        );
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
    [scope, guard, setTasks],
  );

  const removeTask = useCallback((taskId: string) => {
    setTasks((prev) => prev.filter((candidate) => candidate.id !== taskId));
  }, [setTasks]);

  return {
    tasks,
    error,
    refresh,
    follow,
    holdTasks: guard.hold,
    createTask,
    moveTask,
    setTaskStatus,
    setHumanReview,
    currentTasks,
    replaceTask,
    removeTask,
  };
}
