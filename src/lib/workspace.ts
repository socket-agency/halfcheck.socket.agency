import { cache } from "react";
import type { AgencyRole } from "@/db/schema";
import { resolveAgencyAccess, resolveAgencyWideRole } from "@/lib/data/access";
import { listAccessibleAgencies, type AccessibleAgency } from "@/lib/data/agencies";
import { listProjectMembers, listProjectPeople, type Person, type ProjectMemberRow } from "@/lib/data/members";
import { listProjectsForUser, type ProjectWithRole } from "@/lib/data/projects";
import type { SafeAgency } from "@/lib/data/shared";
import type { EffectiveRole } from "@/lib/permissions";
import { findBySlug } from "@/lib/slugs";

/** Everything the agency shell needs: the agency, the viewer's standing in it, and what they can navigate to. */
export interface WorkspaceContext {
  userId: string;
  agency: SafeAgency;
  agencyRole: AgencyRole | null;
  /** The viewer's strongest role anywhere in the agency; gates agency-level pages. */
  role: EffectiveRole;
  projects: ProjectWithRole[];
  /** Every agency the viewer can switch to, this one included. */
  agencies: AccessibleAgency[];
}

export interface ProjectContext {
  project: ProjectWithRole;
  role: EffectiveRole;
  members: ProjectMemberRow[];
  /** Everyone a task can be assigned to, grouped for the picker. */
  people: { agencyTeam: Person[]; clients: Person[] };
}

/** Null means the viewer has no standing in this agency; pages answer with `notFound()`. */
export const getWorkspace = cache(
  async (userId: string, agencySlug: string): Promise<WorkspaceContext | null> => {
    const access = await resolveAgencyAccess(userId, agencySlug);
    if (!access) return null;
    const [role, projects, agencies] = await Promise.all([
      resolveAgencyWideRole(userId, access.agency.id),
      listProjectsForUser(access.agency.id, userId),
      listAccessibleAgencies(userId),
    ]);
    if (role === null) return null;
    return { userId, agency: access.agency, agencyRole: access.agencyRole, role, projects, agencies };
  },
);

/** A project of the workspace the viewer can open, with its people; null otherwise. */
export const getProject = cache(
  async (ws: WorkspaceContext, projectSlug: string): Promise<ProjectContext | null> => {
    const project = findBySlug(ws.projects, projectSlug);
    if (!project) return null;
    const [members, people] = await Promise.all([listProjectMembers(project.id), listProjectPeople(project.id)]);
    return { project, role: project.role, members, people };
  },
);
