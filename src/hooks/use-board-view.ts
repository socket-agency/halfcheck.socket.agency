"use client";

import { useCallback, useMemo } from "react";
import { useStoredValue } from "@/hooks/use-stored-value";
import { boardViewStorageKey, parseBoardPreference, withBoardView, type BoardView } from "@/lib/board-view";

export function useBoardView(projectId: string) {
  const [stored, update] = useStoredValue(boardViewStorageKey(projectId));
  const { view } = useMemo(() => parseBoardPreference(stored), [stored]);
  const setView = useCallback((next: BoardView) => update((current) => withBoardView(current, next)), [update]);
  return { view, setView };
}
