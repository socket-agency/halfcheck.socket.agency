export const boardViews = ["columns", "lanes"] as const;
export type BoardView = (typeof boardViews)[number];

export const boardViewLabels: Record<BoardView, string> = { columns: "Columns", lanes: "Lanes" };

export const boardViewHints: Record<BoardView, string> = {
  columns: "All repositories together in one set of columns.",
  lanes: "One row per repository, across the same columns.",
};

export interface BoardPreference {
  view: BoardView;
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
  const { view } = (parsed ?? {}) as Record<string, unknown>;
  return { view: isBoardView(view) ? view : "columns" };
}

export function markStoredLanesScript(projectId: string): string {
  const key = JSON.stringify(boardViewStorageKey(projectId));
  return `try{if(JSON.parse(localStorage.getItem(${key})).view==="lanes")document.currentScript.parentElement.dataset.storedView="lanes"}catch{}`;
}

export function withBoardView(stored: string | null, view: BoardView): string {
  return JSON.stringify({ ...parseBoardPreference(stored), view });
}

export function viewAfterKey(key: string, view: BoardView): BoardView | null {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[key];
  if (step === undefined) return null;
  return boardViews[(boardViews.indexOf(view) + step + boardViews.length) % boardViews.length];
}
