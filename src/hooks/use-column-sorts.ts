"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { columnSortStorageKey, parseColumnSorts, withColumnSort, type ColumnSort, type ColumnSorts } from "@/lib/column-sort";
import type { TaskStatus } from "@/lib/types";

const CHANGED_IN_THIS_TAB = "column-sorts-changed";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED_IN_THIS_TAB, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED_IN_THIS_TAB, onChange);
  };
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useColumnSorts(projectId: string): {
  sorts: ColumnSorts;
  setSort: (status: TaskStatus, sort: ColumnSort) => void;
} {
  const key = columnSortStorageKey(projectId);
  const stored = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const sorts = useMemo(() => parseColumnSorts(stored), [stored]);
  const setSort = useCallback(
    (status: TaskStatus, sort: ColumnSort) => {
      try {
        window.localStorage.setItem(key, withColumnSort(read(key), status, sort));
      } catch {
        return;
      }
      window.dispatchEvent(new Event(CHANGED_IN_THIS_TAB));
    },
    [key],
  );
  return { sorts, setSort };
}
