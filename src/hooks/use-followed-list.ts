"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, endedAccess } from "@/lib/api-client";
import { FAILURES_BEFORE_ERROR, answerDeadline, createAnswerGuard, keepUnchanged, type FollowAnswer } from "@/lib/live-answer";

const REFRESH_ATTEMPTS = 3;

interface FollowedListOptions<T> {
  url: string;
  field: string;
  failureText: string;
  initial?: T[];
  enabled?: boolean;
  countsAsChange?: (shown: readonly T[], fresh: readonly T[]) => boolean;
}

const always = () => true;

export function useFollowedList<T extends { id: string }>({ url, field, failureText, initial, enabled = true, countsAsChange = always }: FollowedListOptions<T>) {
  const [items, replaceItems] = useState<T[]>(initial ?? []);
  const [loading, setLoading] = useState(initial === undefined);
  const [error, setError] = useState<string | null>(null);
  const [guard] = useState(createAnswerGuard);
  const latest = useRef(items);
  const failuresInARow = useRef(0);
  const loadsItself = initial === undefined && enabled;

  useEffect(() => {
    latest.current = items;
  }, [items]);

  const current = useCallback(() => latest.current, []);

  const setItems = useCallback(
    (update: React.SetStateAction<T[]>) => {
      guard.changed();
      replaceItems(update);
    },
    [guard],
  );

  const ask = useCallback(async (signal?: AbortSignal): Promise<FollowAnswer> => {
    const request = guard.startRequest();
    const answer = await apiFetch<Record<string, T[]>>(url, { signal: answerDeadline(signal) });
    failuresInARow.current = 0;
    setError(null);
    if (!request.accept()) return "missed";
    const next = keepUnchanged(latest.current, answer[field]);
    if (next === latest.current) return "unchanged";
    const changed = countsAsChange(latest.current, next);
    latest.current = next;
    replaceItems(next);
    return changed ? "changed" : "unchanged";
  }, [url, field, guard, countsAsChange]);

  const describe = useCallback((failure: unknown) => endedAccess(failure) ?? (failure instanceof Error ? failure.message : failureText), [failureText]);

  const refresh = useCallback(async () => {
    try {
      for (let attempt = 0; attempt < REFRESH_ATTEMPTS; attempt += 1) {
        if ((await ask()) !== "missed") break;
      }
    } catch (failure) {
      setError(describe(failure));
    } finally {
      setLoading(false);
    }
  }, [ask, describe]);

  const follow = useCallback(async (signal?: AbortSignal): Promise<FollowAnswer> => {
    try {
      return await ask(signal);
    } catch (failure) {
      if (signal?.aborted) return "missed";
      const ended = endedAccess(failure);
      if (ended) {
        setError(ended);
        return "ended";
      }
      failuresInARow.current += 1;
      if (failuresInARow.current >= FAILURES_BEFORE_ERROR) setError(describe(failure));
      return "missed";
    }
  }, [ask, describe]);

  useEffect(() => {
    if (loadsItself) void refresh();
  }, [loadsItself, refresh]);

  return { items, loading, error, guard, current, setItems, refresh, follow };
}
