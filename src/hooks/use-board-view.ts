"use client";

import { useCallback, useMemo } from "react";
import { useStoredValue } from "@/hooks/use-stored-value";
import {
  boardViewStorageKey,
  collapsedListOf,
  parseBoardPreference,
  shownView,
  withBoardView,
  withLaneCollapsed,
  type BoardView,
} from "@/lib/board-view";

const NOTHING_COLLAPSED: readonly string[] = [];

export function useBoardView(projectId: string, available: readonly BoardView[]) {
  const [stored, update] = useStoredValue(boardViewStorageKey(projectId));
  const preference = useMemo(() => parseBoardPreference(stored), [stored]);
  const view = shownView(preference.view, available);
  const setView = useCallback((next: BoardView) => update((current) => withBoardView(current, next)), [update]);
  const setLaneCollapsed = useCallback(
    (laneId: string, collapsed: boolean) => {
      if (view !== "columns") update((current) => withLaneCollapsed(current, view, laneId, collapsed));
    },
    [update, view],
  );
  const collapsedLanes = view === "columns" ? NOTHING_COLLAPSED : preference[collapsedListOf[view]];
  return { view, setView, collapsedLanes, setLaneCollapsed };
}
