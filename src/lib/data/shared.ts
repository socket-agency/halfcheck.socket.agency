import { and, eq } from "drizzle-orm";
import { db, type Executor } from "@/db";
import {
  agencies,
  agencyMembers,
  projectMembers,
  projects,
  tasks,
  users,
  type Agency,
  type AgencyRole,
  type ProjectRole,
  type TaskTeam,
} from "@/db/schema";

/** Agency columns safe to hand to any caller: never the BYOK secret. */
export const safeAgencyColumns = {
  id: agencies.id,
  name: agencies.name,
  slug: agencies.slug,
  logoUrl: agencies.logoUrl,
  allowClientApiKeys: agencies.allowClientApiKeys,
  createdAt: agencies.createdAt,
  updatedAt: agencies.updatedAt,
};
export type SafeAgency = Omit<Agency, "anthropicApiKey">;

/** Public user columns for lists and attributions. */
export const publicUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  avatarUrl: users.avatarUrl,
};

export const liveUser = eq(users.isDeleted, false);

export async function lockAgency(agencyId: string, tx: Executor): Promise<void> {
  await tx.select({ id: agencies.id }).from(agencies).where(eq(agencies.id, agencyId)).for("no key update");
}

export async function agencyRoleOf(
  agencyId: string,
  userId: string,
  executor: Executor = db,
): Promise<AgencyRole | null> {
  const [row] = await executor
    .select({ role: agencyMembers.role })
    .from(agencyMembers)
    .where(and(eq(agencyMembers.agencyId, agencyId), eq(agencyMembers.userId, userId)))
    .limit(1);
  return row?.role ?? null;
}

export async function projectRoleOf(
  projectId: string,
  userId: string,
  executor: Executor = db,
): Promise<ProjectRole | null> {
  const [row] = await executor
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .limit(1);
  return row?.role ?? null;
}

/**
 * Which side of the table a person sits on for a project: agency staff and
 * outside contributors are `agency`, clients are `client`, strangers `null`.
 */
export async function teamOf(
  agencyId: string,
  projectId: string,
  userId: string,
  executor: Executor = db,
): Promise<TaskTeam | null> {
  if ((await agencyRoleOf(agencyId, userId, executor)) !== null) return "agency";
  const projectRole = await projectRoleOf(projectId, userId, executor);
  if (projectRole === null) return null;
  return projectRole === "client" ? "client" : "agency";
}

/** The agency a project belongs to, or null when the project does not exist. */
export async function agencyIdOfProject(
  projectId: string,
  executor: Executor = db,
): Promise<string | null> {
  const [row] = await executor
    .select({ agencyId: projects.agencyId })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  return row?.agencyId ?? null;
}

/**
 * The `team` a task lands on for a given assignee: clients own client work,
 * everyone else (and nobody) is agency work.
 */
export async function deriveTeam(
  agencyId: string,
  projectId: string,
  assignedTo: string | null | undefined,
  executor: Executor = db,
): Promise<TaskTeam> {
  if (!assignedTo) return "agency";
  return (await teamOf(agencyId, projectId, assignedTo, executor)) ?? "agency";
}

/**
 * A memoised `userId -> team` resolver for everyone around one task, so lists
 * of comments or events attribute each row without a query per author.
 */
export async function teamLookupForTask(
  taskId: string,
): Promise<(userId: string | null) => TaskTeam | null> {
  const [row] = await db
    .select({ projectId: tasks.projectId, agencyId: projects.agencyId })
    .from(tasks)
    .innerJoin(projects, eq(tasks.projectId, projects.id))
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (!row) return () => null;

  const [staff, members] = await Promise.all([
    db
      .select({ userId: agencyMembers.userId })
      .from(agencyMembers)
      .where(eq(agencyMembers.agencyId, row.agencyId)),
    db
      .select({ userId: projectMembers.userId, role: projectMembers.role })
      .from(projectMembers)
      .where(eq(projectMembers.projectId, row.projectId)),
  ]);
  const staffIds = new Set(staff.map((s) => s.userId));
  const projectRoles = new Map(members.map((m) => [m.userId, m.role]));

  return (userId) => {
    if (userId === null) return null;
    if (staffIds.has(userId)) return "agency";
    const role = projectRoles.get(userId);
    if (role === undefined) return null;
    return role === "client" ? "client" : "agency";
  };
}

/** The keys of a partial update that actually carry a value. */
export function definedEntries<T extends object>(input: T): Partial<T> {
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as Partial<T>;
}
