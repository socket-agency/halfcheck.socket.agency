import { and, eq, exists } from "drizzle-orm";
import { db } from "@/db";
import {
  agencies,
  projectMembers,
  projects,
  users,
  type AgencyRole,
  type Project,
  type ProjectRole,
} from "@/db/schema";
import { agencyWideRole, effectiveRole, type EffectiveRole } from "@/lib/permissions";
import { agencyRoleOf, liveUser, projectRoleOf, safeAgencyColumns, type SafeAgency } from "./shared";

export interface AgencyAccess {
  agency: SafeAgency;
  /** `null` for people who only belong to projects of this agency. */
  agencyRole: AgencyRole | null;
}

export interface ProjectAccess extends AgencyAccess {
  project: Project;
  projectRole: ProjectRole | null;
  role: EffectiveRole;
}

async function userIsLive(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), liveUser))
    .limit(1);
  return row !== undefined;
}

/** Whether the user belongs to any project of the agency. */
async function hasProjectInAgency(userId: string, agencyId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .innerJoin(projects, eq(projectMembers.projectId, projects.id))
    .where(and(eq(projectMembers.userId, userId), eq(projects.agencyId, agencyId)))
    .limit(1);
  return row !== undefined;
}

/** Null means "no such agency for this user": callers answer 404, never 403. */
export async function resolveAgencyAccess(
  userId: string,
  agencySlug: string,
): Promise<AgencyAccess | null> {
  const [agency] = await db
    .select(safeAgencyColumns)
    .from(agencies)
    .where(eq(agencies.slug, agencySlug))
    .limit(1);
  if (!agency || !(await userIsLive(userId))) return null;

  const agencyRole = await agencyRoleOf(agency.id, userId);
  if (agencyRole === null && !(await hasProjectInAgency(userId, agency.id))) return null;
  return { agency, agencyRole };
}

export async function resolveProjectAccess(
  userId: string,
  agencySlug: string,
  projectSlug: string,
): Promise<ProjectAccess | null> {
  const access = await resolveAgencyAccess(userId, agencySlug);
  if (!access) return null;

  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.agencyId, access.agency.id), eq(projects.slug, projectSlug)))
    .limit(1);
  if (!project) return null;

  const projectRole = await projectRoleOf(project.id, userId);
  const role = effectiveRole({ agencyRole: access.agencyRole, projectRole });
  if (role === null) return null;
  return { ...access, project, projectRole, role };
}

export async function resolveMembershipInAgency(
  userId: string,
  agencyId: string,
): Promise<{ agencyRole: AgencyRole | null; projectRoles: Record<string, ProjectRole> }> {
  const agencyRole = await agencyRoleOf(agencyId, userId);
  const rows = await db
    .select({ projectId: projectMembers.projectId, role: projectMembers.role })
    .from(projectMembers)
    .where(
      and(
        eq(projectMembers.userId, userId),
        exists(
          db
            .select({ id: projects.id })
            .from(projects)
            .where(and(eq(projects.id, projectMembers.projectId), eq(projects.agencyId, agencyId))),
        ),
      ),
    );
  return {
    agencyRole,
    projectRoles: Object.fromEntries(rows.map((r) => [r.projectId, r.role])),
  };
}

/** The caller's agency-wide role (see `agencyWideRole`), or null for strangers. */
export async function resolveAgencyWideRole(userId: string, agencyId: string): Promise<EffectiveRole | null> {
  return agencyWideRole(await resolveMembershipInAgency(userId, agencyId));
}
