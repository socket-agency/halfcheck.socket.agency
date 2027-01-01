import { NO_FEATURE_ENTRY, openFeatures, type FeatureEntry } from "@/lib/feature-view";
import { repositoryEntries, type RepositoryEntry } from "@/lib/repository-view";
import { NO_FEATURE, NO_REPOSITORY } from "@/lib/schemas/task";
import { statusLabels } from "@/lib/task-config";
import { taskStatuses, type TaskStatus } from "@/lib/types";

export interface LaneEntry {
  id: string;
  name: string;
  color: string;
}

export interface Lane<T> {
  entry: LaneEntry;
  count: number;
  cells: Map<TaskStatus, T[]>;
}

export interface LaneGrouping<T> {
  entries: readonly LaneEntry[];
  laneIdOf: (task: T) => string | null;
  fieldsOfNewTask: (laneId: string) => { repositoryId: string | null } | { featureId: string | null };
}

export function storedIdOf(entryId: string): string | null {
  return entryId === NO_REPOSITORY || entryId === NO_FEATURE ? null : entryId;
}

const shownEntries = (entries: readonly LaneEntry[], shownIds?: readonly string[]) =>
  entries.filter(({ id }) => !shownIds || shownIds.includes(id));

export function groupingByRepository(
  repositories: readonly RepositoryEntry[],
  shownIds?: readonly string[],
): LaneGrouping<{ repositoryId: string | null }> {
  const ids = new Set(repositories.map(({ id }) => id));
  return {
    entries: shownEntries(repositoryEntries(repositories), shownIds),
    laneIdOf: ({ repositoryId }) => (repositoryId !== null && ids.has(repositoryId) ? repositoryId : NO_REPOSITORY),
    fieldsOfNewTask: (laneId) => ({ repositoryId: storedIdOf(laneId) }),
  };
}

export function groupingByFeature(
  features: readonly FeatureEntry[],
  shownIds?: readonly string[],
): LaneGrouping<{ featureId: string | null }> {
  const byId = new Map(features.map((feature) => [feature.id, feature]));
  return {
    entries: shownEntries([...openFeatures(features), NO_FEATURE_ENTRY], shownIds),
    laneIdOf: ({ featureId }) => {
      const feature = featureId === null ? undefined : byId.get(featureId);
      if (!feature) return NO_FEATURE;
      return feature.finished ? null : feature.id;
    },
    fieldsOfNewTask: (laneId) => ({ featureId: storedIdOf(laneId) }),
  };
}

export function leftOutNote<T>(tasks: readonly T[], { entries, laneIdOf }: LaneGrouping<T>): string | null {
  const count = tasks.filter((task) => laneIdOf(task) === null).length;
  if (count === 0 || entries.length === 0) return null;
  return count === 1
    ? "1 task of a finished feature is not shown here. It is in the Columns view."
    : `${count} tasks of finished features are not shown here. They are in the Columns view.`;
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

export function cellName(status: TaskStatus, { name }: LaneEntry): string {
  return `${statusLabels[status]}, ${name}`;
}

export function groupIntoLanes<T>(columns: ReadonlyMap<TaskStatus, readonly T[]>, grouping: LaneGrouping<T>): Lane<T>[] {
  const lanes = grouping.entries.map((entry): Lane<T> => ({ entry, count: 0, cells: new Map() }));
  const laneById = new Map<string | null, Lane<T>>(lanes.map((lane) => [lane.entry.id, lane]));
  for (const [status, tasks] of columns) {
    for (const task of tasks) {
      const lane = laneById.get(grouping.laneIdOf(task));
      if (!lane) continue;
      lane.count += 1;
      const cell = lane.cells.get(status);
      if (cell) cell.push(task);
      else lane.cells.set(status, [task]);
    }
  }
  return lanes;
}
