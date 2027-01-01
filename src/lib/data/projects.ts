import { and, asc, eq, inArray } from "drizzle-orm";
import { del } from "@vercel/blob";
import { db } from "@/db";
import { attachments, projectFormerSlugs, projectMembers, projects, tasks, type Project } from "@/db/schema";
import { isUniqueViolation } from "@/lib/http";
import { effectiveRole, isAgencyStaff, type EffectiveRole } from "@/lib/permissions";
import type { CreateProjectInput, UpdateProjectInput } from "@/lib/schemas/project";
import { announceChange } from "./announce";
import { DataError } from "./errors";
import { agencyRoleOf, definedEntries, lockAgency } from "./shared";

/** `formerSlugs` are the slugs that the project had before; each still leads to it. */
export type ProjectWithRole = Project & { role: EffectiveRole; formerSlugs: string[] };

/** One reason for both cases, so that it does not tell a project manager which of the two an unseen project is in. */
const slugUnavailable = (slug: string) =>
  new DataError("conflict", `The slug "${slug}" is not available: a project of this agency has it or had it before`);

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Makes slug changes of one agency take turns. The current slugs and the former slugs live in two tables,
 * so without the lock two requests at the same moment could each pass the other table's check.
 */
async function lockAgencySlugs(tx: Transaction, agencyId: string): Promise<void> {
  await lockAgency(agencyId, tx);
}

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
  const former = await db
    .select({ projectId: projectFormerSlugs.projectId, slug: projectFormerSlugs.slug })
    .from(projectFormerSlugs)
    .where(eq(projectFormerSlugs.agencyId, agencyId));
  const formerSlugsOf = (projectId: string) => former.filter((row) => row.projectId === projectId).map((row) => row.slug);

  const result: ProjectWithRole[] = [];
  for (const { project, projectRole } of rows) {
    if (!isAgencyStaff(agencyRole) && projectRole === null) continue;
    const role = effectiveRole({ agencyRole, projectRole });
    if (role !== null) result.push({ ...project, role, formerSlugs: formerSlugsOf(project.id) });
  }
  return result;
}

/** The project that has the slug now, or else the project that had it before. */
export async function getProjectBySlug(agencyId: string, slug: string): Promise<Project | null> {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.agencyId, agencyId), eq(projects.slug, slug)))
    .limit(1);
  if (project) return project;
  const [renamed] = await db
    .select({ project: projects })
    .from(projectFormerSlugs)
    .innerJoin(projects, eq(projects.id, projectFormerSlugs.projectId))
    .where(and(eq(projectFormerSlugs.agencyId, agencyId), eq(projectFormerSlugs.slug, slug)))
    .limit(1);
  return renamed?.project ?? null;
}

/** Creates the project and makes the creator its manager in one transaction. */
export async function createProject(
  agencyId: string,
  input: CreateProjectInput,
  creatorId: string,
): Promise<Project> {
  try {
    const created = await db.transaction(async (tx) => {
      await lockAgencySlugs(tx, agencyId);
      const [reserved] = await tx
        .select({ id: projectFormerSlugs.id })
        .from(projectFormerSlugs)
        .where(and(eq(projectFormerSlugs.agencyId, agencyId), eq(projectFormerSlugs.slug, input.slug)))
        .limit(1);
      if (reserved) throw slugUnavailable(input.slug);
      const [project] = await tx
        .insert(projects)
        .values({ agencyId, name: input.name, slug: input.slug, description: input.description ?? null })
        .returning();
      await tx.insert(projectMembers).values({ projectId: project.id, userId: creatorId, role: "manager" });
      return project;
    });
    announceChange({ agencyId, kind: "structure", projectId: created.id, userId: creatorId });
    return created;
  } catch (err) {
    if (isUniqueViolation(err)) throw slugUnavailable(input.slug);
    throw err;
  }
}

/**
 * A new slug moves the project: the old slug is kept as a former slug, so that old links still lead here.
 * A slug that another project of the agency has or had is refused; the project's own former slug can be taken back.
 */
export async function updateProject(projectId: string, input: UpdateProjectInput): Promise<Project | null> {
  const { slug, ...fields } = input;
  const changes = definedEntries(fields);
  try {
    const updated = await db.transaction(async (tx) => {
      if (slug !== undefined) {
        const [owner] = await tx.select({ agencyId: projects.agencyId }).from(projects).where(eq(projects.id, projectId)).limit(1);
        if (!owner) return null;
        await lockAgencySlugs(tx, owner.agencyId);
      }
      const [current] = await tx.select().from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!current) return null;
      const moves = slug !== undefined && slug !== current.slug;
      if (!moves && Object.keys(changes).length === 0) return current;

      if (moves) {
        const [former] = await tx
          .select({ id: projectFormerSlugs.id, projectId: projectFormerSlugs.projectId })
          .from(projectFormerSlugs)
          .where(and(eq(projectFormerSlugs.agencyId, current.agencyId), eq(projectFormerSlugs.slug, slug)))
          .limit(1);
        if (former && former.projectId !== projectId) throw slugUnavailable(slug);
        if (former) await tx.delete(projectFormerSlugs).where(eq(projectFormerSlugs.id, former.id));
        await tx.insert(projectFormerSlugs).values({ agencyId: current.agencyId, projectId, slug: current.slug });
      }

      const [project] = await tx
        .update(projects)
        .set(moves ? { ...changes, slug } : changes)
        .where(eq(projects.id, projectId))
        .returning();
      return project ?? null;
    });
    if (updated) announceChange({ agencyId: updated.agencyId, kind: "structure", projectId });
    return updated;
  } catch (err) {
    if (slug !== undefined && isUniqueViolation(err)) throw slugUnavailable(slug);
    throw err;
  }
}

/** Deletes the project (tasks, members and attachment rows cascade) and its blobs. */
export async function deleteProject(projectId: string): Promise<boolean> {
  const taskIds = db.select({ id: tasks.id }).from(tasks).where(eq(tasks.projectId, projectId));
  const blobs = await db
    .select({ url: attachments.url })
    .from(attachments)
    .where(inArray(attachments.taskId, taskIds));

  const [deleted] = await db.delete(projects).where(eq(projects.id, projectId)).returning({ agencyId: projects.agencyId });
  if (!deleted) return false;
  announceChange({ agencyId: deleted.agencyId, kind: "structure", projectId });

  if (blobs.length > 0) {
    await del(blobs.map((b) => b.url)).catch(() => undefined);
  }
  return true;
}
