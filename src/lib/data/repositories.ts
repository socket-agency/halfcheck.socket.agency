import { and, asc, count, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { notDeleted, repositories, tasks, type Repository } from "@/db/schema";
import { normalizeRemote } from "@/lib/git-remote";
import { isUniqueViolation, pgErrorConstraint } from "@/lib/http";
import type { CreateRepositoryInput, UpdateRepositoryInput } from "@/lib/schemas/repository";
import { announceProject } from "./announce";
import { DataError } from "./errors";
import { definedEntries } from "./shared";

const REMOTE_CONSTRAINT = "repositories_project_remote";

const notFound = () => new DataError("not_found", "Repository not found");

const inListOrder = [asc(repositories.position), asc(repositories.name), asc(repositories.id)];

const inProject = (projectId: string, repositoryId: string) =>
  and(eq(repositories.projectId, projectId), eq(repositories.id, repositoryId));

function storedRemote(remote: string | null | undefined): string | null | undefined {
  if (typeof remote !== "string") return remote;
  const normalized = normalizeRemote(remote);
  if (normalized === null) {
    throw new DataError("invalid", "That is not a git remote; use an address such as git@github.com:org/repo.git", "remote");
  }
  return normalized;
}

async function refusingDuplicates<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    throw pgErrorConstraint(err) === REMOTE_CONSTRAINT
      ? new DataError("conflict", "Another repository of this project already has this remote", "remote")
      : new DataError("conflict", "This project already has a repository with this name", "name");
  }
}

export async function listRepositories(projectId: string, executor: Executor = db): Promise<Repository[]> {
  return executor
    .select()
    .from(repositories)
    .where(eq(repositories.projectId, projectId))
    .orderBy(...inListOrder);
}

export async function listRepositoriesOfProjects(projectIds: string[]): Promise<Repository[]> {
  if (projectIds.length === 0) return [];
  return db
    .select()
    .from(repositories)
    .where(inArray(repositories.projectId, projectIds))
    .orderBy(...inListOrder);
}

export async function countTasksByRepository(projectId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ repositoryId: tasks.repositoryId, tasks: count() })
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), isNotNull(tasks.repositoryId), notDeleted))
    .groupBy(tasks.repositoryId);
  return new Map(rows.flatMap((row) => (row.repositoryId === null ? [] : [[row.repositoryId, row.tasks] as const])));
}

async function lastPosition(projectId: string): Promise<number> {
  const [row] = await db
    .select({ max: sql<number>`coalesce(max(${repositories.position}), 0)`.mapWith(Number) })
    .from(repositories)
    .where(eq(repositories.projectId, projectId));
  return row.max;
}

export async function createRepository(projectId: string, input: CreateRepositoryInput): Promise<Repository> {
  const remote = storedRemote(input.remote) ?? null;
  const position = (await lastPosition(projectId)) + 1;
  const created = await refusingDuplicates(async () => {
    const [repository] = await db
      .insert(repositories)
      .values({ projectId, name: input.name, remote, position })
      .returning();
    return repository;
  });
  announceProject(projectId, "structure");
  return created;
}

export async function updateRepository(
  projectId: string,
  repositoryId: string,
  input: UpdateRepositoryInput,
): Promise<Repository> {
  const changes = definedEntries({ name: input.name, remote: storedRemote(input.remote) });
  const updated = await refusingDuplicates(async () => {
    const [repository] = await db
      .update(repositories)
      .set({ ...changes, updatedAt: new Date() })
      .where(inProject(projectId, repositoryId))
      .returning();
    if (!repository) throw notFound();
    return repository;
  });
  announceProject(projectId, "structure");
  return updated;
}

export async function deleteRepository(projectId: string, repositoryId: string): Promise<void> {
  const [deleted] = await db
    .delete(repositories)
    .where(inProject(projectId, repositoryId))
    .returning({ id: repositories.id });
  if (!deleted) throw notFound();
  announceProject(projectId, "structure");
}

export async function assertProjectRepository(
  projectId: string,
  repositoryId: string | null | undefined,
  executor: Executor,
): Promise<void> {
  if (!repositoryId) return;
  const [repository] = await executor
    .select({ id: repositories.id })
    .from(repositories)
    .where(inProject(projectId, repositoryId))
    .limit(1)
    .for("key share");
  if (!repository) throw new DataError("invalid", "That repository is not part of this project");
}
