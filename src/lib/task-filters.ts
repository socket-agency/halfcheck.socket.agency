/**
 * Task filters as they travel through the URL: `?status=todo,done&assignedTo=none`.
 * Parsing is forgiving (a bad value drops that field, not the page) and
 * serialization writes only what differs from the defaults so URLs stay short.
 */

import type { ReviewKind, TaskCreator, TaskPriority, TaskStatus, TaskTeam } from "@/db/schema";
import { reviewsOwed } from "@/lib/reviews";
import {
  NO_FEATURE,
  NO_REPOSITORY,
  NO_SESSION,
  UNASSIGNED,
  taskFiltersSchema,
  type TaskFilters,
  type TaskSortField,
} from "@/lib/schemas/task";

export type { TaskFilters, TaskSortField };
export { NO_FEATURE, NO_REPOSITORY, NO_SESSION, UNASSIGNED };

export const EMPTY_FILTERS: TaskFilters = taskFiltersSchema.parse({});

const LIST_FIELDS = ["status", "priority", "team", "assignedTo", "projectId", "repositoryId", "featureId", "sessionId", "reviewOwed"] as const;

type RawParams = URLSearchParams | Record<string, string | string[] | undefined>;

function toRecord(params: RawParams): Record<string, string | string[]> {
  const record: Record<string, string | string[]> = {};
  if (params instanceof URLSearchParams) {
    for (const key of new Set(params.keys())) {
      const all = params.getAll(key);
      record[key] = all.length === 1 ? all[0] : all;
    }
    return record;
  }
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) record[key] = value;
  }
  return record;
}

export function parseTaskFilters(params: RawParams): TaskFilters {
  const raw = toRecord(params);
  const result = taskFiltersSchema.safeParse(raw);
  if (result.success) return result.data;
  const invalid = new Set(result.error.issues.map((issue) => String(issue.path[0])));
  const cleaned = Object.fromEntries(Object.entries(raw).filter(([key]) => !invalid.has(key)));
  return taskFiltersSchema.parse(cleaned);
}

export function serializeTaskFilters(filters: Partial<TaskFilters>): URLSearchParams {
  const params = new URLSearchParams();
  for (const field of LIST_FIELDS) {
    const values = filters[field];
    if (values && values.length > 0) params.set(field, values.join(","));
  }
  if (filters.overdue) params.set("overdue", "1");
  if (filters.search) params.set("search", filters.search);
  if (filters.sort && filters.sort !== EMPTY_FILTERS.sort) params.set("sort", filters.sort);
  if (filters.order && filters.order !== EMPTY_FILTERS.order) params.set("order", filters.order);
  return params;
}

/** True when something narrows the list (sorting alone does not count). */
export function hasActiveFilters(filters: Partial<TaskFilters>): boolean {
  return (
    LIST_FIELDS.some((field) => (filters[field]?.length ?? 0) > 0) ||
    filters.overdue === true ||
    Boolean(filters.search)
  );
}

/** The task fields filtering and sorting read; both API JSON and DB rows satisfy it. */
export interface FilterableTask {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  team: TaskTeam;
  assignedTo: string | null;
  repositoryId: string | null;
  featureId: string | null;
  sessionId?: string | null;
  position: number;
  dueDate: string | null;
  reviewsPassed: readonly ReviewKind[];
  createdVia?: TaskCreator | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

/** Client-side counterpart of the server query; `today` is `YYYY-MM-DD`. */
export function applyTaskFilters<T extends FilterableTask>(
  tasks: readonly T[],
  filters: TaskFilters,
  today: string = todayIso(),
): T[] {
  const search = filters.search?.toLowerCase();
  return tasks.filter((task) => {
    if (filters.status && !filters.status.includes(task.status)) return false;
    if (filters.priority && !filters.priority.includes(task.priority)) return false;
    if (filters.team && !filters.team.includes(task.team)) return false;
    if (filters.projectId && !filters.projectId.includes(task.projectId)) return false;
    if (filters.assignedTo) {
      const matches =
        task.assignedTo === null
          ? filters.assignedTo.includes(UNASSIGNED)
          : filters.assignedTo.includes(task.assignedTo);
      if (!matches) return false;
    }
    if (filters.repositoryId && !filters.repositoryId.includes(task.repositoryId ?? NO_REPOSITORY)) return false;
    if (filters.featureId && !filters.featureId.includes(task.featureId ?? NO_FEATURE)) return false;
    if (filters.sessionId && !filters.sessionId.includes(task.sessionId ?? NO_SESSION)) return false;
    if (filters.reviewOwed) {
      const owed = reviewsOwed(task);
      if (!filters.reviewOwed.some((kind) => owed.includes(kind))) return false;
    }
    if (filters.overdue && !(task.dueDate !== null && task.dueDate < today && task.status !== "done")) {
      return false;
    }
    if (search) {
      const haystack = `${task.title}\n${task.description ?? ""}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

const PRIORITY_WEIGHT: Record<TaskPriority, number> = { low: 0, medium: 1, high: 2, urgent: 3 };

const CREATOR_RANK: Record<TaskCreator, number> = { person: 0, agent: 2 };
const UNKNOWN_CREATOR_RANK = 1;
const creatorRank = (task: FilterableTask) => (task.createdVia ? CREATOR_RANK[task.createdVia] : UNKNOWN_CREATOR_RANK);

const time = (value: string | Date) => (value instanceof Date ? value : new Date(value)).getTime();

interface PlacedOnBoard {
  id: string;
  position: number;
  createdAt?: string | Date;
}

export function compareByPlace(a: PlacedOnBoard, b: PlacedOnBoard): number {
  if (a.position !== b.position) return a.position - b.position;
  const byAge = a.createdAt && b.createdAt ? time(a.createdAt) - time(b.createdAt) : 0;
  if (byAge !== 0) return byAge;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Comparator for `Array.prototype.sort`; tasks without a due date always sort last. */
export function compareTasks(
  sort: TaskSortField,
  order: "asc" | "desc",
): (a: FilterableTask, b: FilterableTask) => number {
  const direction = order === "asc" ? 1 : -1;
  return (a, b) => {
    let result: number;
    switch (sort) {
      case "position":
        result = a.position - b.position;
        break;
      case "priority":
        result = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
        if (result === 0) {
          const byCreator = creatorRank(a) - creatorRank(b);
          if (byCreator !== 0) return byCreator;
        }
        break;
      case "title":
        result = a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
        break;
      case "dueDate":
        if (a.dueDate === null || b.dueDate === null) {
          // Nulls last regardless of direction.
          return a.dueDate === b.dueDate ? compareByPlace(a, b) : a.dueDate === null ? 1 : -1;
        }
        result = a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0;
        break;
      case "createdAt":
        result = time(a.createdAt) - time(b.createdAt);
        break;
      case "updatedAt":
        result = time(a.updatedAt) - time(b.updatedAt);
        break;
    }
    return result === 0 ? compareByPlace(a, b) : result * direction;
  };
}

type ListField = (typeof LIST_FIELDS)[number];

/** Adds `value` to a list field, or removes it when present; an emptied list becomes `undefined`. */
export function toggleFilterValue<F extends ListField>(
  filters: TaskFilters,
  field: F,
  value: NonNullable<TaskFilters[F]>[number],
): TaskFilters {
  const current = (filters[field] ?? []) as readonly string[];
  const next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
  return { ...filters, [field]: next.length > 0 ? next : undefined };
}
