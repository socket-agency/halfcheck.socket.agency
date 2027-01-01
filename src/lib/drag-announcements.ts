import { statusLabels } from "@/lib/task-config";
import { taskStatuses, type Task, type TaskStatus } from "@/lib/types";

type DragId = string | number;
type Dragged = { active: { id: DragId } };
type DraggedOver = Dragged & { over: { id: DragId } | null };
type Announced = Pick<Task, "id" | "title" | "status">;

const isStatus = (id: DragId): id is TaskStatus => (taskStatuses as readonly DragId[]).includes(id);

export function dragAnnouncements(tasks: readonly Announced[]) {
  const find = (id: DragId) => tasks.find((task) => task.id === id);
  const named = (id: DragId) => {
    const task = find(id);
    return task ? `"${task.title}"` : "The task";
  };
  const cancelled = (id: DragId) => {
    const task = find(id);
    return task ? `Moving "${task.title}" was cancelled.` : "The move was cancelled.";
  };
  const place = (id: DragId): { column: string; at: string | null } | null => {
    if (isStatus(id)) return { column: statusLabels[id], at: null };
    const task = find(id);
    return task ? { column: statusLabels[task.status], at: `"${task.title}"` } : null;
  };

  return {
    onDragStart: ({ active }: Dragged) => `Picked up ${named(active.id)}.`,
    onDragOver: ({ active, over }: DraggedOver) => {
      const target = over ? place(over.id) : null;
      if (target && over?.id === active.id) return `${named(active.id)} is at its own place in the column ${target.column}.`;
      if (!target) return `${named(active.id)} is over no column.`;
      return target.at
        ? `${named(active.id)} is over ${target.at} in the column ${target.column}.`
        : `${named(active.id)} is over the column ${target.column}.`;
    },
    onDragEnd: ({ active, over }: DraggedOver) => {
      const target = over ? place(over.id) : null;
      if (target && over?.id === active.id) return `${named(active.id)} was dropped at its own place and stays where it was.`;
      if (!target) return `${named(active.id)} was dropped outside the columns and stays where it was.`;
      return target.at
        ? `${named(active.id)} was dropped at ${target.at} in the column ${target.column}.`
        : `${named(active.id)} was dropped in the column ${target.column}.`;
    },
    onDragCancel: ({ active }: DraggedOver) => cancelled(active.id),
  };
}
