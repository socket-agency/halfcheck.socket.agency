import { repositoryEntries, type RepositoryEntry } from "@/lib/repository-view";
import { NO_REPOSITORY } from "@/lib/schemas/task";
import { statusLabels } from "@/lib/task-config";
import { taskStatuses, type TaskStatus } from "@/lib/types";

type InRepository = { repositoryId: string | null };

export interface Lane<T> {
  repository: RepositoryEntry;
  count: number;
  cells: Map<TaskStatus, T[]>;
}

export function laneIdOf({ repositoryId }: InRepository, repositories: readonly RepositoryEntry[]): string {
  return repositories.some(({ id }) => id === repositoryId) ? repositoryId! : NO_REPOSITORY;
}

export function repositoryIdOfLane(laneId: string): string | null {
  return laneId === NO_REPOSITORY ? null : laneId;
}

const LANE_MARK = "@";

export function cellId(status: TaskStatus, laneId?: string): string {
  return laneId === undefined ? status : `${status}${LANE_MARK}${laneId}`;
}

export function parseCellId(id: unknown): { status: TaskStatus; laneId: string | null } | null {
  if (typeof id !== "string") return null;
  const [name, laneId = null] = id.split(LANE_MARK);
  const status = taskStatuses.find((candidate) => candidate === name);
  return status ? { status, laneId } : null;
}

export function cellName(status: TaskStatus, { name }: RepositoryEntry): string {
  return `${statusLabels[status]}, ${name}`;
}

export function groupIntoLanes<T extends InRepository>(
  columns: ReadonlyMap<TaskStatus, readonly T[]>,
  repositories: readonly RepositoryEntry[],
  shownIds?: readonly string[],
): Lane<T>[] {
  const lanes = repositoryEntries(repositories)
    .filter(({ id }) => !shownIds || shownIds.includes(id))
    .map((repository): Lane<T> => ({ repository, count: 0, cells: new Map() }));
  const laneById = new Map(lanes.map((lane) => [lane.repository.id, lane]));
  for (const [status, tasks] of columns) {
    for (const task of tasks) {
      const lane = laneById.get(laneIdOf(task, repositories));
      if (!lane) continue;
      lane.count += 1;
      const cell = lane.cells.get(status);
      if (cell) cell.push(task);
      else lane.cells.set(status, [task]);
    }
  }
  return lanes;
}
