import { parseCellId } from "@/lib/board-lanes";
import { statusLabels } from "@/lib/task-config";
import type { Task } from "@/lib/types";

type DragId = string | number;
type Dragged = { active: { id: DragId } };
type DraggedOver = Dragged & { over: { id: DragId } | null };
type Announced = Pick<Task, "id" | "title" | "status">;

export function dragAnnouncements<T extends Announced>(tasks: readonly T[], laneNameOf?: (task: T) => string | null) {
  const find = (id: DragId) => tasks.find((task) => task.id === id);
  const named = (id: DragId) => {
    const task = find(id);
    return task ? `"${task.title}"` : "The task";
  };
  const cancelled = (id: DragId) => {
    const task = find(id);
    return task ? `Moving "${task.title}" was cancelled.` : "The move was cancelled.";
  };
  const laneOf = (id: DragId) => {
    const task = find(id);
    return task && laneNameOf ? laneNameOf(task) : null;
  };
  const place = (activeId: DragId, id: DragId): { column: string; at: string | null } | null => {
    const lane = laneOf(activeId);
    const inLane = lane === null ? "" : ` of the lane ${lane}`;
    const cell = parseCellId(id);
    if (cell) return { column: `${statusLabels[cell.status]}${inLane}`, at: null };
    const task = find(id);
    return task ? { column: `${statusLabels[task.status]}${inLane}`, at: `"${task.title}"` } : null;
  };

  return {
    onDragStart: ({ active }: Dragged) => {
      const lane = laneOf(active.id);
      return lane === null ? `Picked up ${named(active.id)}.` : `Picked up ${named(active.id)} in the lane ${lane}.`;
    },
    onDragOver: ({ active, over }: DraggedOver) => {
      const target = over ? place(active.id, over.id) : null;
      if (target && over?.id === active.id) return `${named(active.id)} is at its own place in the column ${target.column}.`;
      const lane = laneOf(active.id);
      if (!target) return lane === null ? `${named(active.id)} is over no column.` : `${named(active.id)} is outside its lane, ${lane}.`;
      return target.at
        ? `${named(active.id)} is over ${target.at} in the column ${target.column}.`
        : `${named(active.id)} is over the column ${target.column}.`;
    },
    onDragEnd: ({ active, over }: DraggedOver) => {
      const target = over ? place(active.id, over.id) : null;
      if (target && over?.id === active.id) return `${named(active.id)} was dropped at its own place and stays where it was.`;
      const lane = laneOf(active.id);
      const outside = lane === null ? "outside the columns" : `outside its lane, ${lane},`;
      if (!target) return `${named(active.id)} was dropped ${outside} and stays where it was.`;
      return target.at
        ? `${named(active.id)} was dropped at ${target.at} in the column ${target.column}.`
        : `${named(active.id)} was dropped in the column ${target.column}.`;
    },
    onDragCancel: ({ active }: DraggedOver) => cancelled(active.id),
  };
}
