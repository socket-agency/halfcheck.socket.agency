"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { ApiError, apiFetch, endedAccess } from "@/lib/api-client";
import { taskApi, type ProjectScope } from "@/lib/api-paths";
import { FAILURES_BEFORE_ERROR, answerDeadline, createAnswerGuard, sameContent, type FollowAnswer } from "@/lib/live-answer";
import type { UpdateTaskInput } from "@/lib/schemas/task";
import type { SessionReading } from "@/lib/session-view";
import type { Task } from "@/lib/types";

interface TaskAnswer {
  task: Task;
  session: SessionReading | null;
}

const sameReading = (a: SessionReading | null, b: SessionReading | null) => (a && b ? sameContent(a, b) : a === b);

const isGone = (failure: unknown) => failure instanceof ApiError && failure.status === 404;

const describeFailure = (failure: unknown): string =>
  isGone(failure)
    ? "This task no longer exists."
    : (endedAccess(failure) ?? (failure instanceof Error ? failure.message : "Could not load the task"));

/** One task for the detail dialog. `initial` (from the board) avoids a loading flash. */
export function useTask(scope: ProjectScope, taskId: string, initial: Task | null, onLoaded?: (task: Task) => void) {
  const onFresh = useEffectEvent((fresh: Task) => onLoaded?.(fresh));
  const [task, setTask] = useState<Task | null>(initial);
  const [reading, setReading] = useState<SessionReading | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = taskApi(scope, taskId);

  const [guard] = useState(createAnswerGuard);
  const shown = useRef(initial);
  const shownReading = useRef<SessionReading | null>(null);
  const failuresInARow = useRef(0);

  const show = useCallback((next: Task) => {
    shown.current = next;
    setTask(next);
  }, []);

  const showReading = useCallback((next: SessionReading | null): boolean => {
    if (sameReading(shownReading.current, next)) return false;
    shownReading.current = next;
    setReading(next);
    return true;
  }, []);

  const follow = useCallback(async (signal?: AbortSignal): Promise<FollowAnswer> => {
    const request = guard.startRequest();
    try {
      const { task: fresh, session } = await apiFetch<TaskAnswer>(url, { signal: answerDeadline(signal) });
      failuresInARow.current = 0;
      if (!request.accept()) return "missed";
      setError(null);
      const readingChanged = showReading(session);
      if (shown.current && sameContent(shown.current, fresh)) return readingChanged ? "changed" : "unchanged";
      show(fresh);
      return "changed";
    } catch (failure) {
      if (signal?.aborted) return "missed";
      failuresInARow.current += 1;
      const certain = endedAccess(failure) !== null || failuresInARow.current >= FAILURES_BEFORE_ERROR;
      if (certain && request.isCurrent()) setError(describeFailure(failure));
      return endedAccess(failure) ? "ended" : "missed";
    }
  }, [url, guard, show, showReading]);

  useEffect(() => {
    let active = true;
    const request = guard.startRequest();
    apiFetch<TaskAnswer>(url)
      .then(({ task: fresh, session }) => {
        if (!active || !request.accept()) return;
        setError(null);
        showReading(session);
        const before = shown.current;
        if (before && Date.parse(String(fresh.updatedAt)) < Date.parse(String(before.updatedAt))) return;
        show(fresh);
        onFresh(fresh);
      })
      .catch((failure: unknown) => {
        if (active && request.isCurrent()) setError(describeFailure(failure));
      });
    return () => {
      active = false;
    };
  }, [url, guard, show, showReading]);

  const update = useCallback(
    async (updates: UpdateTaskInput): Promise<Task> => {
      try {
        return await guard.whileSaving(async () => {
          const { task: updated } = await apiFetch<{ task: Task }>(url, { method: "PATCH", json: updates });
          show(updated);
          return updated;
        });
      } catch (failure) {
        void follow();
        throw failure;
      }
    },
    [url, guard, show, follow],
  );

  const remove = useCallback(async () => {
    await guard.whileSaving(() => apiFetch(url, { method: "DELETE" }));
  }, [url, guard]);

  return { task, reading, error, follow, update, remove };
}
