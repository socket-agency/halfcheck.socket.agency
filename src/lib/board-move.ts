/**
 * Turns a drag-and-drop gesture into a move request the server can apply.
 * The client names *identities* (target column and the visible card to land
 * after); the server computes positions against the full column, so cards
 * hidden by a filter never get renumbered. Dropping above a visible card
 * names the card directly above it in the full column, hidden or not, so
 * the moved card never jumps over hidden cards.
 */

import type { TaskStatus } from "@/db/schema";
import { nextStatus } from "@/lib/task-config";
import { compareByPlace } from "@/lib/task-filters";

export interface MoveTarget {
  status: TaskStatus;
  /** The card the moved task should follow; `null` puts it at the top. */
  afterId: string | null;
  deployNote?: string;
}

export interface ComputeMoveInput {
  taskId: string;
  fromStatus: TaskStatus;
  target: {
    status: TaskStatus;
    /** The card under the pointer, or `null` when dropped on the column itself. */
    overTaskId: string | null;
  };
  /** Cards rendered in the target column, top to bottom, including the dragged card if it is there. */
  visibleTargetColumn: readonly { id: string }[];
  /** Every card of the target column, top to bottom, including cards that a filter hides. Defaults to the visible cards. */
  fullTargetColumn?: readonly { id: string }[];
}

/** Returns `null` when the gesture would not move anything. */
export function computeMove(input: ComputeMoveInput): MoveTarget | null {
  const { taskId, fromStatus, target, visibleTargetColumn } = input;
  const others = visibleTargetColumn.filter((card) => card.id !== taskId);
  const everyOther = (input.fullTargetColumn ?? visibleTargetColumn).filter((card) => card.id !== taskId);
  const bottom = others.length > 0 ? others : everyOther;
  const last = bottom.length > 0 ? bottom[bottom.length - 1].id : null;

  if (target.overTaskId === null) return { status: target.status, afterId: last };
  if (target.overTaskId === taskId) return null;

  const overIndex = others.findIndex((card) => card.id === target.overTaskId);
  if (overIndex === -1) return { status: target.status, afterId: last };

  if (fromStatus === target.status) {
    const fromIndex = visibleTargetColumn.findIndex((card) => card.id === taskId);
    const overIndexWithSelf = visibleTargetColumn.findIndex((card) => card.id === target.overTaskId);
    const draggingDown = fromIndex !== -1 && fromIndex < overIndexWithSelf;
    if (draggingDown) return { status: target.status, afterId: target.overTaskId };
  }

  const overIndexInFull = everyOther.findIndex((card) => card.id === target.overTaskId);
  if (overIndexInFull === -1) return { status: target.status, afterId: overIndex > 0 ? others[overIndex - 1].id : null };
  return { status: target.status, afterId: overIndexInFull > 0 ? everyOther[overIndexInFull - 1].id : null };
}

const GAP = 1000;

/**
 * Optimistic local version of the server's move: places the task between its
 * anchor and the anchor's successor in the full column. Returns a new array.
 */
export function applyMoveLocally<T extends { id: string; status: TaskStatus; position: number; createdAt?: string | Date }>(
  tasks: readonly T[],
  taskId: string,
  target: MoveTarget,
): T[] {
  const column = tasks
    .filter((task) => task.status === target.status && task.id !== taskId)
    .sort(compareByPlace);

  let position: number;
  if (target.afterId === null) {
    position = column.length > 0 ? column[0].position - GAP : GAP;
  } else {
    const index = column.findIndex((task) => task.id === target.afterId);
    const after = index === -1 ? column[column.length - 1] : column[index];
    const next = index === -1 ? undefined : column[index + 1];
    position =
      after === undefined ? GAP : next === undefined ? after.position + GAP : (after.position + next.position) / 2;
  }

  return tasks.map((task) =>
    task.id === taskId ? ({ ...task, status: target.status, position } as T) : task,
  );
}

/**
 * Reconciles the column the server returned after a move with the local list:
 * rows with the same id are replaced, unknown rows appended, the rest untouched.
 */
export function mergeColumn<T extends { id: string }>(tasks: readonly T[], column: readonly T[]): T[] {
  const byId = new Map(column.map((task) => [task.id, task]));
  const merged = tasks.map((task) => byId.get(task.id) ?? task);
  const seen = new Set(tasks.map((task) => task.id));
  for (const task of column) if (!seen.has(task.id)) merged.push(task);
  return merged;
}

type PlacedTask = { id: string; status: TaskStatus; position: number; createdAt?: string | Date; deployNote?: string | null };

const columnOf = (tasks: readonly PlacedTask[], status: TaskStatus) =>
  tasks.filter((task) => task.status === status).sort(compareByPlace);

export function topOf(status: TaskStatus): MoveTarget {
  return { status, afterId: null };
}

export function moveToNextColumn(tasks: readonly PlacedTask[], taskId: string): MoveTarget | null {
  const task = tasks.find((candidate) => candidate.id === taskId);
  const status = task ? nextStatus(task.status) : null;
  return status ? topOf(status) : null;
}

export interface WayBack {
  status: TaskStatus;
  above: string[];
  deployNote?: string;
}

export function wayBack(tasks: readonly PlacedTask[], taskId: string): WayBack | null {
  const task = tasks.find((candidate) => candidate.id === taskId);
  if (!task) return null;
  const column = columnOf(tasks, task.status);
  const above = column.slice(0, column.findIndex((card) => card.id === taskId)).map((card) => card.id);
  return { status: task.status, above: above.reverse(), ...(task.deployNote ? { deployNote: task.deployNote } : {}) };
}

export function moveBack(tasks: readonly PlacedTask[], way: WayBack): MoveTarget {
  const stillThere = new Set(columnOf(tasks, way.status).map((card) => card.id));
  return {
    status: way.status,
    afterId: way.above.find((id) => stillThere.has(id)) ?? null,
    ...(way.deployNote ? { deployNote: way.deployNote } : {}),
  };
}

export function restoreTask<T extends { id: string }>(tasks: readonly T[], original: T): T[] {
  return tasks.map((task) => (task.id === original.id ? original : task));
}
