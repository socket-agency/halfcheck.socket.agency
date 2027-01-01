"use client";

import { useCallback, useMemo } from "react";
import { useStoredValue } from "@/hooks/use-stored-value";
import { boardViewStorageKey, parseBoardPreference, withBoardView, withLaneCollapsed, type BoardView } from "@/lib/board-view";

export function useBoardView(projectId: string) {
  const [stored, update] = useStoredValue(boardViewStorageKey(projectId));
  const { view, collapsedLanes } = useMemo(() => parseBoardPreference(stored), [stored]);
  const setView = useCallback((next: BoardView) => update((current) => withBoardView(current, next)), [update]);
  const setLaneCollapsed = useCallback(
    (laneId: string, collapsed: boolean) => update((current) => withLaneCollapsed(current, laneId, collapsed)),
    [update],
  );
  return { view, setView, collapsedLanes, setLaneCollapsed };
}
