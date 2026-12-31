import { compareTasks, type FilterableTask } from "@/lib/task-filters";
import { taskStatuses, type TaskStatus } from "@/lib/types";

export const columnSorts = ["manual", "priority", "dueDate", "newest", "updated"] as const;
export type ColumnSort = (typeof columnSorts)[number];
export type ColumnSorts = Partial<Record<TaskStatus, ColumnSort>>;

export const columnSortLabels: Record<ColumnSort, string> = {
  manual: "Manual order",
  priority: "Priority",
  dueDate: "Due date",
  newest: "Newest first",
  updated: "Recently updated",
};

const comparators: Record<ColumnSort, (a: FilterableTask, b: FilterableTask) => number> = {
  manual: compareTasks("position", "asc"),
  priority: compareTasks("priority", "desc"),
  dueDate: compareTasks("dueDate", "asc"),
  newest: compareTasks("createdAt", "desc"),
  updated: compareTasks("updatedAt", "desc"),
};

export function sortColumn<T extends FilterableTask>(tasks: readonly T[], sort: ColumnSort): T[] {
  return [...tasks].sort(comparators[sort]);
}

export function columnSortStorageKey(projectId: string): string {
  return `column-sorts:${projectId}`;
}

const isColumnSort = (value: unknown): value is ColumnSort => columnSorts.includes(value as ColumnSort);

export function parseColumnSorts(stored: string | null): ColumnSorts {
  if (!stored) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
  const sorts: ColumnSorts = {};
  for (const status of taskStatuses) {
    const value = (parsed as Record<string, unknown>)[status];
    if (isColumnSort(value) && value !== "manual") sorts[status] = value;
  }
  return sorts;
}

export function withColumnSort(stored: string | null, status: TaskStatus, sort: ColumnSort): string {
  const sorts = parseColumnSorts(stored);
  if (sort === "manual") delete sorts[status];
  else sorts[status] = sort;
  return JSON.stringify(sorts);
}
