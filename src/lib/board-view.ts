export const boardViews = ["columns", "lanes"] as const;
export type BoardView = (typeof boardViews)[number];

export const boardViewLabels: Record<BoardView, string> = { columns: "Columns", lanes: "Lanes" };

export const boardViewHints: Record<BoardView, string> = {
  columns: "All repositories together in one set of columns.",
  lanes: "One row per repository, across the same columns. A card is dragged along its own row.",
};

export interface BoardPreference {
  view: BoardView;
  collapsedLanes: string[];
}

export function boardViewStorageKey(projectId: string): string {
  return `board-view:${projectId}`;
}

const isBoardView = (value: unknown): value is BoardView => boardViews.includes(value as BoardView);

export function parseBoardPreference(stored: string | null): BoardPreference {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored ?? "{}");
  } catch {
    parsed = {};
  }
  const { view, collapsedLanes } = (parsed ?? {}) as Record<string, unknown>;
  return {
    view: isBoardView(view) ? view : "columns",
    collapsedLanes: Array.isArray(collapsedLanes) ? collapsedLanes.filter((id) => typeof id === "string") : [],
  };
}

export function markStoredLanesScript(projectId: string): string {
  const key = JSON.stringify(boardViewStorageKey(projectId)).replaceAll("<", "\\u003c");
  return `try{if(JSON.parse(localStorage.getItem(${key})).view==="lanes")document.currentScript.parentElement.dataset.storedView="lanes"}catch{}`;
}

export function withBoardView(stored: string | null, view: BoardView): string {
  return JSON.stringify({ ...parseBoardPreference(stored), view });
}

export function withLaneCollapsed(stored: string | null, laneId: string, collapsed: boolean): string {
  const preference = parseBoardPreference(stored);
  const others = preference.collapsedLanes.filter((id) => id !== laneId);
  return JSON.stringify({ ...preference, collapsedLanes: collapsed ? [...others, laneId] : others });
}

type PressedKey = { key: string } & Partial<Record<"altKey" | "ctrlKey" | "metaKey" | "shiftKey", boolean>>;

export function viewAfterKey(pressed: PressedKey, view: BoardView): BoardView | null {
  if (pressed.altKey || pressed.ctrlKey || pressed.metaKey || pressed.shiftKey) return null;
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[pressed.key];
  if (step === undefined) return null;
  return boardViews[(boardViews.indexOf(view) + step + boardViews.length) % boardViews.length];
}
