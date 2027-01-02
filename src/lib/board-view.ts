export const boardViews = ["columns", "lanes", "features", "sessions"] as const;
export type BoardView = (typeof boardViews)[number];
export type LaneView = Exclude<BoardView, "columns">;

export const boardViewLabels: Record<BoardView, string> = { columns: "Columns", lanes: "Lanes", features: "By feature", sessions: "By session" };

export const boardViewHints: Record<BoardView, string> = {
  columns: "All tasks together in one set of columns.",
  lanes: "One row per repository, across the same columns. A card is dragged along its own row.",
  features:
    "One row per open feature, across the same columns. A feature groups the tasks of one piece of work, also across repositories. A card is dragged along its own row; its feature is changed in the open task.",
  sessions:
    "One row per Claude Code session that has not ended, across the same columns, then the tasks without such a session. A card is dragged along its own row; only Claude Code puts a task into a session.",
};

export function availableViews({ hasRepositories, hasOpenSessions }: { hasRepositories: boolean; hasOpenSessions: boolean }): BoardView[] {
  const offered: Record<BoardView, boolean> = { columns: true, lanes: hasRepositories, features: true, sessions: hasOpenSessions };
  return boardViews.filter((view) => offered[view]);
}

export function shownView(chosen: BoardView, available: readonly BoardView[]): BoardView {
  return available.includes(chosen) ? chosen : "columns";
}

export interface BoardPreference {
  view: BoardView;
  collapsedLanes: string[];
  collapsedFeatures: string[];
  collapsedSessions: string[];
}

export const collapsedListOf = { lanes: "collapsedLanes", features: "collapsedFeatures", sessions: "collapsedSessions" } as const satisfies Record<
  LaneView,
  keyof BoardPreference
>;

export function boardViewStorageKey(projectId: string): string {
  return `board-view:${projectId}`;
}

const isBoardView = (value: unknown): value is BoardView => boardViews.includes(value as BoardView);

const namesIn = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((name) => typeof name === "string") : [];

export function parseBoardPreference(stored: string | null): BoardPreference {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored ?? "{}");
  } catch {
    parsed = {};
  }
  const { view, collapsedLanes, collapsedFeatures, collapsedSessions } = (parsed ?? {}) as Record<string, unknown>;
  return {
    view: isBoardView(view) ? view : "columns",
    collapsedLanes: namesIn(collapsedLanes),
    collapsedFeatures: namesIn(collapsedFeatures),
    collapsedSessions: namesIn(collapsedSessions),
  };
}

export function markStoredLanesScript(projectId: string, available: readonly BoardView[]): string {
  const key = JSON.stringify(boardViewStorageKey(projectId)).replaceAll("<", "\\u003c");
  const viewsWithLanes = JSON.stringify(available.filter((view) => view !== "columns"));
  return `try{const{view}=JSON.parse(localStorage.getItem(${key}));if(${viewsWithLanes}.includes(view))document.currentScript.parentElement.dataset.storedView=view}catch{}`;
}

export function withBoardView(stored: string | null, view: BoardView): string {
  return JSON.stringify({ ...parseBoardPreference(stored), view });
}

export function withLaneCollapsed(stored: string | null, view: LaneView, laneId: string, collapsed: boolean): string {
  const preference = parseBoardPreference(stored);
  const list = collapsedListOf[view];
  const others = preference[list].filter((id) => id !== laneId);
  return JSON.stringify({ ...preference, [list]: collapsed ? [...others, laneId] : others });
}

type PressedKey = { key: string } & Partial<Record<"altKey" | "ctrlKey" | "metaKey" | "shiftKey", boolean>>;

export function viewAfterKey(pressed: PressedKey, view: BoardView, available: readonly BoardView[]): BoardView | null {
  if (pressed.altKey || pressed.ctrlKey || pressed.metaKey || pressed.shiftKey) return null;
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[pressed.key];
  if (step === undefined) return null;
  return available[(available.indexOf(view) + step + available.length) % available.length];
}
