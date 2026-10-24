import { and, asc, eq, inArray } from "drizzle-orm";
import { del } from "@vercel/blob";
import { db } from "@/db";
import { attachments, projectMembers, projects, tasks, type Project } from "@/db/schema";
import { isUniqueViolation } from "@/lib/http";
import { effectiveRole, isAgencyStaff, type EffectiveRole } from "@/lib/permissions";
import type { CreateProjectInput, UpdateProjectInput } from "@/lib/schemas/project";
import { DataError } from "./errors";
import { agencyRoleOf, definedEntries } from "./shared";

export type ProjectWithRole = Project & { role: EffectiveRole };

/** Agency staff see every project; everyone else only the ones they belong to. */
export async function listProjectsForUser(agencyId: string, userId: string): Promise<ProjectWithRole[]> {
  const agencyRole = await agencyRoleOf(agencyId, userId);
  const rows = await db
    .select({ project: projects, projectRole: projectMembers.role })
    .from(projects)
    .leftJoin(
      projectMembers,
      and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, userId)),
    )
    .where(eq(projects.agencyId, agencyId))
    .orderBy(asc(projects.name), asc(projects.id));

  const result: ProjectWithRole[] = [];
  for (const { project, projectRole } of rows) {
    if (!isAgencyStaff(agencyRole) && projectRole === null) continue;
    const role = effectiveRole({ agencyRole, projectRole });
    if (role !== null) result.push({ ...project, role });
  }
  return result;
}

export async function getProjectBySlug(agencyId: string, slug: string): Promise<Project | null> {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.agencyId, agencyId), eq(projects.slug, slug)))
    .limit(1);
  return project ?? null;
}

/** Creates the project and makes the creator its manager in one transaction. */
export async function createProject(
  agencyId: string,
  input: CreateProjectInput,
  creatorId: string,
): Promise<Project> {
  try {
    return await db.transaction(async (tx) => {
      const [project] = await tx
        .insert(projects)
        .values({ agencyId, name: input.name, slug: input.slug, description: input.description ?? null })
        .returning();
      await tx.insert(projectMembers).values({ projectId: project.id, userId: creatorId, role: "manager" });
      return project;
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DataError("conflict", `A project with the slug "${input.slug}" already exists`);
    }
    throw err;
  }
}

export async function updateProject(projectId: string, input: UpdateProjectInput): Promise<Project | null> {
  const changes = definedEntries(input);
  if (Object.keys(changes).length === 0) {
    const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    return project ?? null;
  }
  const [project] = await db.update(projects).set(changes).where(eq(projects.id, projectId)).returning();
  return project ?? null;
}

/** Deletes the project (tasks, members and attachment rows cascade) and its blobs. */
export async function deleteProject(projectId: string): Promise<boolean> {
  const taskIds = db.select({ id: tasks.id }).from(tasks).where(eq(tasks.projectId, projectId));
  const blobs = await db
    .select({ url: attachments.url })
    .from(attachments)
    .where(inArray(attachments.taskId, taskIds));

  const [deleted] = await db.delete(projects).where(eq(projects.id, projectId)).returning({ id: projects.id });
  if (!deleted) return false;

  if (blobs.length > 0) {
    await del(blobs.map((b) => b.url)).catch(() => undefined);
  }
  return true;
}
