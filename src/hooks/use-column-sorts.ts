"use client";

import { useCallback, useMemo } from "react";
import { useStoredValue } from "@/hooks/use-stored-value";
import { columnSortStorageKey, parseColumnSorts, withColumnSort, type ColumnSort, type ColumnSorts } from "@/lib/column-sort";
import type { TaskStatus } from "@/lib/types";

export function useColumnSorts(projectId: string): {
  sorts: ColumnSorts;
  setSort: (status: TaskStatus, sort: ColumnSort) => void;
} {
  const [stored, update] = useStoredValue(columnSortStorageKey(projectId));
  const sorts = useMemo(() => parseColumnSorts(stored), [stored]);
  const setSort = useCallback(
    (status: TaskStatus, sort: ColumnSort) => update((current) => withColumnSort(current, status, sort)),
    [update],
  );
  return { sorts, setSort };
}
