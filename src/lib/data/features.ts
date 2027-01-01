import { and, asc, count, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { features, notDeleted, tasks, type Feature } from "@/db/schema";
import { isUniqueViolation } from "@/lib/http";
import type { CreateFeatureInput, UpdateFeatureInput } from "@/lib/schemas/feature";
import { announceProject } from "./announce";
import { DataError } from "./errors";
import { definedEntries } from "./shared";

const notFound = () => new DataError("not_found", "Feature not found");

const inListOrder = [asc(features.position), asc(features.name), asc(features.id)];

const inProject = (projectId: string, featureId: string) =>
  and(eq(features.projectId, projectId), eq(features.id, featureId));

async function refusingDuplicates<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    throw new DataError("conflict", "This project already has a feature with this name", "name");
  }
}

export async function listFeatures(projectId: string): Promise<Feature[]> {
  return listFeaturesOfProjects([projectId]);
}

export async function listFeaturesOfProjects(projectIds: string[]): Promise<Feature[]> {
  if (projectIds.length === 0) return [];
  return db
    .select()
    .from(features)
    .where(inArray(features.projectId, projectIds))
    .orderBy(...inListOrder);
}

export async function countTasksByFeature(projectId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ featureId: tasks.featureId, tasks: count() })
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), isNotNull(tasks.featureId), notDeleted))
    .groupBy(tasks.featureId);
  return new Map(rows.flatMap((row) => (row.featureId === null ? [] : [[row.featureId, row.tasks] as const])));
}

async function lastPosition(projectId: string): Promise<number> {
  const [row] = await db
    .select({ max: sql<number>`coalesce(max(${features.position}), 0)`.mapWith(Number) })
    .from(features)
    .where(eq(features.projectId, projectId));
  return row.max;
}

export async function createFeature(projectId: string, input: CreateFeatureInput): Promise<Feature> {
  const position = (await lastPosition(projectId)) + 1;
  const created = await refusingDuplicates(async () => {
    const [feature] = await db.insert(features).values({ projectId, name: input.name, position }).returning();
    return feature;
  });
  announceProject(projectId, "structure");
  return created;
}

function finishedAtAfter(finished: boolean | undefined) {
  if (finished === undefined) return {};
  return { finishedAt: finished ? sql`coalesce(${features.finishedAt}, now())` : null };
}

export async function updateFeature(projectId: string, featureId: string, input: UpdateFeatureInput): Promise<Feature> {
  const updated = await refusingDuplicates(async () => {
    const [feature] = await db
      .update(features)
      .set({ ...definedEntries({ name: input.name }), ...finishedAtAfter(input.finished), updatedAt: new Date() })
      .where(inProject(projectId, featureId))
      .returning();
    if (!feature) throw notFound();
    return feature;
  });
  announceProject(projectId, "structure");
  return updated;
}

export async function deleteFeature(projectId: string, featureId: string): Promise<void> {
  const [deleted] = await db.delete(features).where(inProject(projectId, featureId)).returning({ id: features.id });
  if (!deleted) throw notFound();
  announceProject(projectId, "structure");
}

export async function assertProjectFeature(
  projectId: string,
  featureId: string | null | undefined,
  executor: Executor,
): Promise<void> {
  if (!featureId) return;
  const [feature] = await executor
    .select({ finishedAt: features.finishedAt })
    .from(features)
    .where(inProject(projectId, featureId))
    .limit(1)
    .for("share");
  if (!feature) throw new DataError("invalid", "That feature is not part of this project");
  if (feature.finishedAt) throw new DataError("invalid", "That feature is finished; reopen it first");
}
